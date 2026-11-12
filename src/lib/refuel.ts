import { BigNumber, toAmount, type Amount } from './amount';

export type RefuelMileageRecord = {
	id: number;
	occurredAt: string;
	mileage: string;
};

type RefuelFuelRecord = RefuelMileageRecord & { fuelType: string };

type RefuelConsumptionRecord = RefuelFuelRecord & { volume: string | null };

// The LPG tank ran dry at this mileage; the car runs on benzine only until the next LPG refuel.
export type BenzineTransitionRecord = { id: number; mileage: string };

export type FuelContext = {
	lpgInstalledOn?: string | null;
	lpgInstalledMileage?: string | null;
	// Percentage of the litres burned in LPG + benzine mode that are benzine.
	lpgModeBenzineShare?: string | null;
	transitions?: BenzineTransitionRecord[];
};

type RefuelStatistics = {
	distanceMiles: string | null;
	litersPer100Km: string | null;
};

const zero = toAmount('0');
const kmPerMile = '1.609344';

function per100Km(litres: Amount, miles: Amount) {
	return litres.times(100).dividedBy(miles.times(kmPerMile));
}

// Typed amounts may use a comma as the decimal separator, as in "35,5".
export function normalizeDecimal(value: string) {
	return value.trim().replaceAll(',', '.');
}

function positiveAmount(value: string | null | undefined) {
	const normalized = normalizeDecimal(value ?? '');
	if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(normalized)) return null;
	const amount = toAmount(normalized);
	return amount.isGreaterThan(0) ? amount : null;
}

function compareMileage(first: { mileage: string }, second: { mileage: string }) {
	return toAmount(first.mileage).comparedTo(second.mileage) ?? 0;
}

// The odometer is the timeline. Refuels at the same mileage keep the order they happened in.
function sortByMileage<T extends RefuelMileageRecord>(rows: T[]) {
	return [...rows].sort((first, second) => {
		return compareMileage(first, second) || first.occurredAt.localeCompare(second.occurredAt) || first.id - second.id;
	});
}

function installedMileage(context: FuelContext) {
	return context.lpgInstalledMileage ? positiveAmount(context.lpgInstalledMileage) : null;
}

// LPG refuels before the installation are kept in the history but left out of every calculation.
function isUncountedLpg(row: RefuelFuelRecord, context: FuelContext) {
	if (row.fuelType !== 'lpg') return false;
	if (context.lpgInstalledOn && row.occurredAt.slice(0, 10) < context.lpgInstalledOn) return true;
	const installed = installedMileage(context);
	return !!installed && toAmount(row.mileage).isLessThan(installed);
}

type Mode = 'lpg' | 'benzine';
// Each segment lasts until the next one starts.
type Segment = { start: Amount; mode: Mode };

// Benzine only until LPG is installed (or, without an installation mileage, until the first LPG
// refuel); then LPG + benzine, except from a transition to benzine until the next LPG refuel.
function getModeSegments(rows: RefuelFuelRecord[], context: FuelContext): Segment[] {
	const lpgRefuels = rows.filter((row) => row.fuelType === 'lpg' && !isUncountedLpg(row, context));
	const firstLpg = sortByMileage(lpgRefuels)[0];
	const lpgStart = installedMileage(context) ?? (firstLpg ? toAmount(firstLpg.mileage) : null);
	const segments: Segment[] = [{ start: new BigNumber(-Infinity), mode: 'benzine' }];
	if (lpgStart === null) return segments;

	// A transition at the same mileage as an LPG refuel happened just before it.
	const events = [
		...(context.transitions ?? []).map((transition) => ({ mileage: toAmount(transition.mileage), mode: 'benzine' as const, order: 0 })),
		...lpgRefuels.map((refuel) => ({ mileage: toAmount(refuel.mileage), mode: 'lpg' as const, order: 1 }))
	]
		.filter((event) => !event.mileage.isLessThan(lpgStart))
		.sort((first, second) => (first.mileage.comparedTo(second.mileage) ?? 0) || first.order - second.order);

	for (const { mileage, mode } of [{ mileage: lpgStart, mode: 'lpg' as const }, ...events]) {
		if (segments.at(-1)!.mode !== mode) segments.push({ start: mileage, mode });
	}
	return segments;
}

