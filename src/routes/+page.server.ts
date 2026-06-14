import { type } from 'arktype';
import { fail } from '@sveltejs/kit';
import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';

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
	createBucketGroupSchema,
	createBucketOpeningBalanceSchema,
	createBucketSchema,
	deleteBucketSchema,
	renameBucketSchema,
	setBucketGroupSchema,
	updateBucketSchema
} from '$lib/server/validation/budget';

import type { Actions, PageServerLoad } from './$types';

const bucketKinds = ['card', 'cash', 'bank', 'crypto_wallet', 'exchange', 'savings', 'other'] as const;

type BucketKind = (typeof bucketKinds)[number];

type BucketFormValues = {
	name: string;
	kind: BucketKind;
	groupId: number | null;
	tagIds: number[];
	newTagNames: string[];
	balances: BucketBalanceFormValues[];
};

type BucketBalanceFormValues = {
	initialBalance: string;
	assetCode: string;
};

type ValidBucketOpeningBalance = {
	amount: string;
	assetCode: string;
};

type BucketBalance = {
	amount: number;
	assetCode: string;
	assetNetwork: string | null;
};

type BucketTagValue = {
	id: number;
	name: string;
};

function isBucketKind(value: string): value is BucketKind {
	return bucketKinds.includes(value as BucketKind);
}

function isBucketBalance(balance: BucketBalance | null): balance is BucketBalance {
	return balance !== null && Math.abs(balance.amount) > Number.EPSILON;
}

function incrementCount(counts: Map<number, number>, bucketId: number) {
	counts.set(bucketId, (counts.get(bucketId) ?? 0) + 1);
}

function uniqueValues<T>(values: T[]) {
	return [...new Set(values)];
}

function parseNewTagNames(value: FormDataEntryValue | null) {
	return uniqueValues(
		String(value ?? '')
			.split(',')
			.map((name) => name.trim())
			.filter(Boolean)
	);
}

function validateBucketForm(formData: FormData) {
	const initialBalanceValues = formData.getAll('initialBalance');
	const assetCodeValues = formData.getAll('assetCode');
	const balanceRowCount = Math.max(1, initialBalanceValues.length, assetCodeValues.length);
	const rawGroupId = String(formData.get('groupId') ?? '').trim();
	const values: BucketFormValues = {
		name: String(formData.get('name') ?? '').trim(),
		kind: isBucketKind(String(formData.get('kind') ?? '')) ? String(formData.get('kind')) as BucketKind : 'other',
		groupId: rawGroupId === '' || rawGroupId === 'null' ? null : Number(rawGroupId),
		tagIds: uniqueValues(formData.getAll('tagId').map((tagId) => Number(tagId))),
		newTagNames: parseNewTagNames(formData.get('newTagNames')),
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
			error: bucketValidation.summary,
			values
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
				error: `Balance ${index + 1}: ${validation.summary}`,
				values
			};
		}

		balances.push(validation);
	}

	return {
		success: true as const,
		data: {
			...bucketValidation,
			balances
		},
		values
	};
}

function validateRenameBucketForm(formData: FormData) {
	const values = {
		id: Number(formData.get('id')),
		name: String(formData.get('name') ?? '').trim()
	};
	const validation = renameBucketSchema(values);

	if (validation instanceof type.errors) {
		return {
			success: false as const,
			error: validation.summary,
			values
		};
	}

	return {
		success: true as const,
		data: validation,
		values
	};
}

function validateUpdateBucketForm(formData: FormData) {
	const values = {
		id: Number(formData.get('id')),
		name: String(formData.get('name') ?? '').trim(),
		tagIds: uniqueValues(formData.getAll('tagId').map((tagId) => Number(tagId)))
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
		data: validation,
		values
	};
}

function validateDeleteBucketForm(formData: FormData) {
	const values = {
		id: Number(formData.get('id'))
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
		data: validation,
		values
	};
}

function validateCreateBucketGroupForm(formData: FormData) {
	const rawParentGroupId = String(formData.get('parentGroupId') ?? '').trim();
	const values = {
		name: String(formData.get('name') ?? '').trim(),
		...(rawParentGroupId === '' ? {} : { parentGroupId: Number(rawParentGroupId) })
	};
	const validation = createBucketGroupSchema(values);

	if (validation instanceof type.errors) {
		return {
			success: false as const,
			error: validation.summary,
			values
		};
	}

	return {
		success: true as const,
		data: validation,
		values
	};
}

