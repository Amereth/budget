import { eq, or } from 'drizzle-orm';

import {
	type AssetBalanceMap,
	type BucketBalanceMap,
	addAssetBalance,
	addBucketBalance,
	negatedAmount
} from '$lib/amount';
import { db } from '$lib/server/db';
import { bucketSwaps, corrections, tx } from '$lib/server/db/schema';

export function getBucketBalances(): BucketBalanceMap {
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
	}

	return balances;
}

export function getBucketAssetBalances(bucketId: number): AssetBalanceMap {
	const balances: AssetBalanceMap = new Map();

	for (const transaction of db
		.select({
			assetId: tx.assetId,
			kind: tx.kind,
			amount: tx.amount
		})
		.from(tx)
		.where(eq(tx.bucketId, bucketId))
		.all()) {
		addAssetBalance(
			balances,
			transaction.assetId,
			transaction.kind === 'income' ? transaction.amount : negatedAmount(transaction.amount)
		);
	}

	for (const correction of db
		.select({
			assetId: corrections.assetId,
			amount: corrections.amount
		})
		.from(corrections)
		.where(eq(corrections.bucketId, bucketId))
		.all()) {
		addAssetBalance(balances, correction.assetId, correction.amount);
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
		.where(or(eq(bucketSwaps.fromBucketId, bucketId), eq(bucketSwaps.toBucketId, bucketId)))
		.all()) {
		if (swap.fromBucketId === bucketId) {
			addAssetBalance(balances, swap.fromAssetId, negatedAmount(swap.fromAmount));
		}

		if (swap.toBucketId === bucketId) {
			addAssetBalance(balances, swap.toAssetId, swap.toAmount);
		}
	}

	return balances;
}
