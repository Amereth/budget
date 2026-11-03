import { asc, desc, eq } from 'drizzle-orm';

import { toAmount } from '$lib/amount';

import type { db } from './db';
import { carParts, carPartTags, maintenanceEventParts, maintenanceEvents } from './db/schema';
import { MAX_RICH_TEXT_LENGTH, richTextToPlainText, sanitizeRichText } from './rich-text';

type Database = typeof db;
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export type PartValues = { name: string; tag: string; price: string; description: string };
type CatalogName = { name: string; normalizedName: string };
export type ValidPart = CatalogName & {
	tag: CatalogName | null;
	price: string | null;
	description: string | null;
};

const MAX_PART_NAME_LENGTH = 80;
const MAX_TAG_LENGTH = 80;

function normalizeName(value: string) {
	return value.trim().replace(/\s+/g, ' ');
}

export function isMoneyAmount(value: string) {
	return /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value) && toAmount(value).isFinite();
}

/** Reads the parallel partName/partTag/partPrice/partDescription fields, one entry per part row. */
export function readPartValues(data: FormData): PartValues[] {
	const list = (key: string) => data.getAll(key).map((value) => (typeof value === 'string' ? value : ''));
	const names = list('partName');
	const tags = list('partTag');
	const prices = list('partPrice');
	const descriptions = list('partDescription');
	const count = Math.max(names.length, tags.length, prices.length, descriptions.length);

	return Array.from({ length: count }, (_, index) => ({
		name: normalizeName(names[index] ?? ''),
		tag: normalizeName(tags[index] ?? ''),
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
		if (!value.name && !value.tag && !value.price && !description) continue;

		if (!value.name) return invalid('Each part needs a name.');
		if (value.name.length > MAX_PART_NAME_LENGTH) {
			return invalid(`Part names must be ${MAX_PART_NAME_LENGTH} characters or fewer.`);
		}
		const normalizedName = value.name.toLowerCase();
		if (seen.has(normalizedName)) return invalid(`${value.name} is listed more than once.`);
		seen.add(normalizedName);
		if (value.tag.length > MAX_TAG_LENGTH) {
			return invalid(`Tag of ${value.name} must be ${MAX_TAG_LENGTH} characters or fewer.`);
		}
		if (value.price && !isMoneyAmount(value.price)) {
			return invalid(`Price of ${value.name} must be zero or a positive number.`);
		}
		if (description.length > MAX_RICH_TEXT_LENGTH) {
			return invalid(`Description of ${value.name} is too long.`);
		}

		parts.push({
			name: value.name,
			normalizedName,
			tag: value.tag ? { name: value.tag, normalizedName: value.tag.toLowerCase() } : null,
			price: value.price || null,
			description: description || null
		});
	}

	return { error: null, parts };
}

/** Finds a part or tag case-insensitively, creating it on first use. The first spelling is kept, like wishlist tags. */
function catalogId(tx: Transaction, table: typeof carParts | typeof carPartTags, entry: CatalogName) {
	tx.insert(table).values(entry).onConflictDoNothing().run();
	return tx.select({ id: table.id }).from(table).where(eq(table.normalizedName, entry.normalizedName)).get()!.id;
}

export function replaceEventParts(tx: Transaction, maintenanceEventId: number, parts: ValidPart[]) {
	tx.delete(maintenanceEventParts).where(eq(maintenanceEventParts.maintenanceEventId, maintenanceEventId)).run();

	for (const part of parts) {
		tx.insert(maintenanceEventParts)
			.values({
				maintenanceEventId,
				partId: catalogId(tx, carParts, part),
				tagId: part.tag ? catalogId(tx, carPartTags, part.tag) : null,
				price: part.price,
				description: part.description
			})
			.run();
	}
}

/**
 * Parts used by at least one event, so names removed from history stop being suggested.
 * Each comes with the tag of its latest change, to prefill the next one.
 */
export function loadUsedParts(database: Database) {
	const rows = database
		.select({ id: carParts.id, name: carParts.name, tag: carPartTags.name })
		.from(maintenanceEventParts)
		.innerJoin(carParts, eq(maintenanceEventParts.partId, carParts.id))
		.innerJoin(maintenanceEvents, eq(maintenanceEventParts.maintenanceEventId, maintenanceEvents.id))
		.leftJoin(carPartTags, eq(maintenanceEventParts.tagId, carPartTags.id))
		.orderBy(desc(maintenanceEvents.occurredOn), desc(maintenanceEvents.id))
		.all();

	const latest = new Map<number, (typeof rows)[number]>();
	for (const row of rows) if (!latest.has(row.id)) latest.set(row.id, row);
	return [...latest.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Tags used by at least one part change. */
export function loadUsedTags(database: Database) {
	return database
		.selectDistinct({ id: carPartTags.id, name: carPartTags.name })
		.from(carPartTags)
		.innerJoin(maintenanceEventParts, eq(maintenanceEventParts.tagId, carPartTags.id))
		.all()
		.sort((a, b) => a.name.localeCompare(b.name));
}

export function loadPartsByEvent(database: Database) {
	const rows = database
		.select({
			maintenanceEventId: maintenanceEventParts.maintenanceEventId,
			partId: carParts.id,
			name: carParts.name,
			tag: carPartTags.name,
			price: maintenanceEventParts.price,
			description: maintenanceEventParts.description
		})
		.from(maintenanceEventParts)
		.innerJoin(carParts, eq(maintenanceEventParts.partId, carParts.id))
		.leftJoin(carPartTags, eq(maintenanceEventParts.tagId, carPartTags.id))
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
			tagId: carPartTags.id,
			tag: carPartTags.name,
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
		.leftJoin(carPartTags, eq(maintenanceEventParts.tagId, carPartTags.id))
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
