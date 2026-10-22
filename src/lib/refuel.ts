import { toAmount, type Amount } from './amount';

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

// Rows must belong to the same car. Preserve their display order while comparing chronologically.
export function withRefuelStatistics<T extends RefuelConsumptionRecord>(
	rows: T[],
	lpgInstalledOn: string | null = null
) {
	const previousByFuel = new Map<string, T>();
	const statisticsById = new Map<number, RefuelStatistics>();
	const chronologicalRows = [...rows].sort((first, second) => {
		return first.occurredAt.localeCompare(second.occurredAt) || first.id - second.id;
	});

	for (const row of chronologicalRows) {
		// An LPG interval needs both refuels on or after installation; a date alone has no mileage.
		if (row.fuelType === 'lpg' && lpgInstalledOn && row.occurredAt.slice(0, 10) < lpgInstalledOn) {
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
