import { error } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';

import { db } from '$lib/server/db';
import { user as users } from '$lib/server/db/schema';

import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	if (!locals.user) {
		error(401, 'Unauthorized');
	}

	const currentUser = db
		.select({
			id: users.id,
			name: users.name,
			color: users.color
		})
		.from(users)
		.where(eq(users.id, locals.user.id))
		.get();

	if (!currentUser) {
		error(404, 'User was not found.');
	}

	return {
		user: currentUser
	};
};
