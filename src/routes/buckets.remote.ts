import { form, getRequestEvent } from '$app/server';
import { error, invalid } from '@sveltejs/kit';
import { type } from 'arktype';
import { and, eq, inArray, isNull, or } from 'drizzle-orm';

import { db } from '$lib/server/db';
import {
	assets,
	bucketGroups,
	bucketTagAssignments,
	bucketTags,
	bucketTransfers,
	buckets,
	tx,
	txLabels
} from '$lib/server/db/schema';
import {
	bucketKindSchema,
	createBucketGroupSchema,
	createBucketOpeningBalanceSchema,
	createBucketSchema,
	deleteBucketSchema,
	setBucketGroupSchema,
	updateBucketSchema
} from '$lib/server/validation/budget';
type BucketKind = typeof bucketKindSchema.infer;
type MaybeArray<T> = T | T[];

type BucketBalanceFormValues = {
	initialBalance: string;
	assetCode: string;
};

type BucketFormValues = {
	name: string;
	kind: BucketKind;
	groupId: number | null;
	tagIds: number[];
	newTagNames: string[];
	balances: BucketBalanceFormValues[];
};

type ValidBucketOpeningBalance = {
	amount: string;
	assetCode: string;
};

type CreateBucketFormInput = {
	name: string;
	kind: string;
	groupId: string | number;
	tagId: MaybeArray<string | number>;
	newTagNames: string;
	initialBalance: MaybeArray<string | number>;
	assetCode: MaybeArray<string>;
};

type UpdateBucketFormInput = {
	id: string | number;
	name: string;
	tagId: MaybeArray<string | number>;
};

type DeleteBucketFormInput = {
	id: string | number;
};

type CreateBucketGroupFormInput = {
	name: string;
	parentGroupId: string | number;
};

type SetBucketGroupFormInput = {
	bucketId: string | number;
	groupId: string | number;
};

type BucketFormResult = {
	success: true;
	bucketId?: number;
	bucketGroupId?: number;
	groupId?: number | null;
};

const scalarFormValueSchema = 'string | number';
const scalarFormListSchema = '(string | number) | (string | number)[]';

const createBucketFormSchema = type({
	name: 'string >= 1',
	kind: bucketKindSchema,
	groupId: scalarFormValueSchema,
	'tagId?': scalarFormListSchema,
	'newTagNames?': 'string',
	initialBalance: scalarFormListSchema,
	assetCode: 'string | string[]'
});

const updateBucketFormSchema = type({
	id: scalarFormValueSchema,
	name: 'string >= 1',
	'tagId?': scalarFormListSchema
});

const deleteBucketFormSchema = type({
	id: scalarFormValueSchema
});

const createBucketGroupFormSchema = type({
	name: 'string >= 1',
	'parentGroupId?': scalarFormValueSchema
});

const setBucketGroupFormSchema = type({
	bucketId: scalarFormValueSchema,
	groupId: scalarFormValueSchema
});

function requireUser() {
	const { locals } = getRequestEvent();

	if (!locals.user) {
		error(401, 'Unauthorized');
	}
}

function isBucketKind(value: string): value is BucketKind {
	return !(bucketKindSchema(value) instanceof type.errors);
}

function uniqueValues<T>(values: T[]) {
	return [...new Set(values)];
}

function getAll<T>(value: MaybeArray<T> | undefined) {
	return Array.isArray(value) ? value : value === undefined ? [] : [value];
}

function getFirst<T>(value: MaybeArray<T> | undefined) {
	return getAll(value)[0];
}

function parseNullableEntityId(value: MaybeArray<string | number> | undefined) {
	const rawValue = String(getFirst(value) ?? '').trim();

	return rawValue === '' || rawValue === 'null' ? null : Number(rawValue);
}

function parseNewTagNames(value: string | undefined) {
	return uniqueValues(
		String(value ?? '')
			.split(',')
			.map((name) => name.trim())
			.filter(Boolean)
	);
}

