import { form, getRequestEvent } from '$app/server';
import { error, invalid } from '@sveltejs/kit';
import { type } from 'arktype';
import { eq } from 'drizzle-orm';

import { db } from '$lib/server/db';
import { buckets, tx as transactions } from '$lib/server/db/schema';
import { dateSchema, decimalAmountSchema } from '$lib/server/validation/budget';
import { formatAmount, getPreferredAssetId } from '$lib/amount';
import { getBucketAssetBalances } from '$lib/server/bucket-balances';

type BucketRecord = {
	id: number;
	assetId: number | null;
};

type BucketCurrency = {
	assetId: number;
	amount: string;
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

function getBucket(id: number) {
	return db.select({ id: buckets.id, assetId: buckets.assetId }).from(buckets).where(eq(buckets.id, id)).get();
}

function getBucketCurrency(bucket: BucketRecord): BucketCurrency | null {
	const balances = getBucketAssetBalances(bucket.id);

	const assetId = getPreferredAssetId(balances, bucket.assetId);

	return assetId ? { assetId, amount: formatAmount(balances.get(assetId) ?? '0') } : null;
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
