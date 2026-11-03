import { asc } from 'drizzle-orm';

import { db } from '$lib/server/db';
import { cars } from '$lib/server/db/schema';
import { loadInstalledParts } from '$lib/server/maintenance-parts';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	const parts = loadInstalledParts(db);
	const carIds = new Set(parts.map((part) => part.carId));

	return {
		parts,
		// Only name the car when parts of more than one car are listed.
		cars: carIds.size > 1 ? db.select().from(cars).orderBy(asc(cars.model), asc(cars.id)).all() : []
	};
};