function validateBucketForm(data: Partial<CreateBucketFormInput>) {
	const initialBalanceValues = getAll(data.initialBalance);
	const assetCodeValues = getAll(data.assetCode);
	const balanceRowCount = Math.max(1, initialBalanceValues.length, assetCodeValues.length);
	const kind = String(data.kind ?? '');
	const values: BucketFormValues = {
		name: String(data.name ?? '').trim(),
		kind: isBucketKind(kind) ? kind : 'other',
		groupId: parseNullableEntityId(data.groupId),
		tagIds: uniqueValues(getAll(data.tagId).map((tagId) => Number(tagId))),
		newTagNames: parseNewTagNames(data.newTagNames),
		balances: Array.from({ length: balanceRowCount }, (_, index) => ({
			initialBalance: String(initialBalanceValues[index] || '0').trim(),
			assetCode: String(assetCodeValues[index] || 'USD').trim()
		}))
	};
	const bucketValidation = createBucketSchema({
		name: values.name,
		kind: values.kind,
		groupId: values.groupId,
		tagIds: values.tagIds,
		newTagNames: values.newTagNames
	});

	if (bucketValidation instanceof type.errors) {
		return {
			success: false as const,
			error: bucketValidation.summary
		};
	}

	const balances: ValidBucketOpeningBalance[] = [];

	for (const [index, balance] of values.balances.entries()) {
		const validation = createBucketOpeningBalanceSchema({
			amount: balance.initialBalance || '0',
			assetCode: balance.assetCode || 'USD'
		});

		if (validation instanceof type.errors) {
			return {
				success: false as const,
				error: `Balance ${index + 1}: ${validation.summary}`
			};
		}

		balances.push(validation);
	}

	return {
		success: true as const,
		data: {
			...bucketValidation,
			balances
		}
	};
}

function validateUpdateBucketForm(data: Partial<UpdateBucketFormInput>) {
	const values = {
		id: Number(data.id),
		name: String(data.name ?? '').trim(),
		tagIds: uniqueValues(getAll(data.tagId).map((tagId) => Number(tagId)))
	};
	const validation = updateBucketSchema(values);

	if (validation instanceof type.errors) {
		return {
			success: false as const,
			error: validation.summary,
			values
		};
	}

	return {
		success: true as const,
		data: validation
	};
}

function validateDeleteBucketForm(data: Partial<DeleteBucketFormInput>) {
	const values = {
		id: Number(data.id)
	};
	const validation = deleteBucketSchema(values);

	if (validation instanceof type.errors) {
		return {
			success: false as const,
			error: validation.summary,
			values
		};
	}

	return {
		success: true as const,
		data: validation
	};
}

