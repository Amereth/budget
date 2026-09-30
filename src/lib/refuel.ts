import { toAmount } from './amount';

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
export function withRefuelStatistics<T extends RefuelConsumptionRecord>(rows: T[]) {
	const previousByFuel = new Map<string, T>();
	const statisticsById = new Map<number, RefuelStatistics>();
	const chronologicalRows = [...rows].sort((first, second) => {
		return first.occurredAt.localeCompare(second.occurredAt) || first.id - second.id;
	});

	for (const row of chronologicalRows) {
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
