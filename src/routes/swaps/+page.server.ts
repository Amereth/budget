import { asc, desc } from 'drizzle-orm';

import { db } from '$lib/server/db';
import { assets, bucketGroups, bucketSwaps, buckets, tx, user as users } from '$lib/server/db/schema';
import {
	type BucketBalanceMap,
	addBucketBalance,
	formatAmount,
	getPreferredAssetId,
	negatedAmount
} from '$lib/amount';

import type { PageServerLoad } from './$types';

type BucketCurrency = {
	assetId: number;
	assetCode: string;
	assetNetwork: string | null;
	amount: string;
};

type BucketRow = {
	id: number;
	name: string | null;
	groupId: number | null;
	ownerId: string | null;
	assetId: number | null;
};

function formatAsset(code: string, network: string | null) {
	return network ? `${code} ${network}` : code;
}

function getBucketCurrency(
	bucket: BucketRow,
	balances: BucketBalanceMap,
	assetsById: Map<number, { code: string; network: string | null }>
): BucketCurrency | null {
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
		assetId,
		assetCode: asset.code,
		assetNetwork: asset.network,
		amount: formatAmount(bucketBalances?.get(assetId) ?? '0')
	};
}

export const load: PageServerLoad = () => {
	const bucketGroupRows = db
		.select({
			id: bucketGroups.id,
			name: bucketGroups.name,
			parentGroupId: bucketGroups.parentGroupId
		})
		.from(bucketGroups)
		.orderBy(asc(bucketGroups.parentGroupId), asc(bucketGroups.name))
		.all();

	const bucketRows = db
		.select({
			id: buckets.id,
			name: buckets.name,
			groupId: buckets.groupId,
			ownerId: buckets.ownerId,
			assetId: buckets.assetId
		})
		.from(buckets)
		.orderBy(asc(buckets.name))
		.all();
	const userRows = db
		.select({
			id: users.id,
			name: users.name
		})
		.from(users)
		.orderBy(asc(users.name))
		.all();
	const usersById = new Map(userRows.map((user) => [user.id, user]));

	const assetRows = db
		.select({
			id: assets.id,
			code: assets.code,
			network: assets.network
		})
		.from(assets)
		.all();
	const assetsById = new Map(assetRows.map((asset) => [asset.id, asset]));

	const swapRows = db
		.select({
			id: bucketSwaps.id,
			fromBucketId: bucketSwaps.fromBucketId,
			fromAssetId: bucketSwaps.fromAssetId,
			fromAmount: bucketSwaps.fromAmount,
			toBucketId: bucketSwaps.toBucketId,
			toAssetId: bucketSwaps.toAssetId,
			toAmount: bucketSwaps.toAmount,
			description: bucketSwaps.description,
			occurredOn: bucketSwaps.occurredOn,
			createdAt: bucketSwaps.createdAt
		})
		.from(bucketSwaps)
		.orderBy(desc(bucketSwaps.occurredOn), desc(bucketSwaps.id))
		.all();

	const balances: BucketBalanceMap = new Map();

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
	}

	for (const swap of swapRows) {
		addBucketBalance(balances, swap.fromBucketId, swap.fromAssetId, negatedAmount(swap.fromAmount));
		addBucketBalance(balances, swap.toBucketId, swap.toAssetId, swap.toAmount);
	}

	const bucketsById = new Map(bucketRows.map((bucket) => [bucket.id, bucket]));

	return {
		bucketGroups: bucketGroupRows,
		buckets: bucketRows.map((bucket) => ({
			...bucket,
			owner: bucket.ownerId === null ? null : (usersById.get(bucket.ownerId) ?? null),
			currency: getBucketCurrency(bucket, balances, assetsById)
		})),
		swaps: swapRows.map((swap) => {
			const fromAsset = assetsById.get(swap.fromAssetId);
			const toAsset = assetsById.get(swap.toAssetId);

			return {
				...swap,
				fromBucketName: bucketsById.get(swap.fromBucketId)?.name ?? '',
				toBucketName: bucketsById.get(swap.toBucketId)?.name ?? '',
				fromAssetLabel: fromAsset ? formatAsset(fromAsset.code, fromAsset.network) : 'Unknown asset',
				toAssetLabel: toAsset ? formatAsset(toAsset.code, toAsset.network) : 'Unknown asset'
			};
		})
	};
};
