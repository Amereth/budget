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
	bucketSwaps,
	buckets,
	corrections,
	tx,
	txLabels,
	user as users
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
import {
	absAmount,
	formatAmount,
	getPreferredAssetId,
	isNegativeAmount,
	isZeroAmount,
	minusAmount
} from '$lib/amount';
import { getBucketAssetBalances } from '$lib/server/bucket-balances';
type BucketKind = typeof bucketKindSchema.infer;
type MaybeArray<T> = T | T[];

type BucketFormValues = {
	name: string | null;
	kind: BucketKind;
	groupId: number | null;
	ownerId: string | null;
	tagIds: number[];
	newTagNames: string[];
	initialBalance: string;
	assetCode: string;
};

type CreateBucketFormInput = {
	name: string;
	kind: string;
	groupId: string | number;
	ownerId: MaybeArray<string | number>;
	tagId: MaybeArray<string | number>;
	newTagNames: string;
	initialBalance: MaybeArray<string | number>;
	assetCode: MaybeArray<string>;
};

type UpdateBucketFormInput = {
	id: string | number;
	name: string;
	ownerId: MaybeArray<string | number>;
	tagId: MaybeArray<string | number>;
	balance: string | number;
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
	name: 'string',
	kind: bucketKindSchema,
	groupId: scalarFormValueSchema,
	'ownerId?': scalarFormListSchema,
	'tagId?': scalarFormListSchema,
	'newTagNames?': 'string',
	initialBalance: scalarFormListSchema,
	assetCode: 'string | string[]'
});

