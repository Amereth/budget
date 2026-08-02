import { asc } from 'drizzle-orm';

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
	user as users
} from '$lib/server/db/schema';
import {
	type BucketBalanceMap,
	addBucketBalance,
	formatAmount,
	getPreferredAssetId,
	negatedAmount
} from '$lib/amount';

import type { PageServerLoad } from './$types';

type BucketBalance = {
	amount: string;
	assetCode: string;
	assetNetwork: string | null;
};

type BucketRow = {
	id: number;
	name: string | null;
	kind: string;
	groupId: number | null;
	ownerId: string | null;
	assetId: number | null;
	createdAt: string;
};

type BucketTagValue = {
	id: number;
	name: string;
};

function incrementCount(counts: Map<number, number>, bucketId: number) {
	counts.set(bucketId, (counts.get(bucketId) ?? 0) + 1);
}

function getBucketBalance(
	bucket: BucketRow,
	balances: BucketBalanceMap,
	assetsById: Map<number, { code: string; network: string | null }>
): BucketBalance | null {
	const bucketBalances = balances.get(bucket.id);
	const assetId = getPreferredAssetId(bucketBalances, bucket.assetId);

	if (!assetId) {
		return null;
	}

	const asset = assetsById.get(assetId);

	if (!asset) {
		return null;
	}

	return {
		amount: formatAmount(bucketBalances?.get(assetId) ?? '0'),
		assetCode: asset.code,
		assetNetwork: asset.network
	};
}

export const load: PageServerLoad = ({ locals }) => {
	const userRows = db
		.select({
			id: users.id,
			name: users.name,
			color: users.color
		})
		.from(users)
		.orderBy(asc(users.name))
		.all();
	const usersById = new Map(userRows.map((bucketOwner) => [bucketOwner.id, bucketOwner]));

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
			ownerId: buckets.ownerId,
			assetId: buckets.assetId,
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

	const balances: BucketBalanceMap = new Map();
	const outgoingTxCounts = new Map<number, number>();
	const swapCounts = new Map<number, number>();

	for (const transaction of db
		.select({
			bucketId: tx.bucketId,
			assetId: tx.assetId,
			kind: tx.kind,
			amount: tx.amount
		})
		.from(tx)
		.all()) {
		addBucketBalance(
			balances,
			transaction.bucketId,
			transaction.assetId,
			transaction.kind === 'income' ? transaction.amount : negatedAmount(transaction.amount)
		);

		if (transaction.kind === 'expense') {
			incrementCount(outgoingTxCounts, transaction.bucketId);
		}
	}

	for (const correction of db
		.select({
			bucketId: corrections.bucketId,
			assetId: corrections.assetId,
			amount: corrections.amount
		})
		.from(corrections)
		.all()) {
		addBucketBalance(balances, correction.bucketId, correction.assetId, correction.amount);
	}

	for (const swap of db
		.select({
			fromBucketId: bucketSwaps.fromBucketId,
			fromAssetId: bucketSwaps.fromAssetId,
			fromAmount: bucketSwaps.fromAmount,
			toBucketId: bucketSwaps.toBucketId,
			toAssetId: bucketSwaps.toAssetId,
			toAmount: bucketSwaps.toAmount
		})
		.from(bucketSwaps)
		.all()) {
		addBucketBalance(balances, swap.fromBucketId, swap.fromAssetId, negatedAmount(swap.fromAmount));
		addBucketBalance(balances, swap.toBucketId, swap.toAssetId, swap.toAmount);
		incrementCount(swapCounts, swap.fromBucketId);
		incrementCount(swapCounts, swap.toBucketId);
	}

	return {
		currentUserId: locals.user?.id ?? null,
		users: userRows,
		bucketGroups: bucketGroupRows,
		bucketTags: bucketTagRows,
		buckets: bucketRows.map((bucket) => ({
			...bucket,
			owner: bucket.ownerId === null ? null : (usersById.get(bucket.ownerId) ?? null),
			tags: (tagsByBucketId.get(bucket.id) ?? []).sort((a, b) => a.name.localeCompare(b.name)),
			canDelete: (outgoingTxCounts.get(bucket.id) ?? 0) === 0 && (swapCounts.get(bucket.id) ?? 0) === 0,
			deleteBlockReason:
				(outgoingTxCounts.get(bucket.id) ?? 0) > 0
					? 'Bucket has outgoing transactions.'
					: (swapCounts.get(bucket.id) ?? 0) > 0
						? 'Bucket has swap history.'
						: '',
			balance: getBucketBalance(bucket, balances, assetsById)
		}))
	};
};
