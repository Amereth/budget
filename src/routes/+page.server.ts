import { type } from 'arktype';
import { fail } from '@sveltejs/kit';
import { asc, eq } from 'drizzle-orm';

import { db } from '$lib/server/db';
import { assets, bucketTransfers, buckets, tx } from '$lib/server/db/schema';
import { createBucketSchema } from '$lib/server/validation/budget';

import type { Actions, PageServerLoad } from './$types';

const bucketKinds = ['card', 'cash', 'bank', 'crypto_wallet', 'exchange', 'savings', 'other'] as const;

type BucketKind = (typeof bucketKinds)[number];

type BucketFormValues = {
	name: string;
	kind: BucketKind;
};

type BucketBalance = {
	amount: number;
	assetCode: string;
	assetNetwork: string | null;
};

function isBucketKind(value: string): value is BucketKind {
	return bucketKinds.includes(value as BucketKind);
}

function isBucketBalance(balance: BucketBalance | null): balance is BucketBalance {
	return balance !== null && Math.abs(balance.amount) > Number.EPSILON;
}

function validateBucketForm(formData: FormData) {
	const values: BucketFormValues = {
		name: String(formData.get('name') ?? '').trim(),
		kind: isBucketKind(String(formData.get('kind') ?? '')) ? String(formData.get('kind')) as BucketKind : 'other'
	};
	const validation = createBucketSchema(values);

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
	const bucketRows = db
		.select({
			id: buckets.id,
			name: buckets.name,
			kind: buckets.kind,
			createdAt: buckets.createdAt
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
	}

	return {
		buckets: bucketRows.map((bucket) => ({
			...bucket,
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
	createBucket: async ({ request }) => {
		const formData = await request.formData();
		const validation = validateBucketForm(formData);

		if (!validation.success) {
			return fail(400, {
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
				error: 'A bucket with this name already exists.',
				values: validation.values
			});
		}

		db.insert(buckets).values(validation.data).run();

		return {
			success: true,
			values: {
				name: '',
				kind: validation.data.kind
			}
		};
	}
};
