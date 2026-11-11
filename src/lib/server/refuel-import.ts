import { eq } from 'drizzle-orm';

import { toAmount } from '../amount';
import { getMileageBounds } from '../refuel';
import type { db } from './db';
import { cars, refuels } from './db/schema';

export class RefuelImportError extends Error {}

const allowedFields = new Set(['fuelType', 'fuelPrice', 'volume', 'currency', 'occurredAt', 'mileage']);

function positiveDecimal(value: unknown, field: string, entry: number): string {
	if (typeof value === 'number' && Number.isFinite(value) && value > Number.MAX_SAFE_INTEGER) {
		throw new RefuelImportError(`Entry ${entry}: ${field} is too large for a JSON number. Use a quoted decimal string.`);
	}
	const decimal = typeof value === 'number' && Number.isFinite(value)
		? toAmount(String(value)).toFixed()
		: typeof value === 'string' ? value.trim() : '';
	if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(decimal) || !toAmount(decimal).isGreaterThan(0)) {
		throw new RefuelImportError(`Entry ${entry}: ${field} must be a positive number or decimal string.`);
	}
	return decimal;
}

function parseEntry(value: unknown, index: number) {
	const entry = index + 1;
	if (!value || typeof value !== 'object' || Array.isArray(value)) {
		throw new RefuelImportError(`Entry ${entry}: expected a refuel object.`);
	}
	const row = value as Record<string, unknown>;
	for (const field of Object.keys(row)) {
		if (!allowedFields.has(field)) {
			throw new RefuelImportError(`Entry ${entry}: unknown field "${field}".`);
		}
	}
	const fuelType = row.fuelType;
	if (fuelType !== 'lpg' && fuelType !== 'benzine') {
		throw new RefuelImportError(`Entry ${entry}: fuelType must be "lpg" or "benzine".`);
	}
	const currency = row.currency === undefined ? 'RON' : row.currency;
	if (currency !== 'RON' && currency !== 'EUR' && currency !== 'UAH' && currency !== 'TRY') {
		throw new RefuelImportError(`Entry ${entry}: currency must be "RON", "EUR", "UAH", or "TRY".`);
	}
	const occurredAt = typeof row.occurredAt === 'string' ? row.occurredAt.trim() : '';
	const date = new Date(`${occurredAt}:00Z`);
	if (
		!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(occurredAt) ||
		occurredAt.startsWith('0000') || Number.isNaN(date.getTime()) ||
		date.toISOString().slice(0, 16) !== occurredAt
	) {
		throw new RefuelImportError(`Entry ${entry}: occurredAt must be a valid local date and time in YYYY-MM-DDTHH:mm format.`);
	}

	return {
		entry,
		values: {
			fuelType,
			currency,
			occurredAt,
			volume: positiveDecimal(row.volume, 'volume', entry),
			mileage: positiveDecimal(row.mileage, 'mileage', entry),
			fuelPrice: row.fuelPrice === undefined || row.fuelPrice === null || row.fuelPrice === ''
				? null : positiveDecimal(row.fuelPrice, 'fuelPrice', entry)
		} satisfies Omit<typeof refuels.$inferInsert, 'carId'>
	};
}

export function importRefuels(database: typeof db, carId: number, source: string): number {
	let parsed: unknown;
	try {
		parsed = JSON.parse(source);
	} catch (error) {
		throw new RefuelImportError(`Invalid JSON: ${error instanceof Error ? error.message : 'check the JSON syntax.'}`);
	}
	if (!Array.isArray(parsed) || parsed.length === 0) {
		throw new RefuelImportError('Enter a non-empty JSON array of refuel objects.');
	}
	const entries = parsed.map(parseEntry).sort((first, second) =>
		first.values.occurredAt.localeCompare(second.values.occurredAt) || first.entry - second.entry
	);

	return database.transaction((transactionDb) => {
		const car = transactionDb.select().from(cars).where(eq(cars.id, carId)).get();
		if (!car) throw new RefuelImportError('Car not found. Add a car before importing refuels.');
		const history = transactionDb
			.select({ id: refuels.id, occurredAt: refuels.occurredAt, mileage: refuels.mileage })
			.from(refuels)
			.where(eq(refuels.carId, carId))
			.all();

		for (const { entry, values } of entries) {
			if (values.fuelType === 'lpg' && car.lpgInstalledOn && values.occurredAt.slice(0, 10) < car.lpgInstalledOn) {
				throw new RefuelImportError(`Entry ${entry}: occurredAt is before the LPG installation date (${car.lpgInstalledOn}).`);
			}
			if (values.fuelType === 'lpg' && car.lpgInstalledMileage && toAmount(values.mileage).isLessThan(car.lpgInstalledMileage)) {
				throw new RefuelImportError(`Entry ${entry}: mileage is below the LPG installation mileage (${car.lpgInstalledMileage}).`);
			}
			const bounds = getMileageBounds(history, values.occurredAt);
			if (bounds.minimum !== null && toAmount(values.mileage).isLessThan(bounds.minimum)) {
				throw new RefuelImportError(`Entry ${entry}: mileage cannot be lower than the previous value of ${bounds.minimum}.`);
			}
			if (bounds.maximum !== null && toAmount(values.mileage).isGreaterThan(bounds.maximum)) {
				throw new RefuelImportError(`Entry ${entry}: mileage cannot be higher than the following value of ${bounds.maximum}.`);
			}
			try {
				const inserted = transactionDb.insert(refuels)
					.values({ ...values, carId })
					.returning({ id: refuels.id, occurredAt: refuels.occurredAt, mileage: refuels.mileage })
					.get();
				history.push(inserted);
			} catch (error) {
				throw new RefuelImportError(`Entry ${entry}: the database could not save this refuel.`, { cause: error });
			}
		}
		return entries.length;
	}, { behavior: 'immediate' });
}
