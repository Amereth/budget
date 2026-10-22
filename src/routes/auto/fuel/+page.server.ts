import { fail } from '@sveltejs/kit';
import { and, desc, eq } from 'drizzle-orm';

import { toAmount } from '$lib/amount';
import {
	getFuelPriceFromPerLitre,
	getFuelPricePerLitre,
	getMileageBounds,
	getRefuelConsumptionSummary,
	getRefuelCostSummary,
	withRefuelCostPerKm,
	withRefuelStatistics
} from '$lib/refuel';
import { db } from '$lib/server/db';
import { cars, refuels } from '$lib/server/db/schema';
import { getEurRates, toEur } from '$lib/server/exchange-rates';
import { importRefuels, RefuelImportError } from '$lib/server/refuel-import';

import type { Actions, PageServerLoad } from './$types';

function getDefaultCar() {
	return db.select().from(cars).where(eq(cars.isDefault, true)).get() ?? null;
}

function textValue(data: FormData, name: string) {
	const value = data.get(name);
	return typeof value === 'string' ? value.trim() : '';
}

function isPositiveDecimal(value: string) {
	return /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value) && toAmount(value).isGreaterThan(0);
}

function isCurrency(value: string) {
	return value === 'EUR' || value === 'UAH' || value === 'RON' || value === 'TRY';
}

function localNow() {
	const now = new Date();
	const shifted = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
	return shifted.toISOString().slice(0, 16);
}

export const load: PageServerLoad = async () => {
	const car = getDefaultCar();
	const refuelRows = car
		? db
				.select()
				.from(refuels)
				.where(eq(refuels.carId, car.id))
				.orderBy(desc(refuels.occurredAt), desc(refuels.id))
				.all()
		: [];
	// Prices are converted at the rate for each refuel's own date.
	const { rates, unavailable } = await getEurRates(
		db,
		refuelRows
			.filter((refuel) => refuel.fuelPrice !== null)
			.map((refuel) => ({ currency: refuel.currency, date: refuel.occurredAt.slice(0, 10) }))
	);
	const pricedRows = refuelRows.map((refuel) => ({
		...refuel,
		priceEur: toEur(rates, refuel.fuelPrice, refuel.currency, refuel.occurredAt.slice(0, 10))
	}));
	const refuelHistory = withRefuelCostPerKm(
		withRefuelStatistics(pricedRows, car?.lpgInstalledOn),
		car?.lpgInstalledOn
	).map((refuel) => ({
		...refuel,
		pricePerLitre: getFuelPricePerLitre(refuel.fuelPrice, refuel.volume)
	}));

	return {
		car,
		refuels: refuelHistory,
		consumptionSummary: getRefuelConsumptionSummary(refuelHistory),
		costSummary: getRefuelCostSummary(pricedRows, car?.lpgInstalledOn),
		exchangeRatesUnavailable: unavailable
	};
};