function getModeMiles(segments: Segment[], from: Amount, to: Amount) {
	const miles: Record<Mode, Amount> = { lpg: zero, benzine: zero };
	segments.forEach((segment, index) => {
		const start = BigNumber.max(from, segment.start);
		const next = segments[index + 1];
		const end = next ? BigNumber.min(to, next.start) : to;
		if (end.isGreaterThan(start)) miles[segment.mode] = miles[segment.mode].plus(end.minus(start));
	});
	return miles;
}

// LPG burns only in LPG + benzine mode; benzine burns over every mile.
function getBurnMiles(segments: Segment[], fuelType: string, from: Amount, to: Amount) {
	return fuelType === 'lpg' ? getModeMiles(segments, from, to).lpg : to.minus(from);
}

// Rows must belong to the same car. Preserve their display order while comparing along the odometer.
export function withRefuelStatistics<T extends RefuelConsumptionRecord>(rows: T[], context: FuelContext = {}) {
	const segments = getModeSegments(rows, context);
	const previousByFuel = new Map<string, T>();
	const statisticsById = new Map<number, RefuelStatistics>();
	for (const row of sortByMileage(rows)) {
		// An LPG interval needs both refuels on or after installation.
		if (isUncountedLpg(row, context)) {
			statisticsById.set(row.id, { distanceMiles: null, litersPer100Km: null });
			continue;
		}

		const previous = previousByFuel.get(row.fuelType);
		const distance = previous
			? getBurnMiles(segments, row.fuelType, toAmount(previous.mileage), toAmount(row.mileage))
			: null;
		const volume = row.volume === null ? null : toAmount(row.volume);
		const validDistance = distance !== null && distance.isFinite() && distance.isGreaterThanOrEqualTo(0);

		statisticsById.set(row.id, {
			distanceMiles: validDistance ? distance.toFixed() : null,
			// The current refill replenishes fuel used since the preceding refill of this fuel type.
			litersPer100Km:
				validDistance && distance.isGreaterThan(0) && volume?.isFinite() && volume.isGreaterThan(0)
					? per100Km(volume, distance).toFixed(2)
					: null
		});
		previousByFuel.set(row.fuelType, row);
	}

	return rows.map((row) => ({ ...row, ...statisticsById.get(row.id)! }));
}

// Miles driven on benzine only from each transition to the LPG refuel that ends it; null while it lasts.
export function withTransitionStatistics<T extends BenzineTransitionRecord>(
	transitions: T[],
	rows: RefuelFuelRecord[],
	context: FuelContext = {}
) {
	const lpgMileages = sortByMileage(rows.filter((row) => row.fuelType === 'lpg' && !isUncountedLpg(row, context)))
		.map((row) => toAmount(row.mileage));

	return transitions.map((transition) => {
		const mileage = toAmount(transition.mileage);
		const end = lpgMileages.find((lpgMileage) => lpgMileage.isGreaterThanOrEqualTo(mileage));
		return { ...transition, benzineOnlyMiles: end ? end.minus(mileage).toFixed() : null };
	});
}

// Litres refilled for the stretch since the previous refill of the same fuel, and the miles driven
// in each mode over it.
type Stretch = { year: string; fuelType: string; litres: Amount; lpgMiles: Amount; benzineMiles: Amount };

function getStretches(rows: RefuelConsumptionRecord[], context: FuelContext) {
	const segments = getModeSegments(rows, context);
	const stretches: Stretch[] = [];

	for (const fuelType of ['lpg', 'benzine']) {
		let previous: RefuelConsumptionRecord | null = null;
		let lastStretch: Stretch | null = null;
		for (const row of sortByMileage(rows.filter((row) => row.fuelType === fuelType && !isUncountedLpg(row, context)))) {
			const litres = positiveAmount(row.volume);
			if (previous) {
				const from = toAmount(previous.mileage);
				const to = toAmount(row.mileage);
				if (to.isEqualTo(from)) {
					// A top-up without driving completes the previous refill of this fuel.
					if (lastStretch && litres) lastStretch.litres = lastStretch.litres.plus(litres);
				} else if (litres && to.isGreaterThan(from)) {
					const miles = getModeMiles(segments, from, to);
					lastStretch = { year: row.occurredAt.slice(0, 4), fuelType, litres, lpgMiles: miles.lpg, benzineMiles: miles.benzine };
					stretches.push(lastStretch);
				} else {
					lastStretch = null;
				}
			}
			previous = row;
		}
	}
	return stretches;
}

export type FuelConsumptionAverages = {
	lpgMode: {
		lpg: string | null;
		benzine: string | null;
		measuredBenzine: string | null;
		measuredBenzineShare: string | null;
	};
	benzineOnly: string | null;
};

