import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';

import type { db } from './db';
import * as schema from './db/schema';
import { getEurRates, toEur } from './exchange-rates';

let database: typeof db;
let requestedUrls: string[];

beforeEach(() => {
	database = drizzle({ connection: { source: ':memory:' }, schema });
	migrate(database, { migrationsFolder: 'drizzle' });
	requestedUrls = [];
});

afterEach(() => database.$client.close());

function stubFetch(responses: Record<string, unknown>) {
	return (async (url: string) => {
		requestedUrls.push(url);
		const host = new URL(url).host;
		if (!(host in responses)) throw new Error(`Unexpected request to ${url}`);
		return Response.json(responses[host]);
	}) as unknown as typeof fetch;
}

const ecb = {
	rates: {
		'2026-01-02': { RON: 5.08, TRY: 43.1 },
		'2026-01-05': { RON: 5.1, TRY: 43.3 }
	}
};
const nbu = [
	{ exchangedate: '03.01.2026', rate_per_unit: 48.5 },
	{ exchangedate: '04.01.2026', rate_per_unit: 48.6 }
];

describe('EUR exchange rates', () => {
	test('uses the latest rate on or before each date and fetches each source once', async () => {
		const { rates, unavailable } = await getEurRates(
			database,
			[
				{ currency: 'RON', date: '2026-01-03' },
				{ currency: 'TRY', date: '2026-01-05' },
				{ currency: 'UAH', date: '2026-01-04' },
				{ currency: 'EUR', date: '2026-01-04' }
			],
			stubFetch({ 'api.frankfurter.dev': ecb, 'bank.gov.ua': nbu })
		);

		expect(unavailable).toBe(false);
		expect(Object.fromEntries(rates)).toEqual({ 'RON:2026-01-03': '5.08', 'TRY:2026-01-05': '43.3', 'UAH:2026-01-04': '48.6' });
		expect(requestedUrls).toEqual([
			'https://api.frankfurter.dev/v1/2025-12-27..2026-01-05?base=EUR&symbols=RON,TRY',
			'https://bank.gov.ua/NBU_Exchange/exchange_site?start=20251228&end=20260104&valcode=eur&sort=exchangedate&order=asc&json'
		]);
		expect(toEur(rates, '50.8', 'RON', '2026-01-03')).toBe('10');
		expect(toEur(rates, '12.5', 'EUR', '2026-01-03')).toBe('12.5');
	});

	test('reads cached rates without fetching again', async () => {
		const requests = [{ currency: 'RON', date: '2026-01-04' }];
		await getEurRates(database, requests, stubFetch({ 'api.frankfurter.dev': ecb }));
		requestedUrls = [];

		const { rates } = await getEurRates(database, requests, stubFetch({}));

		expect(requestedUrls).toEqual([]);
		expect(rates.get('RON:2026-01-04')).toBe('5.08');
	});

	test('reports unavailable rates when a source fails', async () => {
		const logError = spyOn(console, 'error').mockImplementation(() => {});
		const { rates, unavailable } = await getEurRates(
			database,
			[{ currency: 'UAH', date: '2026-01-04' }, { currency: 'RON', date: '2026-01-05' }],
			stubFetch({ 'api.frankfurter.dev': ecb })
		);

		expect(unavailable).toBe(true);
		expect(Object.fromEntries(rates)).toEqual({ 'RON:2026-01-05': '5.1' });
		expect(toEur(rates, '100', 'UAH', '2026-01-04')).toBeNull();
		logError.mockRestore();
	});
});