function validateSetBucketGroupForm(formData: FormData) {
	const rawGroupId = String(formData.get('groupId') ?? '').trim();
	const values = {
		bucketId: Number(formData.get('bucketId')),
		groupId: rawGroupId === '' || rawGroupId === 'null' ? null : Number(rawGroupId)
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
		data: validation,
		values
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

function addBalance(
	balances: Map<number, Map<number, number>>,
	bucketId: number,
	assetId: number,
	amount: number
) {
	const bucketBalances = balances.get(bucketId) ?? new Map<number, number>();
	bucketBalances.set(assetId, (bucketBalances.get(assetId) ?? 0) + amount);
	balances.set(bucketId, bucketBalances);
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

export const load: PageServerLoad = () => {
	const bucketGroupRows = db
		.select({
			id: bucketGroups.id,
			name: bucketGroups.name,
			parentGroupId: bucketGroups.parentGroupId,
			createdAt: bucketGroups.createdAt
		})
		.from(bucketGroups)
		.orderBy(asc(bucketGroups.parentGroupId), asc(bucketGroups.name))
		.all();

	const bucketRows = db
		.select({
			id: buckets.id,
			name: buckets.name,
			kind: buckets.kind,
			groupId: buckets.groupId,
			createdAt: buckets.createdAt
		})
		.from(buckets)
		.orderBy(asc(buckets.name))
		.all();

	const bucketTagRows = db
		.select({
			id: bucketTags.id,
			name: bucketTags.name
		})
		.from(bucketTags)
		.orderBy(asc(bucketTags.name))
		.all();
	const bucketTagsById = new Map(bucketTagRows.map((tag) => [tag.id, tag]));
	const tagsByBucketId = new Map<number, BucketTagValue[]>();

	for (const assignment of db
		.select({
			bucketId: bucketTagAssignments.bucketId,
			tagId: bucketTagAssignments.tagId
		})
		.from(bucketTagAssignments)
		.all()) {
		const tag = bucketTagsById.get(assignment.tagId);

		if (!tag) {
			continue;
		}

		const bucketTags = tagsByBucketId.get(assignment.bucketId) ?? [];
		bucketTags.push(tag);
		tagsByBucketId.set(assignment.bucketId, bucketTags);
	}

	const assetRows = db
		.select({
			id: assets.id,
			code: assets.code,
			network: assets.network
		})
		.from(assets)
		.all();
	const assetsById = new Map(assetRows.map((asset) => [asset.id, asset]));

	const balances = new Map<number, Map<number, number>>();
	const outgoingTxCounts = new Map<number, number>();
	const transferCounts = new Map<number, number>();

	for (const transaction of db
		.select({
			bucketId: tx.bucketId,
			assetId: tx.assetId,
			kind: tx.kind,
			amount: tx.amount
		})
		.from(tx)
		.all()) {
		const direction = transaction.kind === 'income' ? 1 : -1;
		addBalance(balances, transaction.bucketId, transaction.assetId, Number(transaction.amount) * direction);

		if (transaction.kind === 'expense') {
			incrementCount(outgoingTxCounts, transaction.bucketId);
		}
	}

	for (const transfer of db
		.select({
			fromBucketId: bucketTransfers.fromBucketId,
			fromAssetId: bucketTransfers.fromAssetId,
			fromAmount: bucketTransfers.fromAmount,
			toBucketId: bucketTransfers.toBucketId,
			toAssetId: bucketTransfers.toAssetId,
			toAmount: bucketTransfers.toAmount
		})
		.from(bucketTransfers)
		.all()) {
		addBalance(balances, transfer.fromBucketId, transfer.fromAssetId, -Number(transfer.fromAmount));
		addBalance(balances, transfer.toBucketId, transfer.toAssetId, Number(transfer.toAmount));
		incrementCount(transferCounts, transfer.fromBucketId);
		incrementCount(transferCounts, transfer.toBucketId);
	}

	return {
		bucketGroups: bucketGroupRows,
		bucketTags: bucketTagRows,
		buckets: bucketRows.map((bucket) => ({
			...bucket,
			tags: (tagsByBucketId.get(bucket.id) ?? []).sort((a, b) => a.name.localeCompare(b.name)),
			canDelete: (outgoingTxCounts.get(bucket.id) ?? 0) === 0 && (transferCounts.get(bucket.id) ?? 0) === 0,
			deleteBlockReason:
				(outgoingTxCounts.get(bucket.id) ?? 0) > 0
					? 'Bucket has outgoing transactions.'
					: (transferCounts.get(bucket.id) ?? 0) > 0
						? 'Bucket has transfer history.'
						: '',
			balances: [...(balances.get(bucket.id)?.entries() ?? [])]
				.map(([assetId, amount]) => {
					const asset = assetsById.get(assetId);

					return asset
						? {
								amount,
								assetCode: asset.code,
								assetNetwork: asset.network
							}
						: null;
				})
				.filter(isBucketBalance)
				.sort((a, b) => a.assetCode.localeCompare(b.assetCode))
		}))
	};
};

export const actions: Actions = {
	createBucketGroup: async ({ request }) => {
		const formData = await request.formData();
		const validation = validateCreateBucketGroupForm(formData);

		if (!validation.success) {
			return fail(400, {
				action: 'createBucketGroup',
				error: validation.error,
				values: validation.values
			});
		}

		const parentGroupId = validation.data.parentGroupId ?? null;

		if (parentGroupId !== null) {
			const parentGroup = db
				.select({ id: bucketGroups.id })
				.from(bucketGroups)
				.where(eq(bucketGroups.id, parentGroupId))
				.get();

			if (!parentGroup) {
				return fail(404, {
					action: 'createBucketGroup',
					error: 'Parent group was not found.',
					values: validation.values
				});
			}
		}

		const existing = findBucketGroupBySiblingKey(validation.data.name, parentGroupId);

		if (existing) {
			return fail(409, {
				action: 'createBucketGroup',
				error: 'A group with this name already exists in this parent group.',
				values: validation.values
			});
		}

		db.insert(bucketGroups)
			.values({
				name: validation.data.name,
				parentGroupId
			})
			.run();

		const bucketGroup = findBucketGroupBySiblingKey(validation.data.name, parentGroupId);

		return {
			action: 'createBucketGroup',
			bucketGroupId: bucketGroup?.id,
			success: true,
			values: {
				name: '',
				parentGroupId
			}
		};
	},
	setBucketGroup: async ({ request }) => {
		const formData = await request.formData();
		const validation = validateSetBucketGroupForm(formData);

		if (!validation.success) {
			return fail(400, {
				action: 'setBucketGroup',
				bucketId: validation.values.bucketId,
				error: validation.error
			});
		}

		const bucket = db
			.select({ id: buckets.id })
			.from(buckets)
			.where(eq(buckets.id, validation.data.bucketId))
			.get();

		if (!bucket) {
			return fail(404, {
				action: 'setBucketGroup',
				bucketId: validation.data.bucketId,
				error: 'Bucket was not found.'
			});
		}

		if (validation.data.groupId !== null) {
			const bucketGroup = db
				.select({ id: bucketGroups.id })
				.from(bucketGroups)
				.where(eq(bucketGroups.id, validation.data.groupId))
				.get();

			if (!bucketGroup) {
				return fail(404, {
					action: 'setBucketGroup',
					bucketId: validation.data.bucketId,
					error: 'Group was not found.'
				});
			}
		}

		db.update(buckets)
			.set({ groupId: validation.data.groupId })
			.where(eq(buckets.id, validation.data.bucketId))
			.run();

		return {
			action: 'setBucketGroup',
			bucketId: validation.data.bucketId,
			groupId: validation.data.groupId,
			success: true
		};
	},
	createBucket: async ({ request }) => {
		const formData = await request.formData();
		const validation = validateBucketForm(formData);

		if (!validation.success) {
			return fail(400, {
				action: 'createBucket',
				error: validation.error,
				values: validation.values
			});
		}

		const existing = db
			.select({ id: buckets.id })
			.from(buckets)
			.where(eq(buckets.name, validation.data.name))
			.get();

		if (existing) {
			return fail(409, {
				action: 'createBucket',
				error: 'A bucket with this name already exists.',
				values: validation.values
			});
		}

		if (validation.data.groupId !== null) {
			const bucketGroup = db
				.select({ id: bucketGroups.id })
				.from(bucketGroups)
				.where(eq(bucketGroups.id, validation.data.groupId))
				.get();

			if (!bucketGroup) {
				return fail(404, {
					action: 'createBucket',
					error: 'Group was not found.',
					values: validation.values
				});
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
				return fail(404, {
					action: 'createBucket',
					error: 'One or more tags were not found.',
					values: validation.values
				});
			}
		}

		for (const tagName of validation.data.newTagNames) {
			const tagId = getOrCreateBucketTag(tagName);

			if (!tagId) {
				return fail(500, {
					action: 'createBucket',
					error: `Could not prepare ${tagName} tag.`,
					values: validation.values
				});
			}

			tagIds.add(tagId);
		}

		db.insert(buckets)
			.values({
				name: validation.data.name,
				kind: validation.data.kind,
				groupId: validation.data.groupId
			})
			.run();

		const bucket = db
			.select({ id: buckets.id })
			.from(buckets)
			.where(eq(buckets.name, validation.data.name))
			.get();

		if (!bucket) {
			return fail(500, {
				action: 'createBucket',
				error: 'Could not create bucket.',
				values: validation.values
			});
		}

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
				return fail(500, {
					action: 'createBucket',
					error: `Could not prepare ${balance.assetCode} asset.`,
					values: validation.values
				});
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
			action: 'createBucket',
			success: true,
			values: {
				name: '',
				kind: validation.data.kind,
				groupId: validation.data.groupId,
				tagIds: [],
				newTagNames: [],
				balances: [
					{
						initialBalance: '0',
						assetCode: validation.data.balances[0]?.assetCode ?? 'USD'
					}
				]
			}
		};
	},
	renameBucket: async ({ request }) => {
		const formData = await request.formData();
		const validation = validateRenameBucketForm(formData);

		if (!validation.success) {
			return fail(400, {
				action: 'renameBucket',
				bucketId: validation.values.id,
				error: validation.error
			});
		}

		const bucket = db
			.select({ id: buckets.id })
			.from(buckets)
			.where(eq(buckets.id, validation.data.id))
			.get();

		if (!bucket) {
			return fail(404, {
				action: 'renameBucket',
				bucketId: validation.data.id,
				error: 'Bucket was not found.'
			});
		}

		const existing = db
			.select({ id: buckets.id })
			.from(buckets)
			.where(eq(buckets.name, validation.data.name))
			.get();

		if (existing && existing.id !== validation.data.id) {
			return fail(409, {
				action: 'renameBucket',
				bucketId: validation.data.id,
				error: 'A bucket with this name already exists.'
			});
		}

		db.update(buckets)
			.set({
				name: validation.data.name
			})
			.where(eq(buckets.id, validation.data.id))
			.run();

		return {
			action: 'renameBucket',
			bucketId: validation.data.id,
			success: true
		};
	},
	updateBucket: async ({ request }) => {
		const formData = await request.formData();
		const validation = validateUpdateBucketForm(formData);

		if (!validation.success) {
			return fail(400, {
				action: 'updateBucket',
				bucketId: validation.values.id,
				error: validation.error,
				values: validation.values
			});
		}

		const bucket = db
			.select({ id: buckets.id })
			.from(buckets)
			.where(eq(buckets.id, validation.data.id))
			.get();

		if (!bucket) {
			return fail(404, {
				action: 'updateBucket',
				bucketId: validation.data.id,
				error: 'Bucket was not found.',
				values: validation.values
			});
		}

		const existing = db
			.select({ id: buckets.id })
			.from(buckets)
			.where(eq(buckets.name, validation.data.name))
			.get();

		if (existing && existing.id !== validation.data.id) {
			return fail(409, {
				action: 'updateBucket',
				bucketId: validation.data.id,
				error: 'A bucket with this name already exists.',
				values: validation.values
			});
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
				return fail(404, {
					action: 'updateBucket',
					bucketId: validation.data.id,
					error: 'One or more tags were not found.',
					values: validation.values
				});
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
			action: 'updateBucket',
			bucketId: validation.data.id,
			success: true
		};
	},
	deleteBucket: async ({ request }) => {
		const formData = await request.formData();
		const validation = validateDeleteBucketForm(formData);

		if (!validation.success) {
			return fail(400, {
				action: 'deleteBucket',
				bucketId: validation.values.id,
				error: validation.error
			});
		}

		const bucket = db
			.select({ id: buckets.id })
			.from(buckets)
			.where(eq(buckets.id, validation.data.id))
			.get();

		if (!bucket) {
			return fail(404, {
				action: 'deleteBucket',
				bucketId: validation.data.id,
				error: 'Bucket was not found.'
			});
		}

		const outgoingTx = db
			.select({ id: tx.id })
			.from(tx)
			.where(and(eq(tx.bucketId, validation.data.id), eq(tx.kind, 'expense')))
			.get();

		if (outgoingTx) {
			return fail(409, {
				action: 'deleteBucket',
				bucketId: validation.data.id,
				error: 'Bucket cannot be deleted while it has outgoing transactions.'
			});
		}

		const transfer = db
			.select({ id: bucketTransfers.id })
			.from(bucketTransfers)
			.where(
				or(
					eq(bucketTransfers.fromBucketId, validation.data.id),
					eq(bucketTransfers.toBucketId, validation.data.id)
				)
			)
			.get();

		if (transfer) {
			return fail(409, {
				action: 'deleteBucket',
				bucketId: validation.data.id,
				error: 'Bucket cannot be deleted while it has transfer history.'
			});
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
			action: 'deleteBucket',
			bucketId: validation.data.id,
			success: true
		};
	}
};