function sumOf(values: Amount[]) {
	return values.reduce((total, value) => total.plus(value), zero);
}

function getBenzineShare(context: FuelContext) {
	const value = context.lpgModeBenzineShare?.trim() ?? '';
	if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) return null;
	const share = toAmount(value);
	return share.isLessThan(100) ? share : null;
}

function getAverages(
	stretches: Stretch[],
	benzineOnlyPerMile: Amount | null,
	share: Amount | null
): FuelConsumptionAverages {
	const lpg = stretches.filter((stretch) => stretch.fuelType === 'lpg' && stretch.lpgMiles.isGreaterThan(0));
	const benzine = stretches.filter((stretch) => stretch.fuelType === 'benzine');
	const benzineOnly = benzine.filter((stretch) => stretch.lpgMiles.isZero() && stretch.benzineMiles.isGreaterThan(0));
	// Benzine-only miles in a mixed stretch burn at the benzine-only rate; the rest of its litres
	// belong to LPG + benzine mode. Without that rate, mixed stretches are left out.
	const lpgModeBenzine = benzine.filter((stretch) => {
		return stretch.lpgMiles.isGreaterThan(0) && (stretch.benzineMiles.isZero() || benzineOnlyPerMile !== null);
	});

	const lpgMiles = sumOf(lpg.map((stretch) => stretch.lpgMiles));
	const lpgRate = lpgMiles.isGreaterThan(0) ? per100Km(sumOf(lpg.map((stretch) => stretch.litres)), lpgMiles) : null;
	const benzineOnlyMiles = sumOf(benzineOnly.map((stretch) => stretch.benzineMiles));
	const benzineOnlyRate = benzineOnlyMiles.isGreaterThan(0)
		? per100Km(sumOf(benzineOnly.map((stretch) => stretch.litres)), benzineOnlyMiles)
		: null;

	const lpgModeMiles = sumOf(lpgModeBenzine.map((stretch) => stretch.lpgMiles));
	const lpgModeLitres = sumOf(lpgModeBenzine.map((stretch) => {
		return stretch.benzineMiles.isZero() ? stretch.litres : stretch.litres.minus(benzineOnlyPerMile!.times(stretch.benzineMiles));
	}));
	const measuredBenzine = lpgModeMiles.isGreaterThan(0) && !lpgModeLitres.isNegative()
		? per100Km(lpgModeLitres, lpgModeMiles)
		: null;
	const measuredShare = measuredBenzine && lpgRate && lpgRate.plus(measuredBenzine).isGreaterThan(0)
		? measuredBenzine.times(100).dividedBy(lpgRate.plus(measuredBenzine))
		: null;
	const benzineRate = share === null
		? measuredBenzine
		: lpgRate && lpgRate.times(share).dividedBy(toAmount('100').minus(share));

	return {
		lpgMode: {
			lpg: lpgRate?.toFixed(2) ?? null,
			benzine: benzineRate?.toFixed(2) ?? null,
			measuredBenzine: measuredBenzine?.toFixed(2) ?? null,
			measuredBenzineShare: measuredShare?.toFixed(1) ?? null
		},
		benzineOnly: benzineOnlyRate?.toFixed(2) ?? null
	};
}

// Use exact volumes and distances, not the rounded per-refuel consumption values. Each stretch counts
// toward the year of the refuel that ends it.
export function getRefuelConsumptionSummary(rows: RefuelConsumptionRecord[], context: FuelContext = {}) {
	const stretches = getStretches(rows, context);
	const share = getBenzineShare(context);
	const benzineOnly = stretches.filter((stretch) => {
		return stretch.fuelType === 'benzine' && stretch.lpgMiles.isZero() && stretch.benzineMiles.isGreaterThan(0);
	});
	const benzineOnlyMiles = sumOf(benzineOnly.map((stretch) => stretch.benzineMiles));
	// Mixed stretches are split with the all-time rate: a single year rarely has enough benzine-only driving.
	const benzineOnlyPerMile = benzineOnlyMiles.isGreaterThan(0)
		? sumOf(benzineOnly.map((stretch) => stretch.litres)).dividedBy(benzineOnlyMiles)
		: null;
	const years = [...new Set(rows.map((row) => row.occurredAt.slice(0, 4)))].sort((first, second) => second.localeCompare(first));

	return {
		years: years.map((year) => ({
			year,
			averages: getAverages(stretches.filter((stretch) => stretch.year === year), benzineOnlyPerMile, share)
		})),
		allTime: getAverages(stretches, benzineOnlyPerMile, share)
	};
}

