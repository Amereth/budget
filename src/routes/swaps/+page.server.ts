import { asc, desc } from 'drizzle-orm';

import { db } from '$lib/server/db';
import { assets, bucketGroups, bucketSwaps, buckets, tx } from '$lib/server/db/schema';

import type { PageServerLoad } from './$types';

type BucketCurrency = {
	assetId: number;
	assetCode: string;
	assetNetwork: string | null;
	amount: number;
};

type BucketRow = {
	id: number;
	name: string;
	groupId: number | null;
	assetId: number | null;
};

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

function getPreferredAssetId(bucketBalances: Map<number, number> | undefined, assetId: number | null) {
	const configuredAmount = assetId === null ? 0 : (bucketBalances?.get(assetId) ?? 0);
	let preferredAssetId = assetId;
	let preferredAmount = Math.abs(configuredAmount);

	for (const [candidateAssetId, amount] of bucketBalances ?? []) {
		const absoluteAmount = Math.abs(amount);

		if (absoluteAmount > preferredAmount) {
			preferredAssetId = candidateAssetId;
			preferredAmount = absoluteAmount;
		}
	}

	return preferredAssetId;
}

function formatAsset(code: string, network: string | null) {
	return network ? `${code} ${network}` : code;
}

function getBucketCurrency(
	bucket: BucketRow,
	balances: Map<number, Map<number, number>>,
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
		amount: bucketBalances?.get(assetId) ?? 0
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
			assetId: buckets.assetId
		})
		.from(buckets)
		.orderBy(asc(buckets.name))
		.all();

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

	const balances = new Map<number, Map<number, number>>();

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
	}

	for (const swap of swapRows) {
		addBalance(balances, swap.fromBucketId, swap.fromAssetId, -Number(swap.fromAmount));
		addBalance(balances, swap.toBucketId, swap.toAssetId, Number(swap.toAmount));
	}

	const bucketsById = new Map(bucketRows.map((bucket) => [bucket.id, bucket]));

	return {
		bucketGroups: bucketGroupRows,
		buckets: bucketRows.map((bucket) => ({
			...bucket,
			currency: getBucketCurrency(bucket, balances, assetsById)
		})),
		swaps: swapRows.map((swap) => {
			const fromAsset = assetsById.get(swap.fromAssetId);
			const toAsset = assetsById.get(swap.toAssetId);

			return {
				...swap,
				fromBucketName: bucketsById.get(swap.fromBucketId)?.name ?? 'Unknown bucket',
				toBucketName: bucketsById.get(swap.toBucketId)?.name ?? 'Unknown bucket',
				fromAssetLabel: fromAsset ? formatAsset(fromAsset.code, fromAsset.network) : 'Unknown asset',
				toAssetLabel: toAsset ? formatAsset(toAsset.code, toAsset.network) : 'Unknown asset'
			};
		})
	};
};
