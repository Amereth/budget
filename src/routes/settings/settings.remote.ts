import { form, getRequestEvent } from '$app/server';
import { error, invalid } from '@sveltejs/kit';
import { type } from 'arktype';
import { eq } from 'drizzle-orm';

import { nipponColors } from '$lib/nippon-colors';
import { db } from '$lib/server/db';
import { user as users } from '$lib/server/db/schema';
import { updateSettingsSchema } from '$lib/server/validation/budget';

type UpdateSettingsInput = {
	name: string;
	color: string;
};

type SettingsFormResult = {
	success: true;
};

const nipponColorHexes = new Set<string>(nipponColors.map((color) => color.hex));

function requireUser() {
	const { locals } = getRequestEvent();

	if (!locals.user) {
		error(401, 'Unauthorized');
	}

	return locals.user;
}

function validateSettings(data: Partial<UpdateSettingsInput>) {
	const values = {
		name: String(data.name ?? '').trim(),
		color: String(data.color ?? '').trim().toUpperCase()
	};
	const validation = updateSettingsSchema(values);

	if (validation instanceof type.errors) {
		return {
			success: false as const,
			error: validation.summary
		};
	}

	if (!nipponColorHexes.has(validation.color)) {
		return {
			success: false as const,
			error: 'Select one of the available colors.'
		};
	}

	return {
		success: true as const,
		data: validation
	};
}

export const updateSettings = form(updateSettingsSchema, (data, issue): SettingsFormResult => {
	const currentUser = requireUser();
	const validation = validateSettings(data);

	if (!validation.success) {
		invalid(issue.name(validation.error));
	}

	db.update(users)
		.set({
			name: validation.data.name,
			color: validation.data.color,
			updatedAt: new Date()
		})
		.where(eq(users.id, currentUser.id))
		.run();

	return {
		success: true
	};
});
