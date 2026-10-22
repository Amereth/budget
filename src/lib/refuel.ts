import { BigNumber, toAmount, type Amount } from './amount';

export type RefuelMileageRecord = {
	id: number;
	occurredAt: string;
	mileage: string;
};

type RefuelConsumptionRecord = RefuelMileageRecord & {
	fuelType: string;
	volume: string | null;
};

type RefuelStatistics = {
	distanceMiles: string | null;
	litersPer100Km: string | null;
};

function isBeforeLpgInstallation(row: { fuelType: string; occurredAt: string }, lpgInstalledOn: string | null) {
	return row.fuelType === 'lpg' && !!lpgInstalledOn && row.occurredAt.slice(0, 10) < lpgInstalledOn;
}

function sortChronologically<T extends RefuelMileageRecord>(rows: T[]) {
	return [...rows].sort((first, second) => {
		return first.occurredAt.localeCompare(second.occurredAt) || first.id - second.id;
	});
}

// Rows must belong to the same car. Preserve their display order while comparing chronologically.
export function withRefuelStatistics<T extends RefuelConsumptionRecord>(
	rows: T[],
	lpgInstalledOn: string | null = null
) {
	const previousByFuel = new Map<string, T>();
	const statisticsById = new Map<number, RefuelStatistics>();
	for (const row of sortChronologically(rows)) {
		// An LPG interval needs both refuels on or after installation; a date alone has no mileage.
		if (isBeforeLpgInstallation(row, lpgInstalledOn)) {
			statisticsById.set(row.id, { distanceMiles: null, litersPer100Km: null });
			continue;
		}

		const previous = previousByFuel.get(row.fuelType);
		const distance = previous ? toAmount(row.mileage).minus(previous.mileage) : null;
		const volume = row.volume === null ? null : toAmount(row.volume);
		const validDistance = distance !== null && distance.isFinite() && distance.isGreaterThanOrEqualTo(0);

		statisticsById.set(row.id, {
			distanceMiles: validDistance ? distance.toFixed() : null,
			// The current refill replenishes fuel used since the preceding refill of this fuel type.
			litersPer100Km:
				validDistance && distance.isGreaterThan(0) && volume?.isFinite() && volume.isGreaterThan(0)
					? volume.times(100).dividedBy(distance.times('1.609344')).toFixed(2)
					: null
		});
		previousByFuel.set(row.fuelType, row);
	}

	return rows.map((row) => ({ ...row, ...statisticsById.get(row.id)! }));
}

type ConsumptionTotals = Map<string, { volume: Amount; distanceMiles: Amount }>;

function consumptionAverages(totals: ConsumptionTotals): Record<string, string | null> {
	return Object.fromEntries(
		[...totals].map(([fuelType, { volume, distanceMiles }]) => [
			fuelType,
			distanceMiles.isGreaterThan(0)
				? volume.times(100).dividedBy(distanceMiles.times('1.609344')).toFixed(2)
				: null
		])
	);
}

// Use exact volumes and distances, not the rounded per-refuel consumption values.
export function getRefuelConsumptionSummary(rows: (RefuelConsumptionRecord & RefuelStatistics)[]) {
	const totalsByYear = new Map<string, ConsumptionTotals>();
	const allTime: ConsumptionTotals = new Map();

	for (const row of rows) {
		const year = row.occurredAt.slice(0, 4);
		const yearTotals: ConsumptionTotals = totalsByYear.get(year) ?? new Map();
		totalsByYear.set(year, yearTotals);
		const volume = row.volume === null ? null : toAmount(row.volume);
		const distance = row.distanceMiles === null ? null : toAmount(row.distanceMiles);

		for (const totals of [yearTotals, allTime]) {
			const fuel = totals.get(row.fuelType) ?? {
				volume: toAmount('0'),
				distanceMiles: toAmount('0')
			};
			totals.set(row.fuelType, fuel);
			if (volume?.isFinite() && volume.isGreaterThan(0) && distance?.isFinite() && distance.isGreaterThan(0)) {
				fuel.volume = fuel.volume.plus(volume);
				fuel.distanceMiles = fuel.distanceMiles.plus(distance);
			}
		}
	}

	return {
		years: [...totalsByYear]
			.sort(([first], [second]) => second.localeCompare(first))
			.map(([year, totals]) => ({ year, averages: consumptionAverages(totals) })),
		allTime: consumptionAverages(allTime)
	};
}

