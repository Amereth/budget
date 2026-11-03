import { asc } from 'drizzle-orm';

import { db } from '$lib/server/db';
import { cars } from '$lib/server/db/schema';
import { loadInstalledParts } from '$lib/server/maintenance-parts';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ url }) => {
	const parts = loadInstalledParts(db);
	const carIds = new Set(parts.map((part) => part.carId));
	// Tags of the installed parts, i.e. of each part's latest change.
	const tags = [
		...new Map(parts.flatMap((part) => (part.tagId && part.tag ? [[part.tagId, { id: part.tagId, name: part.tag }] as const] : []))).values()
	].sort((a, b) => a.name.localeCompare(b.name));
	// Unknown or stale tag ids show every part, like wishlist tag filters.
	const activeTag = tags.find((tag) => String(tag.id) === url.searchParams.get('tag')) ?? null;

	return {
		parts: activeTag ? parts.filter((part) => part.tagId === activeTag.id) : parts,
		totalParts: parts.length,
		tags,
		activeTag,
		// Only name the car when parts of more than one car are listed.
		cars: carIds.size > 1 ? db.select().from(cars).orderBy(asc(cars.model), asc(cars.id)).all() : []
	};
};
