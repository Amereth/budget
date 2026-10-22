import { and, eq, inArray } from 'drizzle-orm';

import { toAmount } from '../amount';
import type { db } from './db';
import { exchangeRates } from './db/schema';

export type RateRequest = { currency: string; date: string };
type Series = Map<string, Map<string, string>>;

// ECB reference rates have no UAH, so it comes from the National Bank of Ukraine.
const ecbCurrencies = new Set(['RON', 'TRY']);
const requestTimeoutMs = 8_000;

function rateKey(currency: string, date: string) {
	return `${currency}:${date}`;
}

function shiftDate(date: string, days: number) {
	const shifted = new Date(`${date}T00:00:00Z`);
	shifted.setUTCDate(shifted.getUTCDate() + days);
	return shifted.toISOString().slice(0, 10);
}

async function getJson(fetchFn: typeof fetch, url: string): Promise<unknown> {
	const response = await fetchFn(url, { signal: AbortSignal.timeout(requestTimeoutMs) });
	if (!response.ok) throw new Error(`${url} responded with ${response.status}.`);
	return response.json();
}

function addRate(series: Series, currency: string, date: string, rate: unknown) {
	if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) return;
	const rates = series.get(currency) ?? new Map<string, string>();
	rates.set(date, String(rate));
	series.set(currency, rates);
}

async function fetchEcbRates(fetchFn: typeof fetch, currencies: string[], from: string, to: string) {
	const url = `https://api.frankfurter.dev/v1/${from}..${to}?base=EUR&symbols=${currencies.join(',')}`;
	const body = (await getJson(fetchFn, url)) as { rates?: Record<string, Record<string, unknown>> };
	const series: Series = new Map();
	for (const [date, rates] of Object.entries(body.rates ?? {})) {
		for (const currency of currencies) addRate(series, currency, date, rates[currency]);
	}
	return series;
}

async function fetchNbuRates(fetchFn: typeof fetch, from: string, to: string) {
	const compact = (date: string) => date.replaceAll('-', '');
	const url =
		'https://bank.gov.ua/NBU_Exchange/exchange_site' +
		`?start=${compact(from)}&end=${compact(to)}&valcode=eur&sort=exchangedate&order=asc&json`;
	const body = (await getJson(fetchFn, url)) as { exchangedate?: string; rate_per_unit?: unknown }[];
	const series: Series = new Map();
	for (const entry of Array.isArray(body) ? body : []) {
		const [day, month, year] = entry.exchangedate?.split('.') ?? [];
		if (day && month && year) addRate(series, 'UAH', `${year}-${month}-${day}`, entry.rate_per_unit);
	}
	return series;
}

// Fills every calendar day with the latest rate published on or before it, so weekends and
// holidays resolve to the preceding business day.
function calendarRates(published: Map<string, string>, from: string, to: string) {
	const rates: { date: string; rate: string }[] = [];
	let latest: string | undefined;
	for (let date = from; date <= to; date = shiftDate(date, 1)) {
		latest = published.get(date) ?? latest;
		if (latest) rates.push({ date, rate: latest });
	}
	return rates;
}

/**
 * Returns units of each currency per 1 EUR for the requested dates, keyed by `${currency}:${date}`.
 * Rates are cached; missing ones are fetched once per source for the whole missing range.
 */
export async function getEurRates(
	database: typeof db,
	requests: RateRequest[],
	fetchFn: typeof fetch = fetch
) {
	const datesByCurrency = new Map<string, Set<string>>();
	for (const { currency, date } of requests) {
		if (currency === 'EUR') continue;
		datesByCurrency.set(currency, (datesByCurrency.get(currency) ?? new Set()).add(date));
	}

	const rates = new Map<string, string>();
	const missingByCurrency = new Map<string, string[]>();
	for (const [currency, dates] of datesByCurrency) {
		const stored = database
			.select()
			.from(exchangeRates)
			.where(and(eq(exchangeRates.currency, currency), inArray(exchangeRates.date, [...dates])))
			.all();
		for (const row of stored) rates.set(rateKey(row.currency, row.date), row.rate);
		const missing = [...dates].filter((date) => !rates.has(rateKey(currency, date))).sort();
		if (missing.length > 0) missingByCurrency.set(currency, missing);
	}

	const sources = [
		{ currencies: [...missingByCurrency.keys()].filter((currency) => ecbCurrencies.has(currency)), nbu: false },
		{ currencies: missingByCurrency.has('UAH') ? ['UAH'] : [], nbu: true }
	];
	let unavailable = false;
	for (const { currencies, nbu } of sources) {
		if (currencies.length === 0) continue;
		const missingDates = currencies.flatMap((currency) => missingByCurrency.get(currency)!).sort();
		const to = missingDates.at(-1)!;
		// Start a week early so the first missing date has a preceding business day.
		const from = shiftDate(missingDates[0], -7);
		let series: Series;
		try {
			series = nbu ? await fetchNbuRates(fetchFn, from, to) : await fetchEcbRates(fetchFn, currencies, from, to);
		} catch (error) {
			console.error('Could not fetch exchange rates.', error);
			unavailable = true;
			continue;
		}

		for (const currency of currencies) {
			const filled = calendarRates(series.get(currency) ?? new Map(), from, to);
			for (let index = 0; index < filled.length; index += 500) {
				database
					.insert(exchangeRates)
					.values(filled.slice(index, index + 500).map((row) => ({ currency, ...row })))
					.onConflictDoNothing()
					.run();
			}
			const filledByDate = new Map(filled.map((row) => [row.date, row.rate]));
			for (const date of missingByCurrency.get(currency)!) {
				const rate = filledByDate.get(date);
				if (rate) rates.set(rateKey(currency, date), rate);
				else unavailable = true;
			}
		}
	}

	return { rates, unavailable };
}

export function toEur(
	rates: Map<string, string>,
	amount: string | null,
	currency: string,
	date: string
): string | null {
	if (amount === null) return null;
	if (currency === 'EUR') return amount;
	const rate = rates.get(rateKey(currency, date));
	return rate ? toAmount(amount).dividedBy(rate).toFixed() : null;
}
