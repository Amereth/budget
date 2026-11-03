import { fail } from '@sveltejs/kit';
import { asc, desc, eq } from 'drizzle-orm';

import { toAmount } from '$lib/amount';
import { db } from '$lib/server/db';
import { cars, maintenanceEvents, type MaintenanceEvent } from '$lib/server/db/schema';

import type { Actions, PageServerLoad } from './$types';

type MaintenanceValues = ReturnType<typeof readValues>;

function textValue(data: FormData, name: string) {
	const value = data.get(name);
	return typeof value === 'string' ? value.trim() : '';
}

function isValidDate(value: string) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
	const date = new Date(`${value}T00:00:00Z`);
	return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isCurrency(value: string): value is MaintenanceEvent['currency'] {
	return value === 'EUR' || value === 'UAH' || value === 'RON';
}

function readValues(data: FormData) {
	return {
		carId: textValue(data, 'carId'),
		occurredOn: textValue(data, 'occurredOn'),
		totalSpent: textValue(data, 'totalSpent'),
		currency: textValue(data, 'currency') || 'RON',
		description: textValue(data, 'description'),
		mileage: textValue(data, 'mileage')
	};
}

function validate(values: MaintenanceValues) {
	const invalid = (error: string) => ({ error, event: null });
	const carId = Number(values.carId);
	const { currency } = values;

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
	if (!isCurrency(currency)) {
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

	return {
		error: null,
		event: {
			carId,
			occurredOn: values.occurredOn,
			totalSpent: values.totalSpent || null,
			currency,
			description: values.description,
			mileage: values.mileage || null
		}
	};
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
		const action = 'createMaintenance' as const;
		if (!locals.user) return fail(401, { action, error: 'Unauthorized.', values: undefined });

		const values = readValues(await request.formData());
		const { error, event } = validate(values);
		if (!event) return fail(400, { action, error, values });

		db.insert(maintenanceEvents).values(event).run();

		return { action, success: 'Maintenance event saved.' };
	},

	updateMaintenance: async ({ request, locals }) => {
		const action = 'updateMaintenance' as const;
		if (!locals.user) {
			return fail(401, { action, error: 'Unauthorized.', eventId: undefined, values: undefined });
		}

		const data = await request.formData();
		const eventId = Number(textValue(data, 'eventId'));
		const values = readValues(data);
		const failUpdate = (status: number, error: string) => fail(status, { action, error, eventId, values });

		if (!Number.isSafeInteger(eventId) || eventId <= 0) {
			return failUpdate(400, 'Invalid maintenance event.');
		}

		const { error, event } = validate(values);
		if (!event) return failUpdate(400, error);

		const updated = db
			.update(maintenanceEvents)
			.set(event)
			.where(eq(maintenanceEvents.id, eventId))
			.returning({ id: maintenanceEvents.id })
			.get();
		if (!updated) return failUpdate(404, 'Maintenance event not found.');

		return { action, eventId, success: 'Maintenance event updated.' };
	}
};
