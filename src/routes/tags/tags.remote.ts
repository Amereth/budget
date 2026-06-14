import { form, getRequestEvent } from '$app/server';
import { error, invalid } from '@sveltejs/kit';
import { type } from 'arktype';
import { eq } from 'drizzle-orm';

import { db } from '$lib/server/db';
import { bucketTags } from '$lib/server/db/schema';
import {
	createBucketTagSchema,
	deleteBucketTagSchema,
	updateBucketTagSchema
} from '$lib/server/validation/budget';

type CreateTagInput = {
	name: string;
};

type UpdateTagInput = {
	id: number;
	name: string;
};

type DeleteTagInput = {
	id: number;
};

type TagFormResult = {
	success: true;
	tagId?: number;
};

function requireUser() {
	const { locals } = getRequestEvent();

	if (!locals.user) {
		error(401, 'Unauthorized');
	}
}

function validateCreateTag(data: Partial<CreateTagInput>) {
	const values = {
		name: String(data.name ?? '').trim()
	};
	const validation = createBucketTagSchema(values);

	if (validation instanceof type.errors) {
		return {
			success: false as const,
			error: validation.summary
		};
	}

	return {
		success: true as const,
		data: validation
	};
}

function validateUpdateTag(data: Partial<UpdateTagInput>) {
	const values = {
		id: Number(data.id),
		name: String(data.name ?? '').trim()
	};
	const validation = updateBucketTagSchema(values);

	if (validation instanceof type.errors) {
		return {
			success: false as const,
			error: validation.summary
		};
	}

	return {
		success: true as const,
		data: validation
	};
}

function validateDeleteTag(data: Partial<DeleteTagInput>) {
	const values = {
		id: Number(data.id)
	};
	const validation = deleteBucketTagSchema(values);

	if (validation instanceof type.errors) {
		return {
			success: false as const,
			error: validation.summary
		};
	}

	return {
		success: true as const,
		data: validation
	};
}

export const createTag = form<CreateTagInput, TagFormResult>('unchecked', (data, issue) => {
	requireUser();

	const validation = validateCreateTag(data);

	if (!validation.success) {
		invalid(issue.name(validation.error));
	}

	const existing = db
		.select({ id: bucketTags.id })
		.from(bucketTags)
		.where(eq(bucketTags.name, validation.data.name))
		.get();

	if (existing) {
		invalid(issue.name('A tag with this name already exists.'));
	}

	const result = db
		.insert(bucketTags)
		.values({
			name: validation.data.name
		})
		.returning({ id: bucketTags.id })
		.get();

	return {
		success: true,
		tagId: result.id
	};
});

export const updateTag = form<UpdateTagInput, TagFormResult>('unchecked', (data, issue) => {
	requireUser();

	const validation = validateUpdateTag(data);

	if (!validation.success) {
		invalid(validation.error);
	}

	const tag = db
		.select({ id: bucketTags.id })
		.from(bucketTags)
		.where(eq(bucketTags.id, validation.data.id))
		.get();

	if (!tag) {
		invalid('Tag was not found.');
	}

	const existing = db
		.select({ id: bucketTags.id })
		.from(bucketTags)
		.where(eq(bucketTags.name, validation.data.name))
		.get();

	if (existing && existing.id !== validation.data.id) {
		invalid(issue.name('A tag with this name already exists.'));
	}

	db.update(bucketTags)
		.set({
			name: validation.data.name
		})
		.where(eq(bucketTags.id, validation.data.id))
		.run();

	return {
		success: true,
		tagId: validation.data.id
	};
});

export const deleteTag = form<DeleteTagInput, TagFormResult>('unchecked', (data) => {
	requireUser();

	const validation = validateDeleteTag(data);

	if (!validation.success) {
		invalid(validation.error);
	}

	const tag = db
		.select({ id: bucketTags.id })
		.from(bucketTags)
		.where(eq(bucketTags.id, validation.data.id))
		.get();

	if (!tag) {
		invalid('Tag was not found.');
	}

	db.delete(bucketTags).where(eq(bucketTags.id, validation.data.id)).run();

	return {
		success: true,
		tagId: validation.data.id
	};
});
