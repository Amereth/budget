import { asc } from 'drizzle-orm';

import { db } from '$lib/server/db';
import {
	assets,
	bucketGroups,
	bucketTagAssignments,
	bucketTags,
	bucketTransfers,
	buckets,
	tx
} from '$lib/server/db/schema';

import type { PageServerLoad } from './$types';

type BucketBalance = {
	amount: number;
	assetCode: string;
	assetNetwork: string | null;
};

type BucketTagValue = {
	id: number;
	name: string;
};

function isBucketBalance(balance: BucketBalance | null): balance is BucketBalance {
	return balance !== null && Math.abs(balance.amount) > Number.EPSILON;
}

function incrementCount(counts: Map<number, number>, bucketId: number) {
	counts.set(bucketId, (counts.get(bucketId) ?? 0) + 1);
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
