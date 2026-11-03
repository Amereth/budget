import { fail } from '@sveltejs/kit';
import { asc, desc, eq } from 'drizzle-orm';

import { toAmount } from '$lib/amount';
import { db } from '$lib/server/db';
import { cars, maintenanceEvents, type MaintenanceEvent } from '$lib/server/db/schema';
import {
	isMoneyAmount,
	loadPartsByEvent,
	loadUsedParts,
	loadUsedTags,
	readPartValues,
	replaceEventParts,
	validateParts
} from '$lib/server/maintenance-parts';
import { MAX_RICH_TEXT_LENGTH, sanitizeRichText } from '$lib/server/rich-text';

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
		mileage: textValue(data, 'mileage'),
		parts: readPartValues(data)
	};
}

function validate(values: MaintenanceValues) {
	const invalid = (error: string) => ({ error, event: null, parts: null });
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
	if (values.totalSpent && !isMoneyAmount(values.totalSpent)) {
		return invalid('Total spent must be zero or a positive number.');
	}
	if (!isCurrency(currency)) {
		return invalid('Choose a valid currency.');
	}
	const description = sanitizeRichText(values.description);
	if (!description) {
		return invalid('Description is required.');
	}
	if (description.length > MAX_RICH_TEXT_LENGTH) {
		return invalid('Description is too long.');
	}
	if (
		values.mileage &&
		(!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(values.mileage) || !toAmount(values.mileage).isGreaterThan(0))
	) {
		return invalid('Mileage must be a positive number.');
	}
	const { error: partsError, parts } = validateParts(values.parts);
	if (!parts) return invalid(partsError);

	return {
		error: null,
		parts,
		event: {
			carId,
			occurredOn: values.occurredOn,
			totalSpent: values.totalSpent || null,
			currency,
			description,
			mileage: values.mileage || null
		}
	};
}

export const load: PageServerLoad = ({ url }) => {
	const carRows = db.select().from(cars).orderBy(asc(cars.model), asc(cars.id)).all();
	const usedParts = loadUsedParts(db);
	// Unknown or stale part ids show the whole history, like wishlist tag filters.
	const activePart = usedParts.find((part) => String(part.id) === url.searchParams.get('part')) ?? null;
	const partsByEvent = loadPartsByEvent(db);
	const maintenance = db
		.select({ event: maintenanceEvents, car: cars })
		.from(maintenanceEvents)
		.innerJoin(cars, eq(maintenanceEvents.carId, cars.id))
		.orderBy(desc(maintenanceEvents.occurredOn), desc(maintenanceEvents.id))
		.all()
		.map((row) => ({ ...row, parts: partsByEvent.get(row.event.id) ?? [] }));

	return {
		cars: carRows,
		selectedCarId: carRows.length === 1 ? String(carRows[0].id) : '',
		parts: usedParts,
		partTags: loadUsedTags(db),
		activePart,
		maintenance: activePart
			? maintenance.filter(({ parts }) => parts.some((part) => part.partId === activePart.id))
			: maintenance
	};
};

export const actions: Actions = {
	createMaintenance: async ({ request, locals }) => {
		const action = 'createMaintenance' as const;
		if (!locals.user) return fail(401, { action, error: 'Unauthorized.', values: undefined });

		const values = readValues(await request.formData());
		const { error, event, parts } = validate(values);
		if (!event) return fail(400, { action, error, values });

		db.transaction((tx) => {
			const { id } = tx.insert(maintenanceEvents).values(event).returning({ id: maintenanceEvents.id }).get();
			replaceEventParts(tx, id, parts);
		});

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

		const { error, event, parts } = validate(values);
		if (!event) return failUpdate(400, error);

		const updated = db.transaction((tx) => {
			const row = tx
				.update(maintenanceEvents)
				.set(event)
				.where(eq(maintenanceEvents.id, eventId))
				.returning({ id: maintenanceEvents.id })
				.get();
			if (row) replaceEventParts(tx, row.id, parts);
			return row;
		});
		if (!updated) return failUpdate(404, 'Maintenance event not found.');

		return { action, eventId, success: 'Maintenance event updated.' };
	}
};
