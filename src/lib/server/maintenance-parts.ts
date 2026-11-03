import { asc, desc, eq } from 'drizzle-orm';

import { toAmount } from '$lib/amount';

import type { db } from './db';
import { carParts, maintenanceEventParts, maintenanceEvents } from './db/schema';
import { MAX_RICH_TEXT_LENGTH, richTextToPlainText, sanitizeRichText } from './rich-text';

type Database = typeof db;
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export type PartValues = { name: string; price: string; description: string };
export type ValidPart = {
	name: string;
	normalizedName: string;
	price: string | null;
	description: string | null;
};

const MAX_PART_NAME_LENGTH = 80;

export function isMoneyAmount(value: string) {
	return /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value) && toAmount(value).isFinite();
}

/** Reads the parallel partName/partPrice/partDescription fields, one entry per part row. */
export function readPartValues(data: FormData): PartValues[] {
	const list = (key: string) => data.getAll(key).map((value) => (typeof value === 'string' ? value : ''));
	const names = list('partName');
	const prices = list('partPrice');
	const descriptions = list('partDescription');

	return Array.from({ length: Math.max(names.length, prices.length, descriptions.length) }, (_, index) => ({
		name: (names[index] ?? '').trim().replace(/\s+/g, ' '),
		price: (prices[index] ?? '').trim(),
		description: (descriptions[index] ?? '').trim()
	}));
}

export function validateParts(values: PartValues[]) {
	const invalid = (error: string) => ({ error, parts: null });
	const parts: ValidPart[] = [];
	const seen = new Set<string>();

	for (const value of values) {
		const description = sanitizeRichText(value.description);
		// Rows left completely empty, e.g. added by mistake, are ignored.
		if (!value.name && !value.price && !description) continue;

		if (!value.name) return invalid('Each part needs a name.');
		if (value.name.length > MAX_PART_NAME_LENGTH) {
			return invalid(`Part names must be ${MAX_PART_NAME_LENGTH} characters or fewer.`);
		}
		const normalizedName = value.name.toLowerCase();
		if (seen.has(normalizedName)) return invalid(`${value.name} is listed more than once.`);
		seen.add(normalizedName);
		if (value.price && !isMoneyAmount(value.price)) {
			return invalid(`Price of ${value.name} must be zero or a positive number.`);
		}
		if (description.length > MAX_RICH_TEXT_LENGTH) {
			return invalid(`Description of ${value.name} is too long.`);
		}

		parts.push({ name: value.name, normalizedName, price: value.price || null, description: description || null });
	}

	return { error: null, parts };
}

export function replaceEventParts(tx: Transaction, maintenanceEventId: number, parts: ValidPart[]) {
	tx.delete(maintenanceEventParts).where(eq(maintenanceEventParts.maintenanceEventId, maintenanceEventId)).run();

	for (const part of parts) {
		// The first spelling of a part name is kept, like wishlist tags.
		tx.insert(carParts).values({ name: part.name, normalizedName: part.normalizedName }).onConflictDoNothing().run();
		const { id: partId } = tx
			.select({ id: carParts.id })
			.from(carParts)
			.where(eq(carParts.normalizedName, part.normalizedName))
			.get()!;
		tx.insert(maintenanceEventParts)
			.values({ maintenanceEventId, partId, price: part.price, description: part.description })
			.run();
	}
}

/** Parts used by at least one event, so names removed from history stop being suggested. */
export function loadUsedParts(database: Database) {
	return database
		.selectDistinct({ id: carParts.id, name: carParts.name })
		.from(carParts)
		.innerJoin(maintenanceEventParts, eq(maintenanceEventParts.partId, carParts.id))
		.all()
		.sort((a, b) => a.name.localeCompare(b.name));
}

export function loadPartsByEvent(database: Database) {
	const rows = database
		.select({
			maintenanceEventId: maintenanceEventParts.maintenanceEventId,
			partId: carParts.id,
			name: carParts.name,
			price: maintenanceEventParts.price,
			description: maintenanceEventParts.description
		})
		.from(maintenanceEventParts)
		.innerJoin(carParts, eq(maintenanceEventParts.partId, carParts.id))
		.orderBy(asc(maintenanceEventParts.id))
		.all();

	const partsByEvent = new Map<number, Omit<(typeof rows)[number], 'maintenanceEventId'>[]>();
	for (const { maintenanceEventId, ...part } of rows) {
		const parts = partsByEvent.get(maintenanceEventId) ?? [];
		parts.push(part);
		partsByEvent.set(maintenanceEventId, parts);
	}
	return partsByEvent;
}

/** The latest replacement of every part on every car, i.e. what is installed now. */
export function loadInstalledParts(database: Database) {
	const rows = database
		.select({
			partId: carParts.id,
			name: carParts.name,
			carId: maintenanceEvents.carId,
			maintenanceEventId: maintenanceEvents.id,
			occurredOn: maintenanceEvents.occurredOn,
			mileage: maintenanceEvents.mileage,
			currency: maintenanceEvents.currency,
			price: maintenanceEventParts.price,
			description: maintenanceEventParts.description
		})
		.from(maintenanceEventParts)
		.innerJoin(carParts, eq(maintenanceEventParts.partId, carParts.id))
		.innerJoin(maintenanceEvents, eq(maintenanceEventParts.maintenanceEventId, maintenanceEvents.id))
		.orderBy(desc(maintenanceEvents.occurredOn), desc(maintenanceEvents.id))
		.all();

	const installed = new Map<string, Omit<(typeof rows)[number], 'description'> & {
		summary: string;
		hasPhotos: boolean;
		timesChanged: number;
	}>();
	for (const { description, ...row } of rows) {
		const key = `${row.carId}:${row.partId}`;
		const latest = installed.get(key);
		if (latest) {
			latest.timesChanged += 1;
			continue;
		}
		installed.set(key, {
			...row,
			summary: description ? richTextToPlainText(description) : '',
			hasPhotos: description?.includes('<img') ?? false,
			timesChanged: 1
		});
	}

	return [...installed.values()].sort((a, b) => a.name.localeCompare(b.name) || a.carId - b.carId);
}
