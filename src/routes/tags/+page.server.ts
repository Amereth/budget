import { asc } from 'drizzle-orm';

import { db } from '$lib/server/db';
import { bucketTags } from '$lib/server/db/schema';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = () => {
	return {
		tags: db
			.select({
				id: bucketTags.id,
				name: bucketTags.name,
				createdAt: bucketTags.createdAt
			})
			.from(bucketTags)
			.orderBy(asc(bucketTags.name))
			.all()
	};
};
