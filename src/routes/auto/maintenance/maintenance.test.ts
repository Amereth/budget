import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { asc, eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/bun-sqlite/migrator';

import { carParts, cars, maintenanceEventParts, maintenanceEvents } from '$lib/server/db/schema';

import type { PageServerData, RequestEvent } from './$types';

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
	db.delete(maintenanceEventParts).run();
	db.delete(maintenanceEvents).run();
	db.delete(carParts).run();
	db.delete(cars).run();
});

afterAll(() => {
	if (ownsDatabase) db.$client.close();
	if (directory) rmSync(directory, { recursive: true, force: true });
});

function addCar(model = 'Toyota Corolla', isDefault = false) {
	return db.insert(cars).values({ model, year: 2020, isDefault }).returning().get();
}

async function pageData(search = '') {
	return (await route.load({
		url: new URL(`http://localhost/auto/maintenance${search}`)
	} as Parameters<NonNullable<typeof route.load>>[0])) as PageServerData;
}

type FormValues = Record<string, string | string[]>;

function formData(values: FormValues) {
	const body = new FormData();
	for (const [key, value] of Object.entries(values)) {
		for (const item of Array.isArray(value) ? value : [value]) body.append(key, item);
	}
	return body;
}

/** Form fields for part rows, in the shape the parts editor submits them. */
function partFields(...parts: { name?: string; tag?: string; price?: string; description?: string }[]) {
	return {
		partName: parts.map((part) => part.name ?? ''),
		partTag: parts.map((part) => part.tag ?? ''),
		partPrice: parts.map((part) => part.price ?? ''),
		partDescription: parts.map((part) => part.description ?? '')
	};
}

async function submit(values: FormValues = {}, authenticated = true) {
	const body = formData({
		carId: String(db.select().from(cars).get()?.id ?? ''),
		occurredOn: '2026-09-30',
		totalSpent: '125.50',
		currency: 'RON',
		description: '<p>Oil and filter change</p>',
		...values
	});

	return route.actions.createMaintenance({
		request: new Request('http://localhost/auto/maintenance?/createMaintenance', {
			method: 'POST',
			body
		}),
		locals: { user: authenticated ? { id: 'test-user' } : null }
	} as RequestEvent);
}