export const actions: Actions = {
	bulkCreateRefuels: async ({ request, locals }) => {
		const failImport = (status: number, error: string) =>
			fail(status, { action: 'bulkCreateRefuels' as const, error: `${error} No refuels were added.` });
		if (!locals.user) return failImport(401, 'Unauthorized.');
		const car = getDefaultCar();
		if (!car) return failImport(400, 'Add a car before importing refuels.');

		const data = await request.formData();
		try {
			const count = importRefuels(db, car.id, textValue(data, 'json'));
			return { action: 'bulkCreateRefuels' as const, success: `${count} refuel${count === 1 ? '' : 's'} added.`, count };
		} catch (error) {
			if (error instanceof RefuelImportError) return failImport(400, error.message);
			return failImport(500, 'The database could not complete the import. Please try again.');
		}
	},

	createRefuel: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { action: 'createRefuel' as const, error: 'Unauthorized.' });

		const car = getDefaultCar();
		if (!car) {
			return fail(400, {
				action: 'createRefuel' as const,
				error: 'Add the default car before recording fuel.'
			});
		}

		const data = await request.formData();
		const fuelTypeValue = textValue(data, 'fuelType') || 'lpg';
		const currencyValue = textValue(data, 'currency') || 'RON';
		const fuelPrice = textValue(data, 'fuelPrice');
		const fuelPricePerLitre = textValue(data, 'fuelPricePerLitre');
		const volume = textValue(data, 'volume');
		const mileage = textValue(data, 'mileage');
		const occurredAt = textValue(data, 'occurredAt') || localNow();

		if (fuelTypeValue !== 'lpg' && fuelTypeValue !== 'benzine') {
			return fail(400, { action: 'createRefuel' as const, error: 'Choose a valid fuel type.' });
		}
		if (!isCurrency(currencyValue)) {
			return fail(400, { action: 'createRefuel' as const, error: 'Choose a valid currency.' });
		}
		if (fuelPrice && !isPositiveDecimal(fuelPrice)) {
			return fail(400, {
				action: 'createRefuel' as const,
				error: 'Total price must be a positive number.'
			});
		}
		if (fuelPricePerLitre && !isPositiveDecimal(fuelPricePerLitre)) {
			return fail(400, {
				action: 'createRefuel' as const,
				error: 'Price per litre must be a positive number.'
			});
		}
		if (!isPositiveDecimal(volume)) {
			return fail(400, {
				action: 'createRefuel' as const,
				error: 'Volume must be a positive number.'
			});
		}
		if (!isPositiveDecimal(mileage)) {
			return fail(400, {
				action: 'createRefuel' as const,
				error: 'Mileage must be a positive number.'
			});
		}

		if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(occurredAt)) {
			return fail(400, {
				action: 'createRefuel' as const,
				error: 'Choose a valid date and time.'
			});
		}
		if (fuelTypeValue === 'lpg' && car.lpgInstalledOn && occurredAt.slice(0, 10) < car.lpgInstalledOn) {
			return fail(400, {
				action: 'createRefuel' as const,
				error: `LPG refuels cannot be dated before the installation date (${car.lpgInstalledOn}).`
			});
		}

		const mileageBounds = getMileageBounds(
			db
				.select({ id: refuels.id, occurredAt: refuels.occurredAt, mileage: refuels.mileage })
				.from(refuels)
				.where(eq(refuels.carId, car.id))
				.all(),
			occurredAt
		);
		if (mileageBounds.minimum !== null && toAmount(mileage).isLessThan(mileageBounds.minimum)) {
			return fail(400, {
				action: 'createRefuel' as const,
				error: `Mileage cannot be lower than the previous value of ${mileageBounds.minimum}.`
			});
		}
		if (mileageBounds.maximum !== null && toAmount(mileage).isGreaterThan(mileageBounds.maximum)) {
			return fail(400, {
				action: 'createRefuel' as const,
				error: `Mileage cannot be higher than the following value of ${mileageBounds.maximum}.`
			});
		}

		db.insert(refuels)
			.values({
				carId: car.id,
				fuelType: fuelTypeValue,
				// Only the typed price is submitted; if both arrive, the total is what was paid.
				fuelPrice: fuelPrice || getFuelPriceFromPerLitre(fuelPricePerLitre, volume),
				volume,
				currency: currencyValue,
				occurredAt,
				mileage
			})
			.run();

		return { action: 'createRefuel' as const, success: 'Refuel saved.' };
	},

	updateRefuel: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { error: 'Unauthorized.' });

		const car = getDefaultCar();
		if (!car) return fail(400, { error: 'Car not found.' });

		const data = await request.formData();
		const refuelId = Number(textValue(data, 'refuelId'));
		const values = {
			fuelType: textValue(data, 'fuelType'),
			fuelPrice: textValue(data, 'fuelPrice'),
			volume: textValue(data, 'volume'),
			currency: textValue(data, 'currency'),
			occurredAt: textValue(data, 'occurredAt'),
			mileage: textValue(data, 'mileage')
		};
		const failUpdate = (status: number, error: string) => {
			return fail(status, {
				action: 'updateRefuel' as const,
				refuelId,
				error,
				values
			});
		};

		if (!Number.isInteger(refuelId) || refuelId <= 0) {
			return failUpdate(400, 'Invalid refuel entry.');
		}

		const existing = db
			.select()
			.from(refuels)
			.where(and(eq(refuels.id, refuelId), eq(refuels.carId, car.id)))
			.get();
		if (!existing) return failUpdate(404, 'Refuel entry not found.');

		if (values.fuelType !== 'lpg' && values.fuelType !== 'benzine') {
			return failUpdate(400, 'Choose a valid fuel type.');
		}
		if (!isCurrency(values.currency)) {
			return failUpdate(400, 'Choose a valid currency.');
		}
		if (values.fuelPrice && !isPositiveDecimal(values.fuelPrice)) {
			return failUpdate(400, 'Total price must be a positive number.');
		}
		if (values.volume && !isPositiveDecimal(values.volume)) {
			return failUpdate(400, 'Volume must be a positive number.');
		}
		if (!values.volume && existing.volume !== null) {
			return failUpdate(400, 'Volume must be a positive number.');
		}
		if (!isPositiveDecimal(values.mileage)) {
			return failUpdate(400, 'Mileage must be a positive number.');
		}
		if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(values.occurredAt)) {
			return failUpdate(400, 'Choose a valid date and time.');
		}
		if (values.fuelType === 'lpg' && car.lpgInstalledOn && values.occurredAt.slice(0, 10) < car.lpgInstalledOn) {
			return failUpdate(400, `LPG refuels cannot be dated before the installation date (${car.lpgInstalledOn}).`);
		}

		if (values.mileage !== existing.mileage || values.occurredAt !== existing.occurredAt) {
			const mileageBounds = getMileageBounds(
				db
					.select({ id: refuels.id, occurredAt: refuels.occurredAt, mileage: refuels.mileage })
					.from(refuels)
					.where(eq(refuels.carId, car.id))
					.all(),
				values.occurredAt,
				refuelId
			);

			if (mileageBounds.minimum !== null && toAmount(values.mileage).isLessThan(mileageBounds.minimum)) {
				return failUpdate(
					400,
					`Mileage cannot be lower than the previous value of ${mileageBounds.minimum}.`
				);
			}
			if (mileageBounds.maximum !== null && toAmount(values.mileage).isGreaterThan(mileageBounds.maximum)) {
				return failUpdate(
					400,
					`Mileage cannot be higher than the following value of ${mileageBounds.maximum}.`
				);
			}
		}

		db.update(refuels)
			.set({
				fuelType: values.fuelType,
				fuelPrice: values.fuelPrice || null,
				volume: values.volume || null,
				currency: values.currency,
				occurredAt: values.occurredAt,
				mileage: values.mileage
			})
			.where(eq(refuels.id, refuelId))
			.run();

		return { action: 'updateRefuel' as const, refuelId, success: 'Refuel updated.' };
	},

	deleteRefuel: async ({ request, locals }) => {
		const failDelete = (status: number, error: string) =>
			fail(status, { action: 'deleteRefuel' as const, error });

		if (!locals.user) return failDelete(401, 'Unauthorized.');

		const car = getDefaultCar();
		if (!car) return failDelete(400, 'Car not found.');

		const data = await request.formData();
		const refuelId = Number(textValue(data, 'refuelId'));
		if (!Number.isSafeInteger(refuelId) || refuelId <= 0) {
			return failDelete(400, 'Invalid refuel entry.');
		}

		const deleted = db
			.delete(refuels)
			.where(and(eq(refuels.id, refuelId), eq(refuels.carId, car.id)))
			.returning({ id: refuels.id })
			.get();
		if (!deleted) return failDelete(404, 'Refuel entry not found.');

		return { action: 'deleteRefuel' as const, refuelId, success: 'Refuel deleted.' };
	}
};