type RefuelCostRecord = RefuelFuelRecord & { priceEur: string | null };

export type FuelCostPerKm = { eurPerKm: string; complete: boolean };

type CostInterval = { start: Amount; end: Amount; costEur: Amount | null };
type FuelCosts = { fuelType: string; baseline: Amount; latestRefillMileage: Amount; intervals: CostInterval[] };
type FuelUsage = { refilledMiles: Amount; pricedMiles: Amount; pricedCostEur: Amount; pendingMiles: Amount };
type BurnMiles = (fuel: FuelCosts, from: Amount, to: Amount) => Amount;

// Each refill pays for the fuel burned since the previous refill of the same fuel. A fuel is in use
// from its first counted refuel onwards, including after its latest refill.
function getFuelCosts(rows: RefuelCostRecord[], context: FuelContext) {
	const segments = getModeSegments(rows, context);
	const counted = sortByMileage(rows).filter((row) => !isUncountedLpg(row, context));
	const fuels = new Map<string, FuelCosts>();
	const intervalById = new Map<number, CostInterval>();

	for (const row of counted) {
		const mileage = toAmount(row.mileage);
		const costEur = row.priceEur === null ? null : toAmount(row.priceEur);
		const fuel = fuels.get(row.fuelType);
		if (!fuel) {
			fuels.set(row.fuelType, { fuelType: row.fuelType, baseline: mileage, latestRefillMileage: mileage, intervals: [] });
			continue;
		}

		const distance = mileage.minus(fuel.latestRefillMileage);
		const last = fuel.intervals.at(-1);
		if (distance.isGreaterThan(0)) {
			const interval = { start: fuel.latestRefillMileage, end: mileage, costEur };
			fuel.intervals.push(interval);
			intervalById.set(row.id, interval);
		} else if (distance.isZero() && last?.end.isEqualTo(mileage)) {
			// A top-up without driving completes the previous refill of this fuel.
			last.costEur = last.costEur && costEur ? last.costEur.plus(costEur) : null;
		}
		fuel.latestRefillMileage = mileage;
	}

	const burnMiles: BurnMiles = (fuel, from, to) => getBurnMiles(segments, fuel.fuelType, from, to);
	return { counted, fuels: [...fuels.values()], intervalById, burnMiles };
}

// A refill's cost is spread over the miles its fuel was burning, so LPG costs nothing on benzine only.
function addFuelUsage(usage: Map<FuelCosts, FuelUsage>, fuels: FuelCosts[], from: Amount, to: Amount, burnMiles: BurnMiles) {
	for (const fuel of fuels) {
		if (!to.isGreaterThan(BigNumber.max(from, fuel.baseline))) continue;

		const totals = usage.get(fuel) ?? { refilledMiles: zero, pricedMiles: zero, pricedCostEur: zero, pendingMiles: zero };
		for (const { start, end, costEur } of fuel.intervals) {
			const overlapStart = BigNumber.max(from, start);
			const overlapEnd = BigNumber.min(to, end);
			if (!overlapEnd.isGreaterThan(overlapStart)) continue;
			const overlap = burnMiles(fuel, overlapStart, overlapEnd);
			const intervalMiles = burnMiles(fuel, start, end);
			if (!overlap.isGreaterThan(0) || !intervalMiles.isGreaterThan(0)) continue;
			totals.refilledMiles = totals.refilledMiles.plus(overlap);
			if (!costEur) continue;
			totals.pricedMiles = totals.pricedMiles.plus(overlap);
			totals.pricedCostEur = totals.pricedCostEur.plus(costEur.times(overlap).dividedBy(intervalMiles));
		}
		// Fuel burned since the latest refill is paid for by the next one.
		const pendingFrom = BigNumber.max(from, fuel.latestRefillMileage);
		if (to.isGreaterThan(pendingFrom)) {
			const pendingMiles = burnMiles(fuel, pendingFrom, to);
			if (pendingMiles.isGreaterThan(0)) totals.pendingMiles = totals.pendingMiles.plus(pendingMiles);
		}
		usage.set(fuel, totals);
	}
}

