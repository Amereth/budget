import { form, getRequestEvent } from '$app/server';
import { error, invalid } from '@sveltejs/kit';
import { type } from 'arktype';
import { eq, or, sql } from 'drizzle-orm';

import { db } from '$lib/server/db';
import { bucketSwaps, buckets, tx as transactions, txCategories } from '$lib/server/db/schema';
import { dateSchema, decimalAmountSchema } from '$lib/server/validation/budget';
import {
	type AssetBalanceMap,
	addAssetBalance,
	formatAmount,
	getPreferredAssetId,
	negatedAmount
} from '$lib/amount';

type MaybeArray<T> = T | T[];

type BucketRecord = {
	id: number;
	assetId: number | null;
};

type BucketCurrency = {
	assetId: number;
	amount: string;
};

type CreateSpendingsFormResult = {
	success: true;
	count: number;
	txIds: number[];
};

const scalarFormValueSchema = 'string | number';
const scalarFormListSchema = '(string | number) | (string | number)[]';
const stringFormListSchema = 'string | string[]';

const createSpendingsFormSchema = type({
	bucketId: scalarFormValueSchema,
	amount: scalarFormListSchema,
	'category?': stringFormListSchema,
	'description?': stringFormListSchema,
	'occurredOn?': stringFormListSchema
});

const spendingRowSchema = type({
	amount: decimalAmountSchema,
	'categoryName?': 'string >= 1',
	'description?': 'string >= 1',
	'occurredOn?': dateSchema
});

function requireUser() {
	const { locals } = getRequestEvent();

	if (!locals.user) {
		error(401, 'Unauthorized');
	}
}

function getAll<T>(value: MaybeArray<T> | undefined) {
	return Array.isArray(value) ? value : value === undefined ? [] : [value];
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
	const balances: AssetBalanceMap = new Map();

	for (const transaction of db
		.select({
			assetId: transactions.assetId,
			kind: transactions.kind,
			amount: transactions.amount
		})
		.from(transactions)
		.where(eq(transactions.bucketId, bucket.id))
		.all()) {
		addAssetBalance(
			balances,
			transaction.assetId,
			transaction.kind === 'income' ? transaction.amount : negatedAmount(transaction.amount)
		);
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
			addAssetBalance(balances, swap.fromAssetId, negatedAmount(swap.fromAmount));
		}

		if (swap.toBucketId === bucket.id) {
			addAssetBalance(balances, swap.toAssetId, swap.toAmount);
		}
	}

	const assetId = getPreferredAssetId(balances, bucket.assetId);

	return assetId ? { assetId, amount: formatAmount(balances.get(assetId) ?? '0') } : null;
}

export const createSpendings = form(
	createSpendingsFormSchema,
	(data, issue): CreateSpendingsFormResult => {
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
			invalid(issue.bucketId('Selected bucket has no currency to spend.'));
		}

		const amounts = getAll(data.amount);
		const categories = getAll(data.category);
		const descriptions = getAll(data.description);
		const occurredOnValues = getAll(data.occurredOn);

		if (amounts.length === 0) {
			invalid('Add at least one spending.');
		}

		const spendings = amounts.map((amount, index) => {
			const categoryName = normalizeOptionalText(String(categories[index] ?? ''));
			const description = normalizeOptionalText(String(descriptions[index] ?? ''));
			const occurredOn = normalizeOptionalText(String(occurredOnValues[index] ?? ''));
			const values: {
				amount: string;
				categoryName?: string;
				description?: string;
				occurredOn?: string;
			} = {
				amount: String(amount ?? '').trim()
			};

			if (categoryName) {
				values.categoryName = categoryName;
			}

			if (description) {
				values.description = description;
			}

			if (occurredOn) {
				values.occurredOn = occurredOn;
			}

			const validation = spendingRowSchema(values);

			if (validation instanceof type.errors) {
				invalid(`Spending ${index + 1}: ${validation.summary}`);
			}

			return validation;
		});

		const txIds = db.transaction((transactionDb) => {
			const categoryIdsByKey = new Map<string, number>();

			return spendings.map((spending) => {
				let categoryId: number | null = null;

				if (spending.categoryName) {
					const categoryKey = spending.categoryName.toLowerCase();
					categoryId = categoryIdsByKey.get(categoryKey) ?? null;

					if (!categoryId) {
						const existingCategory = transactionDb
							.select({ id: txCategories.id })
							.from(txCategories)
							.where(sql`lower(${txCategories.name}) = ${categoryKey}`)
							.get();

						categoryId = existingCategory?.id ?? null;

						if (!categoryId) {
							categoryId = transactionDb
								.insert(txCategories)
								.values({
									name: spending.categoryName,
									kind: 'expense'
								})
								.returning({ id: txCategories.id })
								.get().id;
						}

						categoryIdsByKey.set(categoryKey, categoryId);
					}
				}

				return transactionDb
					.insert(transactions)
					.values({
						kind: 'expense',
						bucketId,
						assetId: currency.assetId,
						categoryId,
						amount: spending.amount,
						description: spending.description ?? null,
						occurredOn: spending.occurredOn ?? null
					})
					.returning({ id: transactions.id })
					.get().id;
			});
		});

		return {
			success: true,
			count: txIds.length,
			txIds
		};
	}
);
