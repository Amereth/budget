import { asc, desc, eq } from 'drizzle-orm';

import { db } from '$lib/server/db';
import { assets, bucketGroups, buckets, tx, txCategories, user as users } from '$lib/server/db/schema';
import { type BucketBalanceMap, formatAmount, getPreferredAssetId } from '$lib/amount';
import { getBucketBalances } from '$lib/server/bucket-balances';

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
	const balances = getBucketBalances();

	return {
		bucketGroups: bucketGroupRows,
		buckets: bucketRows.map((bucket) => ({
			...bucket,
			owner: bucket.ownerId === null ? null : (usersById.get(bucket.ownerId) ?? null),
			currency: getBucketCurrency(bucket, balances, assetsById)
		})),
		categories: db
			.select({
				id: txCategories.id,
				name: txCategories.name,
				kind: txCategories.kind
			})
			.from(txCategories)
			.orderBy(asc(txCategories.name))
			.all(),
		spendings: db
			.select({
				id: tx.id,
				bucketId: tx.bucketId,
				amount: tx.amount,
				description: tx.description,
				occurredOn: tx.occurredOn,
				createdAt: tx.createdAt,
				categoryName: txCategories.name,
				assetCode: assets.code,
				assetNetwork: assets.network
			})
			.from(tx)
			.leftJoin(txCategories, eq(tx.categoryId, txCategories.id))
			.leftJoin(assets, eq(tx.assetId, assets.id))
			.where(eq(tx.kind, 'expense'))
			.orderBy(desc(tx.occurredOn), desc(tx.createdAt))
			.all()
	};
};