// Fuels burn side by side, so a distance costs the sum of every fuel's cost over it. Refills without
// a price are assumed to cost what that fuel's priced refills over the same distance did. Distance not
// yet refilled, or refilled without any priced refill to go by, is left out, so the result is then a
// lower bound.
function getCostPerKm(usage: Map<FuelCosts, FuelUsage>, distanceMiles: Amount): FuelCostPerKm | null {
	let costEur = zero;
	let complete = true;
	for (const { refilledMiles, pricedMiles, pricedCostEur, pendingMiles } of usage.values()) {
		if (pricedMiles.isGreaterThan(0)) {
			costEur = costEur.plus(pricedCostEur.times(refilledMiles).dividedBy(pricedMiles));
		} else if (refilledMiles.isGreaterThan(0)) {
			complete = false;
		}
		if (pendingMiles.isGreaterThan(0)) complete = false;
	}
	if (!costEur.isGreaterThan(0) || !distanceMiles.isGreaterThan(0)) return null;
	return { eurPerKm: costEur.dividedBy(distanceMiles.times(kmPerMile)).toFixed(3), complete };
}

// Covers the miles since the previous refuel of the same fuel.
export function withRefuelCostPerKm<T extends RefuelCostRecord>(rows: T[], context: FuelContext = {}) {
	const { fuels, intervalById, burnMiles } = getFuelCosts(rows, context);

	return rows.map((row) => {
		const interval = intervalById.get(row.id);
		if (!interval?.costEur) return { ...row, costPerKm: null };
		const usage = new Map<FuelCosts, FuelUsage>();
		addFuelUsage(usage, fuels, interval.start, interval.end, burnMiles);
		return { ...row, costPerKm: getCostPerKm(usage, interval.end.minus(interval.start)) };
	});
}

// Each stretch between consecutive refuels of any fuel counts toward the year it ends.
export function getRefuelCostSummary(rows: RefuelCostRecord[], context: FuelContext = {}) {
	const { counted, fuels, burnMiles } = getFuelCosts(rows, context);
	type Totals = { usage: Map<FuelCosts, FuelUsage>; distanceMiles: Amount };
	const totalsByYear = new Map<string, Totals>();
	const allTime: Totals = { usage: new Map(), distanceMiles: zero };

	for (let index = 1; index < counted.length; index += 1) {
		const from = toAmount(counted[index - 1].mileage);
		const to = toAmount(counted[index].mileage);
		if (!to.isGreaterThan(from)) continue;

		const year = counted[index].occurredAt.slice(0, 4);
		const yearTotals = totalsByYear.get(year) ?? { usage: new Map(), distanceMiles: zero };
		totalsByYear.set(year, yearTotals);
		for (const totals of [yearTotals, allTime]) {
			addFuelUsage(totals.usage, fuels, from, to, burnMiles);
			totals.distanceMiles = totals.distanceMiles.plus(to.minus(from));
		}
	}

	return {
		years: Object.fromEntries(
			[...totalsByYear].map(([year, totals]) => [year, getCostPerKm(totals.usage, totals.distanceMiles)])
		) as Record<string, FuelCostPerKm | null>,
		allTime: getCostPerKm(allTime.usage, allTime.distanceMiles)
	};
}

// Where a transition to benzine may go: after an LPG refuel, up to and including the next one (a
// transition at the same mileage as an LPG refuel happened just before it). Only one per window.
export type TransitionWindow = { after: string; upTo: string | null; occupiedBy: string | null };

function getLpgWindows(rows: RefuelFuelRecord[], context: FuelContext) {
	const mileages: string[] = [];
	for (const row of sortByMileage(rows.filter((row) => row.fuelType === 'lpg' && !isUncountedLpg(row, context)))) {
		if (mileages.length === 0 || !toAmount(mileages.at(-1)!).isEqualTo(row.mileage)) mileages.push(row.mileage);
	}
	return mileages.map((after, index) => ({ after, upTo: mileages[index + 1] ?? null }));
}

function windowContains(window: { after: string; upTo: string | null }, mileage: string) {
	const value = toAmount(mileage);
	return value.isGreaterThan(window.after) && (window.upTo === null || value.isLessThanOrEqualTo(window.upTo));
}

export function getTransitionWindows(
	rows: RefuelFuelRecord[],
	context: FuelContext,
	excludeTransitionId: number | null = null
): TransitionWindow[] {
	const transitions = (context.transitions ?? []).filter((transition) => transition.id !== excludeTransitionId);
	return getLpgWindows(rows, context).map((window) => ({
		...window,
		occupiedBy: transitions.find((transition) => windowContains(window, transition.mileage))?.mileage ?? null
	}));
}

