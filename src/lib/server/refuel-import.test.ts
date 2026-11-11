import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';

import type { db } from './db';
import * as schema from './db/schema';
import { importRefuels, RefuelImportError } from './refuel-import';

let database: typeof db;
let carId: number;

beforeEach(() => {
	database = drizzle({ connection: { source: ':memory:' }, schema });
	migrate(database, { migrationsFolder: 'drizzle' });
	carId = database.insert(schema.cars).values({ model: 'Test car', year: 2020, isDefault: true }).returning().get().id;
});

afterEach(() => database.$client.close());

function refuel(values: Record<string, unknown> = {}) {
	return { fuelType: 'lpg', occurredAt: '2026-01-02T10:00', volume: '10', mileage: '1100', ...values };
}

function save(rows: unknown[]) {
	return importRefuels(database, carId, JSON.stringify(rows));
}

function saved() {
	return database.select().from(schema.refuels).all();
}

describe('bulk refuel import', () => {
	test('imports unsorted entries chronologically, with defaults, optional prices, and exact decimal strings', () => {
		expect(save([
			refuel({ occurredAt: '2026-01-03T10:00', mileage: '9007199254740993.3', volume: 12.5, currency: 'EUR', fuelPrice: 3.45 }),
			refuel({ occurredAt: '2026-01-01T10:00', mileage: '9007199254740993.1', volume: '0.00000001', fuelType: 'benzine' }),
			refuel({ mileage: '9007199254740993.2', fuelPrice: null, currency: 'UAH' })
		])).toBe(3);
		expect(saved()).toMatchObject([
			{ carId, mileage: '9007199254740993.1', volume: '0.00000001', fuelType: 'benzine', currency: 'RON', fuelPrice: null },
			{ carId, mileage: '9007199254740993.2', currency: 'UAH', fuelPrice: null },
			{ carId, mileage: '9007199254740993.3', volume: '12.5', currency: 'EUR', fuelPrice: '3.45' }
		]);
	});

	test.each(['', '[{', '{}', 'null', '[]', '[null]', '[[]]', '[1]'])('rejects invalid JSON or array structure: %s', (source) => {
		expect(() => importRefuels(database, carId, source)).toThrow(RefuelImportError);
		expect(saved()).toEqual([]);
	});

	test.each([
		{ values: { fuelType: 'diesel' }, field: 'fuelType' },
		{ values: { fuelType: null }, field: 'fuelType' },
		{ values: { volume: undefined }, field: 'volume' },
		{ values: { volume: 0 }, field: 'volume' },
		{ values: { volume: -1 }, field: 'volume' },
		{ values: { volume: true }, field: 'volume' },
		{ values: { volume: {} }, field: 'volume' },
		{ values: { mileage: [] }, field: 'mileage' },
		{ values: { mileage: 'Infinity' }, field: 'mileage' },
		{ values: { mileage: 9007199254740992 }, field: 'mileage' },
		{ values: { fuelPrice: -1 }, field: 'fuelPrice' },
		{ values: { currency: 'USD' }, field: 'currency' },
		{ values: { currency: null }, field: 'currency' },
		{ values: { occurredAt: undefined }, field: 'occurredAt' },
		{ values: { occurredAt: '2026-02-29T10:00' }, field: 'occurredAt' },
		{ values: { occurredAt: '2026-04-31T10:00' }, field: 'occurredAt' },
		{ values: { occurredAt: '2026-01-02T24:00' }, field: 'occurredAt' },
		{ values: { occurredAt: '2026-01-02T10:00Z' }, field: 'occurredAt' },
		{ values: { occurredAt: '0000-01-02T10:00' }, field: 'occurredAt' },
		{ values: { carId: 123 }, field: 'carId' }
	])('identifies the original entry and invalid field: $field $values', ({ values, field }) => {
		expect(() => save([refuel(), refuel(values)])).toThrow(`Entry 2:`);
		expect(() => save([refuel(), refuel(values)])).toThrow(field);
		expect(saved()).toEqual([]);
	});

	test('accepts valid leap days and small JSON numbers', () => {
		expect(save([refuel({ occurredAt: '2024-02-29T10:00', volume: 0.00000001, mileage: 1000.5 })])).toBe(1);
		expect(saved()[0]).toMatchObject({ occurredAt: '2024-02-29T10:00', volume: '0.00000001', mileage: '1000.5' });
	});

	test('rolls back earlier inserts when a later LPG entry is before installation', () => {
		database.update(schema.cars).set({ lpgInstalledOn: '2026-01-03' }).run();
		expect(() => save([
			refuel({ fuelType: 'benzine', occurredAt: '2026-01-01T10:00', mileage: '1000' }),
			refuel()
		])).toThrow('Entry 2: occurredAt is before the LPG installation date (2026-01-03).');
		expect(saved()).toEqual([]);
		expect(save([
			refuel({ fuelType: 'benzine', occurredAt: '2026-01-01T10:00', mileage: '1000' }),
			refuel({ occurredAt: '2026-01-03T00:00' })
		])).toBe(2);
	});

	test('rejects LPG entries below the installation mileage but keeps benzine history', () => {
		database.update(schema.cars).set({ lpgInstalledMileage: '1050' }).run();
		expect(() => save([
			refuel({ fuelType: 'benzine', occurredAt: '2026-01-01T10:00', mileage: '1000' }),
			refuel({ mileage: '1049.9' })
		])).toThrow('Entry 2: mileage is below the LPG installation mileage (1050).');
		expect(saved()).toEqual([]);
		expect(save([
			refuel({ fuelType: 'benzine', occurredAt: '2026-01-01T10:00', mileage: '1000' }),
			refuel({ mileage: '1050' })
		])).toBe(2);
	});

	test('checks mileage against earlier and later saved refuels without changing existing data', () => {
		save([
			refuel({ occurredAt: '2026-01-01T10:00', mileage: '1000' }),
			refuel({ occurredAt: '2026-01-04T10:00', mileage: '1400' })
		]);
		const original = saved();
		expect(() => save([refuel({ mileage: '999' })])).toThrow('previous value of 1000');
		expect(() => save([refuel({ mileage: '1401' })])).toThrow('following value of 1400');
		expect(saved()).toEqual(original);
	});

	test('checks mileage between batch entries and reports their original array positions after sorting', () => {
		expect(() => save([
			refuel({ occurredAt: '2026-01-03T10:00', mileage: '1099' }),
			refuel({ occurredAt: '2026-01-01T10:00', mileage: '1000' }),
			refuel()
		])).toThrow('Entry 1: mileage cannot be lower than the previous value of 1100.');
		expect(saved()).toEqual([]);
	});

	test('orders identical timestamps after existing rows and in input order, allowing equal mileage', () => {
		save([refuel({ mileage: '1000' })]);
		expect(save([refuel(), refuel({ mileage: '1100' }), refuel({ mileage: '1200' })])).toBe(3);
		const original = saved();
		expect(() => save([refuel({ mileage: '1200' }), refuel()])).toThrow('Entry 2: mileage cannot be lower');
		expect(saved()).toEqual(original);
	});

	test('rolls back the entire batch when the database rejects a later insert', () => {
		save([refuel({ occurredAt: '2026-01-01T10:00', mileage: '1000' })]);
		const original = saved();
		database.$client.exec(`CREATE TRIGGER reject_test_refuel BEFORE INSERT ON refuel
			WHEN NEW.volume = '99' BEGIN SELECT RAISE(ABORT, 'Simulated storage failure'); END;`);
		expect(() => save([
			refuel(),
			refuel({ occurredAt: '2026-01-03T10:00', mileage: '1200', volume: '99' })
		])).toThrow('Entry 2: the database could not save this refuel.');
		expect(saved()).toEqual(original);
	});

	test('uses only the selected car for mileage bounds and fails if the car is missing', () => {
		const otherCar = database.insert(schema.cars).values({ model: 'Other car', year: 2021 }).returning().get();
		importRefuels(database, otherCar.id, JSON.stringify([refuel({ mileage: '999999' })]));
		expect(save([refuel()])).toBe(1);
		expect(saved().map(row => row.carId)).toEqual([otherCar.id, carId]);
		const original = saved();
		expect(() => importRefuels(database, otherCar.id + 1, JSON.stringify([refuel()]))).toThrow('Car not found');
		expect(saved()).toEqual(original);
	});
});
