import { type } from 'arktype';
import { fail } from '@sveltejs/kit';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';

import { db } from '$lib/server/db';
import { assets, buckets, tx, txCategories } from '$lib/server/db/schema';
import { createTxSchema } from '$lib/server/validation/budget';
import { validateTransactionForm } from '$lib/server/validation/transaction';

import type { Actions, PageServerLoad } from './$types';

const today = () => new Date().toISOString().slice(0, 10);

function getOrCreateBucket(name: string, kind: 'card' | 'cash' | 'bank' | 'crypto_wallet' | 'exchange' | 'savings' | 'other') {
	const existing = db.select({ id: buckets.id }).from(buckets).where(eq(buckets.name, name)).get();

	if (existing) {
		return existing.id;
	}

	db.insert(buckets).values({ name, kind }).run();

	return db.select({ id: buckets.id }).from(buckets).where(eq(buckets.name, name)).get()?.id;
}

function getOrCreateAsset(input: {
	code: string;
	kind: 'fiat' | 'crypto' | 'other';
	network: string | null;
	decimals: number;
}) {
	const networkFilter = input.network === null ? isNull(assets.network) : eq(assets.network, input.network);
	const existing = db
		.select({ id: assets.id })
		.from(assets)
		.where(and(eq(assets.code, input.code), networkFilter))
		.get();

	if (existing) {
		return existing.id;
	}

	db.insert(assets).values(input).run();

	return db
		.select({ id: assets.id })
		.from(assets)
		.where(and(eq(assets.code, input.code), networkFilter))
		.get()?.id;
}

function getOrCreateTxCategory(name: string) {
	const existing = db
		.select({ id: txCategories.id })
		.from(txCategories)
		.where(eq(txCategories.name, name))
		.get();

	if (existing) {
		return existing.id;
	}

	db.insert(txCategories).values({ name, kind: 'both' }).run();

	return db
		.select({ id: txCategories.id })
		.from(txCategories)
		.where(eq(txCategories.name, name))
		.get()?.id;
}

export const load: PageServerLoad = () => {
	const recentTx = db
		.select({
			id: tx.id,
			description: tx.description,
			category: txCategories.name,
			kind: tx.kind,
			amount: tx.amount,
			occurredOn: tx.occurredOn,
			bucket: buckets.name,
			asset: assets.code
		})
		.from(tx)
		.innerJoin(buckets, eq(tx.bucketId, buckets.id))
		.innerJoin(assets, eq(tx.assetId, assets.id))
		.leftJoin(txCategories, eq(tx.categoryId, txCategories.id))
		.orderBy(desc(tx.occurredOn), desc(tx.id))
		.limit(25)
		.all();

	const totals = db
		.select({
			incomeAmount: sql<number>`coalesce(sum(case when ${tx.kind} = 'income' then cast(${tx.amount} as real) else 0 end), 0)`,
			expenseAmount: sql<number>`coalesce(sum(case when ${tx.kind} = 'expense' then cast(${tx.amount} as real) else 0 end), 0)`
		})
		.from(tx)
		.get();

	return {
		today: today(),
		transactions: recentTx,
		totals: {
			incomeAmount: totals?.incomeAmount ?? 0,
			expenseAmount: totals?.expenseAmount ?? 0
		}
	};
};

export const actions: Actions = {
	create: async ({ request }) => {
		const formData = await request.formData();
		const validation = validateTransactionForm(formData);

		if (!validation.success) {
			return fail(400, {
				error: validation.error,
				values: validation.values
			});
		}

		const bucketId = getOrCreateBucket('Card', 'card');
		const assetId = getOrCreateAsset({ code: 'USD', kind: 'fiat', network: null, decimals: 2 });
		const categoryId = getOrCreateTxCategory(validation.data.category);

		if (!bucketId || !assetId || !categoryId) {
			return fail(500, {
				error: 'Could not prepare default budget records.',
				values: validation.values
			});
		}

		const txValidation = createTxSchema({
			description: validation.data.description,
			kind: validation.data.kind,
			bucketId,
			assetId,
			categoryId,
			amount: validation.data.amount,
			occurredOn: validation.data.occurredOn
		});

		if (txValidation instanceof type.errors) {
			return fail(400, {
				error: txValidation.summary,
				values: validation.values
			});
		}

		db.insert(tx).values(txValidation).run();

		return { success: true };
	}
};
