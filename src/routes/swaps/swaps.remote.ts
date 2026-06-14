import { form, getRequestEvent } from '$app/server';
import { error, invalid } from '@sveltejs/kit';
import { type } from 'arktype';
import { and, eq, isNull, or } from 'drizzle-orm';

import { db } from '$lib/server/db';
import { assets, bucketSwaps, buckets, tx } from '$lib/server/db/schema';
import { createBucketSwapSchema } from '$lib/server/validation/budget';

const scalarFormValueSchema = 'string | number';

const createSwapFormSchema = type({
	fromBucketId: scalarFormValueSchema,
	fromAssetId: scalarFormValueSchema,
	fromAmount: scalarFormValueSchema,
	toBucketId: scalarFormValueSchema,
	toAssetId: scalarFormValueSchema,
	'toAssetCode?': 'string',
	toAmount: scalarFormValueSchema,
	description: 'string',
	occurredOn: 'string'
});

type BucketRecord = {
	id: number;
	assetId: number | null;
};

type BucketCurrency = {
	assetId: number;
	amount: number;
};

type SwapFormResult = {
	success: true;
	swapId: number;
};

function requireUser() {
	const { locals } = getRequestEvent();

	if (!locals.user) {
		error(401, 'Unauthorized');
	}
}

function getToday() {
	return new Date().toISOString().slice(0, 10);
}

function parseEntityId(value: string | number) {
	return Number(String(value).trim());
}

function getAsset(id: number) {
	return db.select({ id: assets.id }).from(assets).where(eq(assets.id, id)).get();
}

function getBucket(id: number) {
	return db.select({ id: buckets.id, assetId: buckets.assetId }).from(buckets).where(eq(buckets.id, id)).get();
}

function addBalance(balances: Map<number, number>, assetId: number, amount: number) {
	balances.set(assetId, (balances.get(assetId) ?? 0) + amount);
}

function getBucketCurrency(bucket: BucketRecord): BucketCurrency | null {
	const balances = new Map<number, number>();

	for (const transaction of db
		.select({
			assetId: tx.assetId,
			kind: tx.kind,
			amount: tx.amount
		})
		.from(tx)
		.where(eq(tx.bucketId, bucket.id))
		.all()) {
		const direction = transaction.kind === 'income' ? 1 : -1;
		addBalance(balances, transaction.assetId, Number(transaction.amount) * direction);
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
		.where(or(eq(bucketSwaps.fromBucketId, bucket.id), eq(bucketSwaps.toBucketId, bucket.id)))
		.all()) {
		if (swap.fromBucketId === bucket.id) {
			addBalance(balances, swap.fromAssetId, -Number(swap.fromAmount));
		}

		if (swap.toBucketId === bucket.id) {
			addBalance(balances, swap.toAssetId, Number(swap.toAmount));
		}
	}

	const assetId = bucket.assetId ?? balances.keys().next().value;

	return assetId ? { assetId, amount: balances.get(assetId) ?? 0 } : null;
}

function resolveExistingAsset(assetIdValue: string | number, emptyMessage: string, missingMessage: string) {
	const assetId = parseEntityId(assetIdValue);

	if (!Number.isInteger(assetId) || assetId <= 0) {
		invalid(emptyMessage);
	}

	if (!getAsset(assetId)) {
		invalid(missingMessage);
	}

	return assetId;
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

function resolveDestinationAsset(
	existingCurrency: BucketCurrency | null,
	assetIdValue: string | number,
	assetCodeValue: string | undefined
) {
	const assetCode = String(assetCodeValue ?? '').trim();

	if (existingCurrency) {
		if (assetCode) {
			invalid('Destination bucket already has a currency.');
		}

		const assetId = parseEntityId(assetIdValue);

		if (assetId !== existingCurrency.assetId) {
			invalid('Destination currency does not match bucket currency.');
		}

		return existingCurrency.assetId;
	}

	if (!assetCode) {
		invalid('Enter a destination currency.');
	}

	const assetId = getOrCreateAsset(assetCode);

	if (!assetId) {
		error(500, `Could not prepare ${assetCode} asset.`);
	}

	return assetId;
}

export const createSwap = form(createSwapFormSchema, (data, issue): SwapFormResult => {
	requireUser();

	const fromBucketId = parseEntityId(data.fromBucketId);
	const toBucketId = parseEntityId(data.toBucketId);
	const fromBucket = getBucket(fromBucketId);
	const toBucket = getBucket(toBucketId);

	if (!fromBucket) {
		invalid(issue.fromBucketId('Source bucket was not found.'));
	}

	if (!toBucket) {
		invalid(issue.toBucketId('Destination bucket was not found.'));
	}

	if (fromBucket.id === toBucket.id) {
		invalid(issue.toBucketId('Choose a different destination bucket.'));
	}

	const fromCurrency = getBucketCurrency(fromBucket);
	const toCurrency = getBucketCurrency(toBucket);

	if (!fromCurrency) {
		invalid(issue.fromAssetId('Source bucket has no currency to send.'));
	}

	const fromAssetId = resolveExistingAsset(
		data.fromAssetId,
		'Choose a source currency.',
		'Source currency was not found.'
	);

	if (fromAssetId !== fromCurrency.assetId) {
		invalid(issue.fromAssetId('Source currency does not match bucket currency.'));
	}

	const toAssetId = resolveDestinationAsset(toCurrency, data.toAssetId, data.toAssetCode);
	const shouldSetToBucketAsset = !toCurrency;
	const values = {
		fromBucketId,
		fromAssetId,
		fromAmount: String(data.fromAmount ?? '').trim(),
		toBucketId,
		toAssetId,
		toAmount: String(data.toAmount ?? '').trim(),
		description: String(data.description ?? '').trim(),
		occurredOn: String(data.occurredOn ?? '').trim() || getToday()
	};
	const validation = createBucketSwapSchema(values);

	if (validation instanceof type.errors) {
		invalid(validation.summary);
	}

	if (shouldSetToBucketAsset) {
		db.update(buckets).set({ assetId: validation.toAssetId }).where(eq(buckets.id, validation.toBucketId)).run();
	}

	const result = db
		.insert(bucketSwaps)
		.values({
			fromBucketId: validation.fromBucketId,
			fromAssetId: validation.fromAssetId,
			fromAmount: validation.fromAmount,
			toBucketId: validation.toBucketId,
			toAssetId: validation.toAssetId,
			toAmount: validation.toAmount,
			description: validation.description,
			occurredOn: validation.occurredOn
		})
		.returning({ id: bucketSwaps.id })
		.get();

	return {
		success: true,
		swapId: result.id
	};
});