export function findTransitionWindow<W extends { after: string; upTo: string | null }>(windows: W[], mileage: string) {
	return windows.find((window) => windowContains(window, mileage)) ?? null;
}

// Checks one transition being added or moved against the others.
export function getTransitionPlacementProblem(
	rows: RefuelFuelRecord[],
	context: FuelContext,
	mileage: string,
	transitionId: number | null = null
): string | null {
	const window = getTransitionWindows(rows, context, transitionId).find((window) => windowContains(window, mileage));
	if (!window) return `A transition to benzine at ${mileage} mi needs an LPG refuel before it.`;
	if (window.occupiedBy) {
		return `The car is already on benzine from ${window.occupiedBy} mi; add an LPG refuel between the two transitions.`;
	}
	return null;
}

export function getTransitionProblem(rows: RefuelFuelRecord[], context: FuelContext): string | null {
	const windows = getLpgWindows(rows, context);
	const occupants = new Map<number, BenzineTransitionRecord>();
	const transitions = [...(context.transitions ?? [])].sort((first, second) => compareMileage(first, second) || first.id - second.id);

	for (const transition of transitions) {
		const index = windows.findIndex((window) => windowContains(window, transition.mileage));
		if (index === -1) return `The transition to benzine at ${transition.mileage} mi needs an LPG refuel before it.`;
		const other = occupants.get(index);
		if (other) {
			return `The transitions to benzine at ${other.mileage} and ${transition.mileage} mi need an LPG refuel between them.`;
		}
		occupants.set(index, transition);
	}
	return null;
}

export type FuelHistoryEntry<R, T> = { kind: 'refuel'; refuel: R } | { kind: 'transition'; transition: T };

// Newest first along the odometer. A transition comes before an LPG refuel at the same mileage,
// so it is listed below it.
export function getFuelHistory<R extends RefuelMileageRecord, T extends BenzineTransitionRecord>(refuels: R[], transitions: T[]) {
	const entries: FuelHistoryEntry<R, T>[] = [
		...transitions.map((transition) => ({ kind: 'transition' as const, transition })),
		...refuels.map((refuel) => ({ kind: 'refuel' as const, refuel }))
	];
	const mileageOf = (entry: FuelHistoryEntry<R, T>) => (entry.kind === 'refuel' ? entry.refuel : entry.transition);

	return entries
		.sort((first, second) => {
			const byMileage = compareMileage(mileageOf(first), mileageOf(second));
			if (byMileage) return byMileage;
			if (first.kind !== second.kind) return first.kind === 'transition' ? -1 : 1;
			if (first.kind === 'refuel' && second.kind === 'refuel') {
				return first.refuel.occurredAt.localeCompare(second.refuel.occurredAt) || first.refuel.id - second.refuel.id;
			}
			return mileageOf(first).id - mileageOf(second).id;
		})
		.reverse();
}

// The total is what was paid, so it is rounded to cents.
export function getFuelPriceFromPerLitre(pricePerLitre: string | null, volume: string | null) {
	const price = positiveAmount(pricePerLitre);
	const litres = positiveAmount(volume);
	return price && litres ? price.times(litres).toFixed(2) : null;
}

// Pump prices are often quoted to a third decimal, so keep up to three.
export function getFuelPricePerLitre(fuelPrice: string | null, volume: string | null) {
	const price = positiveAmount(fuelPrice);
	const litres = positiveAmount(volume);
	if (!price || !litres) return null;

	const perLitre = price.dividedBy(litres).decimalPlaces(3);
	return (perLitre.decimalPlaces() ?? 0) < 2 ? perLitre.toFixed(2) : perLitre.toFixed();
}

export function getMileageBounds(
	rows: RefuelMileageRecord[],
	occurredAt: string,
	// New entries receive a higher id, so they follow existing entries at the same time.
	refuelId = Number.POSITIVE_INFINITY
): { minimum: string | null; maximum: string | null } {
	const sortedRows = rows
		.filter((row) => row.id !== refuelId)
		.sort((first, second) => {
			return first.occurredAt.localeCompare(second.occurredAt) || first.id - second.id;
		});
	const followingIndex = sortedRows.findIndex((row) => {
		return row.occurredAt > occurredAt || (row.occurredAt === occurredAt && row.id > refuelId);
	});
	const insertionIndex = followingIndex === -1 ? sortedRows.length : followingIndex;

	return {
		minimum: sortedRows[insertionIndex - 1]?.mileage ?? null,
		maximum: sortedRows[insertionIndex]?.mileage ?? null
	};
}
