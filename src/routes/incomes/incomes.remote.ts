import { form, getRequestEvent } from '$app/server';
import { error, invalid } from '@sveltejs/kit';
import { type } from 'arktype';
import { eq, or } from 'drizzle-orm';

import { db } from '$lib/server/db';
import { bucketSwaps, buckets, tx as transactions } from '$lib/server/db/schema';
import { dateSchema, decimalAmountSchema } from '$lib/server/validation/budget';

type BucketRecord = {
	id: number;
	assetId: number | null;
};

type BucketCurrency = {
	assetId: number;
	amount: number;
};

type CreateIncomeFormResult = {
	success: true;
	txId: number;
};

const scalarFormValueSchema = 'string | number';

const createIncomeFormSchema = type({
	bucketId: scalarFormValueSchema,
	amount: scalarFormValueSchema,
	description: 'string',
	occurredOn: 'string'
});

const incomeSchema = type({
	amount: decimalAmountSchema,
	'description?': 'string >= 1',
	occurredOn: dateSchema
});

function requireUser() {
	const { locals } = getRequestEvent();

	if (!locals.user) {
		error(401, 'Unauthorized');
	}
}

function parseEntityId(value: string | number) {
	return Number(String(value).trim());
}

function normalizeOptionalText(value: string) {
	const trimmedValue = value.trim();

	return trimmedValue === '' ? undefined : trimmedValue;
}

function addBalance(balances: Map<number, number>, assetId: number, amount: number) {
	balances.set(assetId, (balances.get(assetId) ?? 0) + amount);
}

function getPreferredAssetId(balances: Map<number, number>, assetId: number | null) {
	const configuredAmount = assetId === null ? 0 : (balances.get(assetId) ?? 0);
	let preferredAssetId = assetId;
	let preferredAmount = Math.abs(configuredAmount);

	for (const [candidateAssetId, amount] of balances) {
		const absoluteAmount = Math.abs(amount);

		if (absoluteAmount > preferredAmount) {
			preferredAssetId = candidateAssetId;
			preferredAmount = absoluteAmount;
		}
	}

	return preferredAssetId;
}

function getBucket(id: number) {
	return db.select({ id: buckets.id, assetId: buckets.assetId }).from(buckets).where(eq(buckets.id, id)).get();
}

function getBucketCurrency(bucket: BucketRecord): BucketCurrency | null {
	const balances = new Map<number, number>();

	for (const transaction of db
		.select({
			assetId: transactions.assetId,
			kind: transactions.kind,
			amount: transactions.amount
		})
		.from(transactions)
		.where(eq(transactions.bucketId, bucket.id))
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

	const assetId = getPreferredAssetId(balances, bucket.assetId);

	return assetId ? { assetId, amount: balances.get(assetId) ?? 0 } : null;
}

export const createIncome = form(createIncomeFormSchema, (data, issue): CreateIncomeFormResult => {
	requireUser();

	const bucketId = parseEntityId(data.bucketId);

	if (!Number.isInteger(bucketId) || bucketId <= 0) {
		invalid(issue.bucketId('Choose a bucket.'));
	}

	const bucket = getBucket(bucketId);

	if (!bucket) {
		invalid(issue.bucketId('Bucket was not found.'));
	}

	const currency = getBucketCurrency(bucket);

	if (!currency) {
		invalid(issue.bucketId('Selected bucket has no currency to receive income.'));
	}

	const description = normalizeOptionalText(String(data.description ?? ''));
	const values: {
		amount: string;
		description?: string;
		occurredOn: string;
	} = {
		amount: String(data.amount ?? '').trim(),
		occurredOn: String(data.occurredOn ?? '').trim()
	};

	if (description) {
		values.description = description;
	}

	const validation = incomeSchema(values);

	if (validation instanceof type.errors) {
		invalid(validation.summary);
	}

	const result = db
		.insert(transactions)
		.values({
			kind: 'income',
			bucketId,
			assetId: currency.assetId,
			amount: validation.amount,
			description: validation.description ?? null,
			occurredOn: validation.occurredOn
		})
		.returning({ id: transactions.id })
		.get();

	return {
		success: true,
		txId: result.id
	};
});
