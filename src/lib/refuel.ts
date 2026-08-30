import { toAmount } from './amount';

export type RefuelMileageRecord = {
	id: number;
	occurredAt: string;
	mileage: string;
};

export function getMaximumMileage(mileages: string[]) {
	return mileages.reduce<string | null>((maximum, mileage) => {
		return maximum === null || toAmount(mileage).isGreaterThan(maximum) ? mileage : maximum;
	}, null);
}

export function getMileageBounds(
	rows: RefuelMileageRecord[],
	occurredAt: string,
	refuelId: number
) {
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