type RefuelCostRecord = RefuelMileageRecord & {
	fuelType: string;
	priceEur: string | null;
};

export type FuelCostPerKm = { eurPerKm: string; complete: boolean };

type CostInterval = { start: Amount; end: Amount; costEur: Amount | null };
type FuelCosts = { baseline: Amount; latestRefillMileage: Amount; intervals: CostInterval[] };
type FuelUsage = { refilledMiles: Amount; pricedMiles: Amount; pricedCostEur: Amount; pendingMiles: Amount };

const zero = toAmount('0');

// Each refill pays for the distance since the previous refill of the same fuel. A fuel is in use
// from its first counted refuel onwards, including after its latest refill.
function getFuelCosts(rows: RefuelCostRecord[], lpgInstalledOn: string | null) {
	const counted = sortChronologically(rows).filter((row) => !isBeforeLpgInstallation(row, lpgInstalledOn));
	const fuels = new Map<string, FuelCosts>();
	const intervalById = new Map<number, CostInterval>();

	for (const row of counted) {
		const mileage = toAmount(row.mileage);
		const costEur = row.priceEur === null ? null : toAmount(row.priceEur);
		const fuel = fuels.get(row.fuelType);
		if (!fuel) {
			fuels.set(row.fuelType, { baseline: mileage, latestRefillMileage: mileage, intervals: [] });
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

	return { counted, fuels: [...fuels.values()], intervalById };
}

function addFuelUsage(usage: Map<FuelCosts, FuelUsage>, fuels: FuelCosts[], from: Amount, to: Amount) {
	for (const fuel of fuels) {
		if (!to.isGreaterThan(BigNumber.max(from, fuel.baseline))) continue;

		const totals = usage.get(fuel) ?? { refilledMiles: zero, pricedMiles: zero, pricedCostEur: zero, pendingMiles: zero };
		for (const { start, end, costEur } of fuel.intervals) {
			const overlap = BigNumber.min(to, end).minus(BigNumber.max(from, start));
			if (!overlap.isGreaterThan(0)) continue;
			totals.refilledMiles = totals.refilledMiles.plus(overlap);
			if (!costEur) continue;
			totals.pricedMiles = totals.pricedMiles.plus(overlap);
			totals.pricedCostEur = totals.pricedCostEur.plus(costEur.times(overlap).dividedBy(end.minus(start)));
		}
		// Fuel burned since the latest refill is paid for by the next one.
		const pendingMiles = to.minus(BigNumber.max(from, fuel.latestRefillMileage));
		if (pendingMiles.isGreaterThan(0)) totals.pendingMiles = totals.pendingMiles.plus(pendingMiles);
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
	return { eurPerKm: costEur.dividedBy(distanceMiles.times('1.609344')).toFixed(3), complete };
}

// Covers the same distance as the refuel's consumption: since the previous refuel of its fuel.
export function withRefuelCostPerKm<T extends RefuelCostRecord>(rows: T[], lpgInstalledOn: string | null = null) {
	const { fuels, intervalById } = getFuelCosts(rows, lpgInstalledOn);

	return rows.map((row) => {
		const interval = intervalById.get(row.id);
		if (!interval?.costEur) return { ...row, costPerKm: null };
		const usage = new Map<FuelCosts, FuelUsage>();
		addFuelUsage(usage, fuels, interval.start, interval.end);
		return { ...row, costPerKm: getCostPerKm(usage, interval.end.minus(interval.start)) };
	});
}

// Each stretch between consecutive refuels of any fuel counts toward the year it ends.
export function getRefuelCostSummary(rows: RefuelCostRecord[], lpgInstalledOn: string | null = null) {
	const { counted, fuels } = getFuelCosts(rows, lpgInstalledOn);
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
			addFuelUsage(totals.usage, fuels, from, to);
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

function positiveAmount(value: string | null) {
	const trimmed = value?.trim() ?? '';
	if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(trimmed)) return null;
	const amount = toAmount(trimmed);
	return amount.isGreaterThan(0) ? amount : null;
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
