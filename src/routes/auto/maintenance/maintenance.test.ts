import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';

import { cars, maintenanceEvents } from '$lib/server/db/schema';

import type { RequestEvent } from './$types';

let db: typeof import('$lib/server/db').db;
let route: typeof import('./+page.server');
let directory: string;
let ownsDatabase = false;

beforeAll(async () => {
	directory = mkdtempSync(join(tmpdir(), 'budget-maintenance-test-'));
	const databasePath = join(realpathSync(directory), 'test.sqlite');
	const previousDatabaseUrl = process.env.DATABASE_URL;
	process.env.DATABASE_URL = databasePath;

	try {
		({ db } = await import('$lib/server/db'));
		// Fail before writing if another suite already initialized the shared connection.
		const connection = db.$client.query<{ file: string }, []>('PRAGMA database_list').get();
		expect(connection?.file).toBe(databasePath);
		ownsDatabase = true;
		migrate(db, { migrationsFolder: 'drizzle' });
		route = await import('./+page.server');
	} finally {
		if (previousDatabaseUrl === undefined) delete process.env.DATABASE_URL;
		else process.env.DATABASE_URL = previousDatabaseUrl;
	}
});

beforeEach(() => {
	db.delete(maintenanceEvents).run();
	db.delete(cars).run();
});

afterAll(() => {
	if (ownsDatabase) db.$client.close();
	if (directory) rmSync(directory, { recursive: true, force: true });
});

function addCar(model = 'Toyota Corolla', isDefault = false) {
	return db.insert(cars).values({ model, year: 2020, isDefault }).returning().get();
}

function pageData() {
	return route.load({} as Parameters<NonNullable<typeof route.load>>[0]);
}

async function submit(values: Record<string, string> = {}, authenticated = true) {
	const body = new FormData();
	for (const [key, value] of Object.entries({
		carId: String(db.select().from(cars).get()?.id ?? ''),
		occurredOn: '2026-09-30',
		totalSpent: '125.50',
		currency: 'RON',
		description: 'Oil and filter change',
		...values
	})) {
		body.set(key, value);
	}

	return route.actions.createMaintenance({
		request: new Request('http://localhost/auto/maintenance?/createMaintenance', {
			method: 'POST',
			body
		}),
		locals: { user: authenticated ? { id: 'test-user' } : null }
	} as RequestEvent);
}

async function submitUpdate(eventId: number, values: Record<string, string> = {}, authenticated = true) {
	const body = new FormData();
	for (const [key, value] of Object.entries({
		eventId: String(eventId),
		carId: String(db.select().from(cars).get()?.id ?? ''),
		occurredOn: '2026-10-01',
		totalSpent: '200',
		currency: 'EUR',
		description: 'Brake pads',
		mileage: '120000',
		...values
	})) {
		body.set(key, value);
	}

	return route.actions.updateMaintenance({
		request: new Request('http://localhost/auto/maintenance?/updateMaintenance', {
			method: 'POST',
			body
		}),
		locals: { user: authenticated ? { id: 'test-user' } : null }
	} as RequestEvent);
}

