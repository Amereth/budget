import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { drizzle } from 'drizzle-orm/bun-sqlite';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';

import type { db } from './db';
import * as schema from './db/schema';
import { loadInstalledParts, loadUsedParts, loadUsedTags, replaceEventParts, validateParts, type PartValues } from './maintenance-parts';
import { richTextToPlainText } from './rich-text';

let database: typeof db;

beforeEach(() => {
	database = drizzle({ connection: { source: ':memory:' }, schema });
	database.$client.exec('PRAGMA foreign_keys = ON');
	migrate(database, { migrationsFolder: 'drizzle' });
});

afterEach(() => database.$client.close());

function addCar(model: string) {
	return database.insert(schema.cars).values({ model, year: 2020 }).returning().get().id;
}

function addEvent(carId: number, occurredOn: string, parts: Partial<PartValues>[], extra: { mileage?: string } = {}) {
	const { parts: valid } = validateParts(parts.map((part) => ({ name: '', tag: '', price: '', description: '', ...part })));
	if (!valid) throw new Error('Invalid test parts');
	return database.transaction((tx) => {
		const { id } = tx
			.insert(schema.maintenanceEvents)
			.values({ carId, occurredOn, currency: 'RON', description: 'Service', mileage: extra.mileage ?? null })
			.returning({ id: schema.maintenanceEvents.id })
			.get();
		replaceEventParts(tx, id, valid);
		return id;
	});
}

describe('installed parts', () => {
	test('lists the latest change of each part per car with how often it was changed', () => {
		const corolla = addCar('Corolla');
		const civic = addCar('Civic');
		addEvent(corolla, '2025-01-10', [{ name: 'Oil', tag: 'Old tag', price: '100', description: '<p>Old oil</p>' }, { name: 'Oil filter' }]);
		const latestOil = addEvent(
			corolla,
			'2026-02-01',
			[{ name: 'oil', tag: 'Engine', price: '120', description: '<p>Castrol <strong>5W-30</strong></p><img src="/auto/maintenance/images/0f8fad5b-d9cb-469f-a165-70867728950e.jpg">' }],
			{ mileage: '150000' }
		);
		addEvent(civic, '2025-06-01', [{ name: 'Oil' }]);

		expect(loadInstalledParts(database)).toEqual([
			{
				partId: expect.any(Number),
				name: 'Oil',
				tagId: expect.any(Number),
				tag: 'Engine',
				carId: corolla,
				maintenanceEventId: latestOil,
				occurredOn: '2026-02-01',
				mileage: '150000',
				currency: 'RON',
				price: '120',
				summary: 'Castrol 5W-30',
				hasPhotos: true,
				timesChanged: 2
			},
			expect.objectContaining({ name: 'Oil', carId: civic, occurredOn: '2025-06-01', timesChanged: 1, summary: '' }),
			expect.objectContaining({ name: 'Oil filter', carId: corolla, occurredOn: '2025-01-10', hasPhotos: false, tag: null })
		]);
	});

	test('tags are reused case-insensitively and each part suggests the tag of its latest change', () => {
		const car = addCar('Corolla');
		addEvent(car, '2026-03-01', [{ name: 'Oil', tag: 'Engine' }, { name: 'Brake pads', tag: 'Front' }]);
		addEvent(car, '2025-01-01', [{ name: 'Oil', tag: 'Old' }, { name: 'Air filter', tag: 'ENGINE' }]);
		addEvent(car, '2026-01-01', [{ name: 'Wipers' }]);

		expect(database.select().from(schema.carPartTags).all()).toMatchObject([
			{ name: 'Engine', normalizedName: 'engine' },
			{ name: 'Front', normalizedName: 'front' },
			{ name: 'Old', normalizedName: 'old' }
		]);
		expect(loadUsedParts(database)).toEqual([
			{ id: expect.any(Number), name: 'Air filter', tag: 'Engine' },
			{ id: expect.any(Number), name: 'Brake pads', tag: 'Front' },
			{ id: expect.any(Number), name: 'Oil', tag: 'Engine' },
			{ id: expect.any(Number), name: 'Wipers', tag: null }
		]);
		expect(loadUsedTags(database).map((tag) => tag.name)).toEqual(['Engine', 'Front', 'Old']);
	});

	test('validates tags and ignores rows that are entirely empty', () => {
		const part = (values: Partial<PartValues>) => ({ name: '', tag: '', price: '', description: '', ...values });
		expect(validateParts([part({ tag: 'Engine' })])).toEqual({ error: 'Each part needs a name.', parts: null });
		expect(validateParts([part({ name: 'Oil', tag: 'x'.repeat(81) })])).toEqual({
			error: 'Tag of Oil must be 80 characters or fewer.',
			parts: null
		});
		expect(validateParts([part({}), part({ name: 'Oil', tag: 'Engine' })]).parts).toEqual([
			{ name: 'Oil', normalizedName: 'oil', tag: { name: 'Engine', normalizedName: 'engine' }, price: null, description: null }
		]);
	});

	test('the later event wins when two changes share a date', () => {
		const car = addCar('Corolla');
		addEvent(car, '2026-02-01', [{ name: 'Oil', price: '1' }]);
		addEvent(car, '2026-02-01', [{ name: 'Oil', price: '2' }]);
		expect(loadInstalledParts(database)).toMatchObject([{ price: '2', timesChanged: 2 }]);
	});

	test('is empty without parts and drops parts of deleted cars', () => {
		expect(loadInstalledParts(database)).toEqual([]);
		const car = addCar('Corolla');
		addEvent(car, '2026-02-01', [{ name: 'Oil' }]);
		database.delete(schema.cars).run();
		expect(loadInstalledParts(database)).toEqual([]);
	});
});

describe('rich text summary', () => {
	test('separates blocks and decodes text', () => {
		expect(richTextToPlainText('<p>Fuchs &amp; Co &lt;5W-30&gt;</p><ul><li>one</li><li>two</li></ul><p>a<br />b</p>')).toBe(
			'Fuchs & Co <5W-30> one two a b'
		);
	});
});