const updateBucketFormSchema = type({
	id: scalarFormValueSchema,
	name: 'string',
	'ownerId?': scalarFormListSchema,
	'tagId?': scalarFormListSchema,
	balance: scalarFormValueSchema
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

	return locals.user;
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

function parseNullableUserId(value: MaybeArray<string | number> | undefined) {
	const rawValue = String(getFirst(value) ?? '').trim();

	return rawValue === '' || rawValue === 'null' || rawValue === 'shared' ? null : rawValue;
}

function parseNullableName(value: string | undefined) {
	const rawValue = String(value ?? '').trim();

	return rawValue === '' ? null : rawValue;
}

function parseNewTagNames(value: string | undefined) {
	return uniqueValues(
		String(value ?? '')
			.split(',')
			.map((name) => name.trim())
			.filter(Boolean)
	);
}

function validateBucketForm(data: Partial<CreateBucketFormInput>, defaultOwnerId: string) {
	const kind = String(data.kind ?? '');
	const values: BucketFormValues = {
		name: parseNullableName(data.name),
		kind: isBucketKind(kind) ? kind : 'other',
		groupId: parseNullableEntityId(data.groupId),
		ownerId: data.ownerId === undefined ? defaultOwnerId : parseNullableUserId(data.ownerId),
		tagIds: uniqueValues(getAll(data.tagId).map((tagId) => Number(tagId))),
		newTagNames: parseNewTagNames(data.newTagNames),
		initialBalance: String(getFirst(data.initialBalance) || '0').trim(),
		assetCode: String(getFirst(data.assetCode) || 'USD').trim()
	};
	const bucketValidation = createBucketSchema({
		name: values.name,
		kind: values.kind,
		groupId: values.groupId,
		ownerId: values.ownerId,
		tagIds: values.tagIds,
		newTagNames: values.newTagNames
	});

	if (bucketValidation instanceof type.errors) {
		return {
			success: false as const,
			error: bucketValidation.summary
		};
	}

	const openingBalanceValidation = createBucketOpeningBalanceSchema({
		amount: values.initialBalance || '0',
		assetCode: values.assetCode || 'USD'
	});

	if (openingBalanceValidation instanceof type.errors) {
		return {
			success: false as const,
			error: openingBalanceValidation.summary
		};
	}

	return {
		success: true as const,
		data: {
			...bucketValidation,
			openingBalance: openingBalanceValidation
		}
	};
}

function validateUpdateBucketForm(data: Partial<UpdateBucketFormInput>) {
	const values = {
		id: Number(data.id),
		name: parseNullableName(data.name),
		ownerId: parseNullableUserId(data.ownerId),
		tagIds: uniqueValues(getAll(data.tagId).map((tagId) => Number(tagId))),
		balance: String(data.balance ?? '').trim()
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
	const normalizedCode = code.trim();
	const existing = db
		.select({ id: assets.id })
		.from(assets)
		.where(and(eq(assets.code, normalizedCode), isNull(assets.network)))
		.get();

	if (existing) {
		return existing.id;
	}

	db.insert(assets).values({ code: normalizedCode, kind: 'fiat', network: null, decimals: 2 }).run();

	return db
		.select({ id: assets.id })
		.from(assets)
		.where(and(eq(assets.code, normalizedCode), isNull(assets.network)))
		.get()?.id;
}

function getOrCreateBucketTag(name: string) {
	const normalizedName = name.trim();
	const existing = db
		.select({ id: bucketTags.id })
		.from(bucketTags)
		.where(eq(bucketTags.name, normalizedName))
		.get();

	if (existing) {
		return existing.id;
	}

	db.insert(bucketTags).values({ name: normalizedName }).run();

	return db
		.select({ id: bucketTags.id })
		.from(bucketTags)
		.where(eq(bucketTags.name, normalizedName))
		.get()?.id;
}

function findBucketGroupBySiblingKey(name: string, parentGroupId: number | null) {
	const normalizedName = name.trim();

	return db
		.select({ id: bucketGroups.id })
		.from(bucketGroups)
		.where(
			and(
				eq(bucketGroups.name, normalizedName),
				parentGroupId === null ? isNull(bucketGroups.parentGroupId) : eq(bucketGroups.parentGroupId, parentGroupId)
			)
		)
		.get();
}

function findUserById(id: string) {
	return db.select({ id: users.id }).from(users).where(eq(users.id, id)).get();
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
	const currentUser = requireUser();

	const validation = validateBucketForm(data, currentUser.id);

	if (!validation.success) {
		invalid(validation.error);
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

	if (validation.data.ownerId !== null && !findUserById(validation.data.ownerId)) {
		invalid('Owner was not found.');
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

	const assetId = getOrCreateAsset(validation.data.openingBalance.assetCode);

	if (!assetId) {
		error(500, `Could not prepare ${validation.data.openingBalance.assetCode} asset.`);
	}

	const bucket = db
		.insert(buckets)
		.values({
			name: validation.data.name,
			kind: validation.data.kind,
			groupId: validation.data.groupId,
			ownerId: validation.data.ownerId,
			assetId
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

	const openingBalance = validation.data.openingBalance.amount;

	if (!isZeroAmount(openingBalance)) {
		db.insert(tx)
			.values({
				kind: isNegativeAmount(openingBalance) ? 'expense' : 'income',
				bucketId: bucket.id,
				assetId,
				amount: formatAmount(absAmount(openingBalance)),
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
		.select({ id: buckets.id, assetId: buckets.assetId })
		.from(buckets)
		.where(eq(buckets.id, validation.data.id))
		.get();

	if (!bucket) {
		invalid(issue.id('Bucket was not found.'));
	}

	const balances = getBucketAssetBalances(bucket.id);
	const assetId = getPreferredAssetId(balances, bucket.assetId);

	if (!assetId) {
		invalid(issue.balance('Bucket has no asset to correct.'));
	}

	const currentBalance = balances.get(assetId) ?? '0';
	const correctionAmount = formatAmount(minusAmount(validation.data.balance, currentBalance));

	if (validation.data.ownerId !== null && !findUserById(validation.data.ownerId)) {
		invalid('Owner was not found.');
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

	db.transaction((transactionDb) => {
		transactionDb
			.update(buckets)
			.set({
				name: validation.data.name,
				ownerId: validation.data.ownerId
			})
			.where(eq(buckets.id, validation.data.id))
			.run();

		transactionDb
			.delete(bucketTagAssignments)
			.where(eq(bucketTagAssignments.bucketId, validation.data.id))
			.run();

		for (const tagId of validation.data.tagIds) {
			transactionDb
				.insert(bucketTagAssignments)
				.values({
					bucketId: validation.data.id,
					tagId
				})
				.run();
		}

		if (!isZeroAmount(correctionAmount)) {
			transactionDb
				.insert(corrections)
				.values({
					bucketId: validation.data.id,
					assetId,
					amount: correctionAmount
				})
				.run();
		}
	});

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

	const swap = db
		.select({ id: bucketSwaps.id })
		.from(bucketSwaps)
		.where(or(eq(bucketSwaps.fromBucketId, validation.data.id), eq(bucketSwaps.toBucketId, validation.data.id)))
		.get();

	if (swap) {
		invalid('Bucket cannot be deleted while it has swap history.');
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

	db.delete(corrections).where(eq(corrections.bucketId, validation.data.id)).run();
	db.delete(bucketTagAssignments).where(eq(bucketTagAssignments.bucketId, validation.data.id)).run();
	db.delete(buckets).where(eq(buckets.id, validation.data.id)).run();

	return {
		success: true,
		bucketId: validation.data.id
	};
});
