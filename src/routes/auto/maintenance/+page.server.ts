import { fail } from '@sveltejs/kit';
import { asc, desc, eq } from 'drizzle-orm';

import { toAmount } from '$lib/amount';
import { db } from '$lib/server/db';
import { cars, maintenanceEvents } from '$lib/server/db/schema';

import type { Actions, PageServerLoad } from './$types';

function textValue(data: FormData, name: string) {
	const value = data.get(name);
	return typeof value === 'string' ? value.trim() : '';
}

function isValidDate(value: string) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
	const date = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const load: PageServerLoad = () => {
	const carRows = db.select().from(cars).orderBy(asc(cars.model), asc(cars.id)).all();

	return {
		cars: carRows,
		selectedCarId: carRows.length === 1 ? String(carRows[0].id) : '',
		maintenance: db
			.select({ event: maintenanceEvents, car: cars })
			.from(maintenanceEvents)
			.innerJoin(cars, eq(maintenanceEvents.carId, cars.id))
			.orderBy(desc(maintenanceEvents.occurredOn), desc(maintenanceEvents.id))
			.all()
	};
};

export const actions: Actions = {
	createMaintenance: async ({ request, locals }) => {
		if (!locals.user) return fail(401, { error: 'Unauthorized.', values: undefined });

		const data = await request.formData();
		const values = {
			carId: textValue(data, 'carId'),
			occurredOn: textValue(data, 'occurredOn'),
			totalSpent: textValue(data, 'totalSpent'),
			currency: textValue(data, 'currency') || 'RON',
			description: textValue(data, 'description'),
			mileage: textValue(data, 'mileage')
		};
		const invalid = (error: string) => fail(400, { error, values });
		const carId = Number(values.carId);

		if (!Number.isSafeInteger(carId) || carId <= 0) {
			return invalid('Choose a car.');
		}
		if (!db.select({ id: cars.id }).from(cars).where(eq(cars.id, carId)).get()) {
			return invalid('The selected car was not found. Choose an available car.');
		}
		if (!isValidDate(values.occurredOn)) {
			return invalid('Choose a valid date.');
		}
		if (
			values.totalSpent &&
			(!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(values.totalSpent) || !toAmount(values.totalSpent).isFinite())
		) {
			return invalid('Total spent must be zero or a positive number.');
		}
		if (values.currency !== 'EUR' && values.currency !== 'UAH' && values.currency !== 'RON') {
			return invalid('Choose a valid currency.');
		}
		if (!values.description) {
			return invalid('Description is required.');
		}
		if (
			values.mileage &&
			(!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(values.mileage) || !toAmount(values.mileage).isGreaterThan(0))
		) {
			return invalid('Mileage must be a positive number.');
		}

		db.insert(maintenanceEvents)
			.values({
				...values,
				carId,
				currency: values.currency,
				totalSpent: values.totalSpent || null,
				mileage: values.mileage || null
			})
			.run();

		return { success: 'Maintenance event saved.' };
	}
};