function validateCreateBucketGroupForm(data: Partial<CreateBucketGroupFormInput>) {
	const parentGroupId = parseNullableEntityId(data.parentGroupId);
	const values = {
		name: String(data.name ?? '').trim(),
		...(parentGroupId === null ? {} : { parentGroupId })
	};
	const validation = createBucketGroupSchema(values);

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

function validateSetBucketGroupForm(data: Partial<SetBucketGroupFormInput>) {
	const values = {
		bucketId: Number(data.bucketId),
		groupId: parseNullableEntityId(data.groupId)
	};
	const validation = setBucketGroupSchema(values);

	if (validation instanceof type.errors) {
		return {
			success: false as const,
			error: validation.summary,
			values
		};
	}

	return {
		success: true as const,
		data: validation
	};
}

function getOrCreateAsset(code: string) {
	const existing = db
		.select({ id: assets.id })
		.from(assets)
		.where(and(eq(assets.code, code), isNull(assets.network)))
		.get();

	if (existing) {
		return existing.id;
	}

	db.insert(assets).values({ code, kind: 'fiat', network: null, decimals: 2 }).run();

	return db
		.select({ id: assets.id })
		.from(assets)
		.where(and(eq(assets.code, code), isNull(assets.network)))
		.get()?.id;
}

function getOrCreateBucketTag(name: string) {
	const existing = db
		.select({ id: bucketTags.id })
		.from(bucketTags)
		.where(eq(bucketTags.name, name))
		.get();

	if (existing) {
		return existing.id;
	}

	db.insert(bucketTags).values({ name }).run();

	return db
		.select({ id: bucketTags.id })
		.from(bucketTags)
		.where(eq(bucketTags.name, name))
		.get()?.id;
}

function findBucketGroupBySiblingKey(name: string, parentGroupId: number | null) {
	return db
		.select({ id: bucketGroups.id })
		.from(bucketGroups)
		.where(
			and(
				eq(bucketGroups.name, name),
				parentGroupId === null ? isNull(bucketGroups.parentGroupId) : eq(bucketGroups.parentGroupId, parentGroupId)
			)
		)
		.get();
}

export const createBucketGroup = form(createBucketGroupFormSchema, (data, issue): BucketFormResult => {
	requireUser();

	const validation = validateCreateBucketGroupForm(data);

	if (!validation.success) {
		invalid(issue.name(validation.error));
	}

	const parentGroupId = validation.data.parentGroupId ?? null;

	if (parentGroupId !== null) {
		const parentGroup = db
			.select({ id: bucketGroups.id })
			.from(bucketGroups)
			.where(eq(bucketGroups.id, parentGroupId))
			.get();

		if (!parentGroup) {
			invalid(issue.parentGroupId('Parent group was not found.'));
		}
	}

	const existing = findBucketGroupBySiblingKey(validation.data.name, parentGroupId);

	if (existing) {
		invalid(issue.name('A group with this name already exists in this parent group.'));
	}

	const bucketGroup = db
		.insert(bucketGroups)
		.values({
			name: validation.data.name,
			parentGroupId
		})
		.returning({ id: bucketGroups.id })
		.get();

	return {
		success: true,
		bucketGroupId: bucketGroup.id
	};
});

export const setBucketGroup = form(setBucketGroupFormSchema, (data, issue): BucketFormResult => {
	requireUser();

	const validation = validateSetBucketGroupForm(data);

	if (!validation.success) {
		invalid(validation.error);
	}

	const bucket = db
		.select({ id: buckets.id })
		.from(buckets)
		.where(eq(buckets.id, validation.data.bucketId))
		.get();

	if (!bucket) {
		invalid(issue.bucketId('Bucket was not found.'));
	}

	if (validation.data.groupId !== null) {
		const bucketGroup = db
			.select({ id: bucketGroups.id })
			.from(bucketGroups)
			.where(eq(bucketGroups.id, validation.data.groupId))
			.get();

		if (!bucketGroup) {
			invalid(issue.groupId('Group was not found.'));
		}
	}

	db.update(buckets)
		.set({ groupId: validation.data.groupId })
		.where(eq(buckets.id, validation.data.bucketId))
		.run();

	return {
		success: true,
		bucketId: validation.data.bucketId,
		groupId: validation.data.groupId
	};
});

export const createBucket = form(createBucketFormSchema, (data, issue): BucketFormResult => {
	requireUser();

	const validation = validateBucketForm(data);

	if (!validation.success) {
		invalid(validation.error);
	}

	const existing = db
		.select({ id: buckets.id })
		.from(buckets)
		.where(eq(buckets.name, validation.data.name))
		.get();

	if (existing) {
		invalid(issue.name('A bucket with this name already exists.'));
	}

	if (validation.data.groupId !== null) {
		const bucketGroup = db
			.select({ id: bucketGroups.id })
			.from(bucketGroups)
			.where(eq(bucketGroups.id, validation.data.groupId))
			.get();

		if (!bucketGroup) {
			invalid(issue.groupId('Group was not found.'));
		}
	}

	const tagIds = new Set(validation.data.tagIds);

	if (validation.data.tagIds.length > 0) {
		const existingTagIds = new Set(
			db
				.select({ id: bucketTags.id })
				.from(bucketTags)
				.where(inArray(bucketTags.id, validation.data.tagIds))
				.all()
				.map((tag) => tag.id)
		);

		if (existingTagIds.size !== validation.data.tagIds.length) {
			invalid('One or more tags were not found.');
		}
	}

	for (const tagName of validation.data.newTagNames) {
		const tagId = getOrCreateBucketTag(tagName);

		if (!tagId) {
			error(500, `Could not prepare ${tagName} tag.`);
		}

		tagIds.add(tagId);
	}

	const bucket = db
		.insert(buckets)
		.values({
			name: validation.data.name,
			kind: validation.data.kind,
			groupId: validation.data.groupId
		})
		.returning({ id: buckets.id })
		.get();

	for (const tagId of tagIds) {
		db.insert(bucketTagAssignments)
			.values({
				bucketId: bucket.id,
				tagId
			})
			.run();
	}

	for (const balance of validation.data.balances) {
		const openingBalance = Number(balance.amount);

		if (openingBalance === 0) {
			continue;
		}

		const assetId = getOrCreateAsset(balance.assetCode);

		if (!assetId) {
			error(500, `Could not prepare ${balance.assetCode} asset.`);
		}

		db.insert(tx)
			.values({
				kind: openingBalance > 0 ? 'income' : 'expense',
				bucketId: bucket.id,
				assetId,
				amount: String(Math.abs(openingBalance)),
				description: 'Opening balance',
				occurredOn: new Date().toISOString().slice(0, 10)
			})
			.run();
	}

	return {
		success: true,
		bucketId: bucket.id
	};
});

export const updateBucket = form(updateBucketFormSchema, (data, issue): BucketFormResult => {
	requireUser();

	const validation = validateUpdateBucketForm(data);

	if (!validation.success) {
		invalid(validation.error);
	}

	const bucket = db
		.select({ id: buckets.id })
		.from(buckets)
		.where(eq(buckets.id, validation.data.id))
		.get();

	if (!bucket) {
		invalid(issue.id('Bucket was not found.'));
	}

	const existing = db
		.select({ id: buckets.id })
		.from(buckets)
		.where(eq(buckets.name, validation.data.name))
		.get();

	if (existing && existing.id !== validation.data.id) {
		invalid(issue.name('A bucket with this name already exists.'));
	}

	if (validation.data.tagIds.length > 0) {
		const existingTagIds = new Set(
			db
				.select({ id: bucketTags.id })
				.from(bucketTags)
				.where(inArray(bucketTags.id, validation.data.tagIds))
				.all()
				.map((tag) => tag.id)
		);

		if (existingTagIds.size !== validation.data.tagIds.length) {
			invalid('One or more tags were not found.');
		}
	}

	db.update(buckets)
		.set({
			name: validation.data.name
		})
		.where(eq(buckets.id, validation.data.id))
		.run();

	db.delete(bucketTagAssignments).where(eq(bucketTagAssignments.bucketId, validation.data.id)).run();

	for (const tagId of validation.data.tagIds) {
		db.insert(bucketTagAssignments)
			.values({
				bucketId: validation.data.id,
				tagId
			})
			.run();
	}

	return {
		success: true,
		bucketId: validation.data.id
	};
});

export const deleteBucket = form(deleteBucketFormSchema, (data, issue): BucketFormResult => {
	requireUser();

	const validation = validateDeleteBucketForm(data);

	if (!validation.success) {
		invalid(validation.error);
	}

	const bucket = db
		.select({ id: buckets.id })
		.from(buckets)
		.where(eq(buckets.id, validation.data.id))
		.get();

	if (!bucket) {
		invalid(issue.id('Bucket was not found.'));
	}

	const outgoingTx = db
		.select({ id: tx.id })
		.from(tx)
		.where(and(eq(tx.bucketId, validation.data.id), eq(tx.kind, 'expense')))
		.get();

	if (outgoingTx) {
		invalid('Bucket cannot be deleted while it has outgoing transactions.');
	}

	const transfer = db
		.select({ id: bucketTransfers.id })
		.from(bucketTransfers)
		.where(
			or(eq(bucketTransfers.fromBucketId, validation.data.id), eq(bucketTransfers.toBucketId, validation.data.id))
		)
		.get();

	if (transfer) {
		invalid('Bucket cannot be deleted while it has transfer history.');
	}

	const bucketTxIds = db
		.select({ id: tx.id })
		.from(tx)
		.where(eq(tx.bucketId, validation.data.id))
		.all()
		.map((transaction) => transaction.id);

	if (bucketTxIds.length > 0) {
		db.delete(txLabels).where(inArray(txLabels.txId, bucketTxIds)).run();
		db.delete(tx).where(eq(tx.bucketId, validation.data.id)).run();
	}

	db.delete(bucketTagAssignments).where(eq(bucketTagAssignments.bucketId, validation.data.id)).run();
	db.delete(buckets).where(eq(buckets.id, validation.data.id)).run();

	return {
		success: true,
		bucketId: validation.data.id
	};
});