async function submitUpdate(eventId: number, values: FormValues = {}, authenticated = true) {
	const body = formData({
		eventId: String(eventId),
		carId: String(db.select().from(cars).get()?.id ?? ''),
		occurredOn: '2026-10-01',
		totalSpent: '200',
		currency: 'EUR',
		description: '<p>Brake pads</p>',
		mileage: '120000',
		...values
	});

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
			{ carId: secondCar.id, occurredOn: '2026-09-30', totalSpent: '125.50', currency: 'EUR', description: '<p>Oil and filter change</p>' }
		]);
	});

	test('preserves exact amounts and rich text descriptions, and shows newest events first', async () => {
		const car = addCar();
		const description = '<p>Changed <strong>oil</strong></p><ul><li><p>Replaced filter</p></li></ul>';
		await submit({ occurredOn: '2026-09-29' });
		await submit({ totalSpent: '9007199254740993.12', description });
		await submit({ totalSpent: '0', description: '<p>Warranty service</p>' });
		const loaded = await pageData();
		expect(loaded?.maintenance).toMatchObject([
			{ event: { totalSpent: '0', description: '<p>Warranty service</p>' }, car },
			{ event: { totalSpent: '9007199254740993.12', description }, car },
			{ event: { occurredOn: '2026-09-29' }, car }
		]);
	});

	test.each(['-1', 'NaN', 'Infinity', '1e3', '12abc'])('rejects invalid total spent: %s', async (totalSpent) => {
		addCar();
		expect(await submit({ totalSpent })).toMatchObject({
			status: 400,
			data: { values: { totalSpent, description: '<p>Oil and filter change</p>' } }
		});
		expect(db.select().from(maintenanceEvents).all()).toEqual([]);
	});

	test.each(['', '2026-02-29', '2026-04-31', '2026-13-01', '0000-01-01', '2026-09-30T10:00'])('rejects invalid date: %s', async (occurredOn) => {
		addCar();
		expect(await submit({ occurredOn })).toMatchObject({ status: 400 });
		expect(db.select().from(maintenanceEvents).all()).toEqual([]);
	});

	test('accepts leap days and sanitizes the description', async () => {
		addCar();
		expect(
			await submit({
				occurredOn: '2024-02-29',
				description: '  <p onclick="alert(1)">New <b>tires</b><script>alert(1)</script></p><p></p>  '
			})
		).toMatchObject({ success: 'Maintenance event saved.' });
		expect(db.select().from(maintenanceEvents).get()?.description).toBe('<p>New <strong>tires</strong></p>');
	});

	test('accepts a description that is only a photo', async () => {
		addCar();
		const description = '<img src="/auto/maintenance/images/0f8fad5b-d9cb-469f-a165-70867728950e.jpg" />';
		expect(await submit({ description })).toMatchObject({ success: 'Maintenance event saved.' });
		expect(db.select().from(maintenanceEvents).get()?.description).toBe(description);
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
			{ description: '  ' },
			{ description: '<p></p><p><br></p>' },
			{ description: '<script>alert(1)</script>' },
			{ description: '<img src="https://tracker.example/x.png">' }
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
		await submit({ description: '<p>Untouched</p>' });
		const [event, other] = db.select().from(maintenanceEvents).all();

		expect(
			await submitUpdate(event.id, { carId: String(secondCar.id), description: '  <p>Brake pads</p><p>Discs</p>  ' })
		).toMatchObject({ action: 'updateMaintenance', eventId: event.id, success: 'Maintenance event updated.' });
		expect(db.select().from(maintenanceEvents).all()).toEqual([
			{
				...event,
				carId: secondCar.id,
				occurredOn: '2026-10-01',
				totalSpent: '200',
				currency: 'EUR',
				description: '<p>Brake pads</p><p>Discs</p>',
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

describe('rich text description migration', () => {
	test('turns plain text descriptions into escaped paragraphs', () => {
		const car = addCar();
		const insert = (description: string) =>
			db.insert(maintenanceEvents).values({ carId: car.id, occurredOn: '2026-01-01', currency: 'RON', description }).run();
		insert('Changed oil\r\nReplaced <filter> & "seal"');
		insert('Single line');

		db.$client.exec(readFileSync('drizzle/0024_maintenance_rich_description.sql', 'utf8'));
		expect(db.select({ description: maintenanceEvents.description }).from(maintenanceEvents).all()).toEqual([
			{ description: '<p>Changed oil</p><p>Replaced &lt;filter&gt; &amp; "seal"</p>' },
			{ description: '<p>Single line</p>' }
		]);
	});
});

describe('maintenance parts', () => {
	const photo = '/auto/maintenance/images/0f8fad5b-d9cb-469f-a165-70867728950e.jpg';

	function eventParts() {
		return db
			.select({
				maintenanceEventId: maintenanceEventParts.maintenanceEventId,
				name: carParts.name,
				price: maintenanceEventParts.price,
				description: maintenanceEventParts.description
			})
			.from(maintenanceEventParts)
			.innerJoin(carParts, eq(maintenanceEventParts.partId, carParts.id))
			.orderBy(asc(maintenanceEventParts.id))
			.all();
	}

	test('saves parts with the event, ignoring empty rows, and loads them in order', async () => {
		addCar();
		expect(
			await submit(
				partFields(
					{ name: '  Oil   filter ', price: ' 45.5 ', description: `<p>Mann W 712</p><img src="${photo}"><p></p><p><br></p>` },
					{},
					{ name: 'Oil', description: '<p></p>' }
				)
			)
		).toMatchObject({ success: 'Maintenance event saved.' });

		const [event] = db.select().from(maintenanceEvents).all();
		expect(eventParts()).toEqual([
			{
				maintenanceEventId: event.id,
				name: 'Oil filter',
				price: '45.5',
				description: `<p>Mann W 712</p><img src="${photo}" />`
			},
			{ maintenanceEventId: event.id, name: 'Oil', price: null, description: null }
		]);
		expect(await pageData()).toMatchObject({
			parts: [{ name: 'Oil' }, { name: 'Oil filter' }],
			activePart: null,
			maintenance: [{ event: { id: event.id }, parts: [{ name: 'Oil filter', price: '45.5' }, { name: 'Oil' }] }]
		});
	});

	test('saves part tags and loads them with the history and as suggestions', async () => {
		addCar();
		await submit(partFields({ name: 'Oil', tag: '  Engine   oil ' }, { name: 'Oil filter', tag: 'engine OIL' }, { name: 'Wipers' }));
		expect(await pageData()).toMatchObject({
			parts: [
				{ name: 'Oil', tag: 'Engine oil' },
				{ name: 'Oil filter', tag: 'Engine oil' },
				{ name: 'Wipers', tag: null }
			],
			partTags: [{ name: 'Engine oil' }],
			maintenance: [{ parts: [{ name: 'Oil', tag: 'Engine oil' }, { name: 'Oil filter', tag: 'Engine oil' }, { name: 'Wipers', tag: null }] }]
		});

		const event = db.select().from(maintenanceEvents).get()!;
		await submitUpdate(event.id, partFields({ name: 'Oil' }));
		expect(await pageData()).toMatchObject({ parts: [{ name: 'Oil', tag: null }], partTags: [] });
	});

	test('reuses a part across events case-insensitively and keeps its first spelling', async () => {
		addCar();
		await submit(partFields({ name: 'Oil' }));
		await submit(partFields({ name: 'OIL', price: '10' }));
		expect(db.select().from(carParts).all()).toMatchObject([{ name: 'Oil', normalizedName: 'oil' }]);
		expect(eventParts().map((part) => part.name)).toEqual(['Oil', 'Oil']);
	});

	test('sanitizes descriptions: scripts, handlers, foreign images, and unsafe links are removed', async () => {
		addCar();
		await submit(
			partFields({
				name: 'Oil',
				description: [
					'<p onclick="alert(1)">Castrol <b>5W-30</b><script>alert(1)</script></p>',
					'<p><a href="https://shop.example/oil" target="_self">shop</a> <a href="javascript:alert(1)">bad</a></p>',
					'<img src="https://tracker.example/x.png"><img src="//tracker.example/x.png">',
					`<img src="${photo}" onerror="alert(1)">`,
					'<iframe src="https://evil.example"></iframe><h1>Title</h1>'
				].join('')
			})
		);
		expect(eventParts()[0].description).toBe(
			'<p>Castrol <strong>5W-30</strong></p>' +
				'<p><a href="https://shop.example/oil" target="_blank" rel="noopener noreferrer nofollow">shop</a> ' +
				'<a target="_blank" rel="noopener noreferrer nofollow">bad</a></p>' +
				`<img src="${photo}" />Title`
		);
	});

	test('rejects unnamed, duplicate, or mispriced parts without saving the event', async () => {
		addCar();
		const invalidParts = [
			[partFields({ price: '10' }), 'Each part needs a name.'],
			[partFields({ description: '<p>Castrol</p>' }), 'Each part needs a name.'],
			[partFields({ name: 'Oil' }, { name: ' oil ' }), 'oil is listed more than once.'],
			[partFields({ name: 'Oil', price: '-1' }), 'Price of Oil must be zero or a positive number.'],
			[partFields({ name: 'x'.repeat(81) }), 'Part names must be 80 characters or fewer.']
		] as const;
		for (const [fields, error] of invalidParts) {
			expect(await submit(fields)).toMatchObject({ status: 400, data: { error } });
		}
		expect(await submit(partFields({ name: 'Oil', price: 'abc', description: '<p>kept</p>' }))).toMatchObject({
			status: 400,
			data: { values: { parts: [{ name: 'Oil', price: 'abc', description: '<p>kept</p>' }] } }
		});
		expect(db.select().from(maintenanceEvents).all()).toEqual([]);
		expect(eventParts()).toEqual([]);
	});

	test('updates replace the parts of an event and failed updates keep them', async () => {
		addCar();
		await submit(partFields({ name: 'Oil', price: '50' }, { name: 'Oil filter' }));
		const event = db.select().from(maintenanceEvents).get()!;

		expect(await submitUpdate(event.id, partFields({ name: 'Oil', price: '-5' }))).toMatchObject({ status: 400 });
		expect(eventParts().map((part) => part.name)).toEqual(['Oil', 'Oil filter']);

		await submitUpdate(event.id, partFields({ name: 'Air filter', price: '20' }, { name: 'Oil', price: '55' }));
		expect(eventParts()).toMatchObject([
			{ name: 'Air filter', price: '20' },
			{ name: 'Oil', price: '55' }
		]);
		// Parts no longer used anywhere stop being suggested.
		expect((await pageData()).parts.map((part) => part.name)).toEqual(['Air filter', 'Oil']);

		await submitUpdate(event.id);
		expect(eventParts()).toEqual([]);
		expect((await pageData()).parts).toEqual([]);
	});

	test('filters the history to events that changed a part', async () => {
		addCar();
		await submit({ occurredOn: '2026-01-10', description: '<p>Oil change</p>', ...partFields({ name: 'Oil' }, { name: 'Oil filter' }) });
		await submit({ occurredOn: '2026-03-10', description: '<p>Brakes</p>', ...partFields({ name: 'Brake pads' }) });
		await submit({ occurredOn: '2026-06-10', description: '<p>Oil top-up</p>', ...partFields({ name: 'Oil' }) });
		const oil = db.select().from(carParts).where(eq(carParts.normalizedName, 'oil')).get()!;

		const filtered = await pageData(`?part=${oil.id}`);
		expect(filtered.activePart).toEqual({ id: oil.id, name: 'Oil', tag: null });
		expect(filtered.maintenance.map(({ event }) => event.description)).toEqual(['<p>Oil top-up</p>', '<p>Oil change</p>']);

		for (const search of ['?part=999999', '?part=abc', '']) {
			const unfiltered = await pageData(search);
			expect(unfiltered.activePart).toBeNull();
			expect(unfiltered.maintenance).toHaveLength(3);
		}
	});
});
