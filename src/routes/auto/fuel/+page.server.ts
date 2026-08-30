import { fail } from '@sveltejs/kit';
import { desc, eq } from 'drizzle-orm';

import { db } from '$lib/server/db';
import { cars, refuels } from '$lib/server/db/schema';

import type { Actions, PageServerLoad } from './$types';

function getDefaultCar() {
	return db.select().from(cars).where(eq(cars.isDefault, true)).get() ?? null;
}

function textValue(data: FormData, name: string) {
	const value = data.get(name);
	return typeof value === 'string' ? value.trim() : '';
}

function isPositiveDecimal(value: string) {
	return /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value) && Number(value) > 0;
}

function localNow() {
	const now = new Date();
	const shifted = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
	return shifted.toISOString().slice(0, 16);
}

export const load: PageServerLoad = () => {
	const car = getDefaultCar();

	return {
		car,
		refuels: car
			? db
					.select()
					.from(refuels)
					.where(eq(refuels.carId, car.id))
					.orderBy(desc(refuels.occurredAt), desc(refuels.id))
					.all()
			: []
	};
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { error: 'Unauthorized.' });

		const car = getDefaultCar();
		if (!car) return fail(400, { error: 'Add the default car before recording fuel.' });

		const data = await request.formData();
		const fuelTypeValue = textValue(data, 'fuelType') || 'benzine';
		const currencyValue = textValue(data, 'currency') || 'RON';
		const fuelPrice = textValue(data, 'fuelPrice');
		const mileage = textValue(data, 'mileage');
		const occurredAt = textValue(data, 'occurredAt') || localNow();

		if (fuelTypeValue !== 'lpg' && fuelTypeValue !== 'benzine') {
			return fail(400, { error: 'Choose a valid fuel type.' });
		}
		if (currencyValue !== 'EUR' && currencyValue !== 'UAH' && currencyValue !== 'RON') {
			return fail(400, { error: 'Choose a valid currency.' });
		}
		if (!isPositiveDecimal(fuelPrice)) {
			return fail(400, { error: 'Fuel price must be a positive number.' });
		}
		if (!isPositiveDecimal(mileage)) {
			return fail(400, { error: 'Mileage must be a positive number.' });
		}
		if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(occurredAt)) {
			return fail(400, { error: 'Choose a valid date and time.' });
		}

		db.insert(refuels)
			.values({
				carId: car.id,
				fuelType: fuelTypeValue,
				fuelPrice,
				currency: currencyValue,
				occurredAt,
				mileage
			})
			.run();

		return { success: 'Refuel saved.' };
	}
};