describe('maintenance', () => {
	test('handles no cars and preselects the only car even when it is not the default', async () => {
		expect(await pageData()).toMatchObject({ cars: [], selectedCarId: '', maintenance: [] });
		const car = addCar();
		expect(await pageData()).toMatchObject({ selectedCarId: String(car.id), cars: [car] });
	});

	test('requires a choice with multiple cars and saves against the selected car', async () => {
		addCar('Toyota Corolla', true);
		const secondCar = addCar('Honda Civic');
		expect(await pageData()).toMatchObject({ selectedCarId: '' });
		expect(await submit({ carId: '' })).toMatchObject({ status: 400 });
		expect(await submit({ carId: String(secondCar.id), currency: 'EUR' })).toMatchObject({
			success: 'Maintenance event saved.'
		});
		expect(db.select().from(maintenanceEvents).all()).toMatchObject([
			{ carId: secondCar.id, occurredOn: '2026-09-30', totalSpent: '125.50', currency: 'EUR', description: 'Oil and filter change' }
		]);
	});

	test('preserves exact amounts and multiline descriptions, and shows newest events first', async () => {
		const car = addCar();
		const description = 'Changed oil\nReplaced filter';
		await submit({ occurredOn: '2026-09-29' });
		await submit({ totalSpent: '9007199254740993.12', description });
		await submit({ totalSpent: '0', description: 'Warranty service' });
		const loaded = await pageData();
		expect(loaded?.maintenance).toMatchObject([
			{ event: { totalSpent: '0', description: 'Warranty service' }, car },
			{ event: { totalSpent: '9007199254740993.12', description }, car },
			{ event: { occurredOn: '2026-09-29' }, car }
		]);
	});

	test.each(['-1', 'NaN', 'Infinity', '1e3', '12abc'])('rejects invalid total spent: %s', async (totalSpent) => {
		addCar();
		expect(await submit({ totalSpent })).toMatchObject({
			status: 400,
			data: { values: { totalSpent, description: 'Oil and filter change' } }
		});
		expect(db.select().from(maintenanceEvents).all()).toEqual([]);
	});

	test.each(['', '2026-02-29', '2026-04-31', '2026-13-01', '0000-01-01', '2026-09-30T10:00'])('rejects invalid date: %s', async (occurredOn) => {
		addCar();
		expect(await submit({ occurredOn })).toMatchObject({ status: 400 });
		expect(db.select().from(maintenanceEvents).all()).toEqual([]);
	});

	test('accepts leap days and trims the description', async () => {
		addCar();
		expect(await submit({ occurredOn: '2024-02-29', description: '  New tires  ' })).toMatchObject({
			success: 'Maintenance event saved.'
		});
		expect(db.select().from(maintenanceEvents).get()?.description).toBe('New tires');
	});

	test('stores optional fields when provided and null when left empty', async () => {
		addCar();
		await submit({ mileage: ' 123456.7 ' });
		await submit({ totalSpent: '', mileage: '' });
		expect(db.select().from(maintenanceEvents).all()).toMatchObject([
			{ totalSpent: '125.50', mileage: '123456.7' },
			{ totalSpent: null, mileage: null }
		]);
	});

	test.each(['0', '-1', 'NaN', '1e3', '12abc'])('rejects invalid mileage: %s', async (mileage) => {
		addCar();
		expect(await submit({ mileage })).toMatchObject({ status: 400, data: { values: { mileage } } });
		expect(db.select().from(maintenanceEvents).all()).toEqual([]);
	});

	test('rejects unknown cars, unsupported currencies, empty descriptions, and unauthenticated writes', async () => {
		const car = addCar();
		const invalidValues: Record<string, string>[] = [
			{ carId: String(car.id + 1) },
			{ currency: 'USD' },
			{ description: '  ' }
		];
		for (const values of invalidValues) {
			expect(await submit(values)).toMatchObject({ status: 400 });
		}
		expect(await submit({}, false)).toMatchObject({ status: 401 });
		expect(db.select().from(maintenanceEvents).all()).toEqual([]);
	});

	test('updates every field of an event, including moving it to another car', async () => {
		addCar('Toyota Corolla');
		const secondCar = addCar('Honda Civic');
		await submit();
		await submit({ description: 'Untouched' });
		const [event, other] = db.select().from(maintenanceEvents).all();

		expect(
			await submitUpdate(event.id, { carId: String(secondCar.id), description: '  Brake pads\nDiscs  ' })
		).toMatchObject({ action: 'updateMaintenance', eventId: event.id, success: 'Maintenance event updated.' });
		expect(db.select().from(maintenanceEvents).all()).toEqual([
			{
				...event,
				carId: secondCar.id,
				occurredOn: '2026-10-01',
				totalSpent: '200',
				currency: 'EUR',
				description: 'Brake pads\nDiscs',
				mileage: '120000'
			},
			other
		]);
	});

	test('clears optional fields on update', async () => {
		addCar();
		await submit({ mileage: '1000' });
		const event = db.select().from(maintenanceEvents).get()!;
		await submitUpdate(event.id, { totalSpent: '', mileage: '' });
		expect(db.select().from(maintenanceEvents).get()).toMatchObject({ totalSpent: null, mileage: null });
	});

	test('rejects invalid updates and returns the submitted values without changing the event', async () => {
		const car = addCar();
		await submit();
		const event = db.select().from(maintenanceEvents).get()!;
		const invalidValues: Record<string, string>[] = [
			{ carId: String(car.id + 1) },
			{ occurredOn: '2026-02-30' },
			{ totalSpent: '-1' },
			{ currency: 'USD' },
			{ description: '' },
			{ mileage: '0' }
		];
		for (const values of invalidValues) {
			expect(await submitUpdate(event.id, values)).toMatchObject({
				status: 400,
				data: { action: 'updateMaintenance', eventId: event.id, values }
			});
		}
		expect(await submitUpdate(event.id, {}, false)).toMatchObject({ status: 401 });
		expect(db.select().from(maintenanceEvents).get()).toEqual(event);
	});

	test('rejects updates to missing or malformed events', async () => {
		addCar();
		await submit();
		const event = db.select().from(maintenanceEvents).get()!;
		expect(await submitUpdate(event.id + 1)).toMatchObject({ status: 404 });
		for (const eventId of [0, -1, Number.NaN]) {
			expect(await submitUpdate(eventId)).toMatchObject({ status: 400 });
		}
		expect(db.select().from(maintenanceEvents).get()).toEqual(event);
	});
});
