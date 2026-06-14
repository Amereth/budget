import { asc, desc } from 'drizzle-orm';

import { db } from '$lib/server/db';
import { assets, bucketSwaps, buckets, tx } from '$lib/server/db/schema';

import type { PageServerLoad } from './$types';

type BucketCurrency = {
	assetId: number;
	assetCode: string;
	assetNetwork: string | null;
	amount: number;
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

function isBucketCurrency(currency: BucketCurrency | null): currency is BucketCurrency {
	return currency !== null && Math.abs(currency.amount) > Number.EPSILON;
}

function formatAsset(code: string, network: string | null) {
	return network ? `${code} ${network}` : code;
}

export const load: PageServerLoad = () => {
	const bucketRows = db
		.select({
			id: buckets.id,
			name: buckets.name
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
		buckets: bucketRows.map((bucket) => ({
			...bucket,
			currencies: [...(balances.get(bucket.id)?.entries() ?? [])]
				.map(([assetId, amount]) => {
					const asset = assetsById.get(assetId);

					return asset
						? {
								assetId,
								assetCode: asset.code,
								assetNetwork: asset.network,
								amount
							}
						: null;
				})
				.filter(isBucketCurrency)
				.sort((a, b) => a.assetCode.localeCompare(b.assetCode))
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
