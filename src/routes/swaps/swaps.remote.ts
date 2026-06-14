import { form, getRequestEvent } from '$app/server';
import { error, invalid } from '@sveltejs/kit';
import { type } from 'arktype';
import { and, eq, isNull } from 'drizzle-orm';

import { db } from '$lib/server/db';
import { assets, bucketSwaps, buckets } from '$lib/server/db/schema';
import { createBucketSwapSchema } from '$lib/server/validation/budget';

const scalarFormValueSchema = 'string | number';

const createSwapFormSchema = type({
	fromBucketId: scalarFormValueSchema,
	fromAssetId: scalarFormValueSchema,
	fromAssetCode: 'string',
	fromAmount: scalarFormValueSchema,
	toBucketId: scalarFormValueSchema,
	toAssetId: scalarFormValueSchema,
	toAssetCode: 'string',
	toAmount: scalarFormValueSchema,
	description: 'string',
	occurredOn: 'string'
});

type AssetInput = {
	assetId: string | number;
	assetCode: string;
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

function getBucket(id: number) {
	return db.select({ id: buckets.id }).from(buckets).where(eq(buckets.id, id)).get();
}

function getAsset(id: number) {
	return db.select({ id: assets.id }).from(assets).where(eq(assets.id, id)).get();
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

function resolveAsset(input: AssetInput, emptyMessage: string, missingMessage: string) {
	const assetCode = input.assetCode.trim();

	if (assetCode) {
		const assetId = getOrCreateAsset(assetCode);

		if (!assetId) {
			error(500, `Could not prepare ${assetCode} asset.`);
		}

		return assetId;
	}

	const assetId = parseEntityId(input.assetId);

	if (!Number.isInteger(assetId) || assetId <= 0) {
		invalid(emptyMessage);
	}

	if (!getAsset(assetId)) {
		invalid(missingMessage);
	}

	return assetId;
}

export const createSwap = form(createSwapFormSchema, (data, issue): SwapFormResult => {
	requireUser();

	const fromAssetId = resolveAsset(
		{
			assetId: data.fromAssetId,
			assetCode: data.fromAssetCode
		},
		'Choose a source currency or enter a new one.',
		'Source currency was not found.'
	);
	const toAssetId = resolveAsset(
		{
			assetId: data.toAssetId,
			assetCode: data.toAssetCode
		},
		'Choose a destination currency or enter a new one.',
		'Destination currency was not found.'
	);
	const values = {
		fromBucketId: parseEntityId(data.fromBucketId),
		fromAssetId,
		fromAmount: String(data.fromAmount ?? '').trim(),
		toBucketId: parseEntityId(data.toBucketId),
		toAssetId,
		toAmount: String(data.toAmount ?? '').trim(),
		description: String(data.description ?? '').trim(),
		occurredOn: String(data.occurredOn ?? '').trim() || getToday()
	};
	const validation = createBucketSwapSchema(values);

	if (validation instanceof type.errors) {
		invalid(validation.summary);
	}

	if (!getBucket(validation.fromBucketId)) {
		invalid(issue.fromBucketId('Source bucket was not found.'));
	}

	if (!getBucket(validation.toBucketId)) {
		invalid(issue.toBucketId('Destination bucket was not found.'));
	}

	if (validation.fromBucketId === validation.toBucketId) {
		invalid(issue.toBucketId('Choose a different destination bucket.'));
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
