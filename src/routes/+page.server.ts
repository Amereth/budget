import { fail } from '@sveltejs/kit';
import { desc, sql } from 'drizzle-orm';

import { db } from '$lib/server/db';
import { transactions } from '$lib/server/db/schema';
import { validateTransactionForm } from '$lib/server/validation/transaction';

import type { Actions, PageServerLoad } from './$types';

const today = () => new Date().toISOString().slice(0, 10);

export const load: PageServerLoad = () => {
	const recentTransactions = db
		.select()
		.from(transactions)
		.orderBy(desc(transactions.occurredOn), desc(transactions.id))
		.limit(25)
		.all();

	const totals = db
		.select({
			incomeCents: sql<number>`coalesce(sum(case when ${transactions.kind} = 'income' then ${transactions.amountCents} else 0 end), 0)`,
			expenseCents: sql<number>`coalesce(sum(case when ${transactions.kind} = 'expense' then ${transactions.amountCents} else 0 end), 0)`
		})
		.from(transactions)
		.get();

	return {
		today: today(),
		transactions: recentTransactions,
		totals: {
			incomeCents: totals?.incomeCents ?? 0,
			expenseCents: totals?.expenseCents ?? 0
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

		db.insert(transactions)
			.values({
				description: validation.data.description,
				category: validation.data.category,
				kind: validation.data.kind,
				amountCents: Math.round(validation.data.amount * 100),
				occurredOn: validation.data.occurredOn
			})
			.run();

		return { success: true };
	}
};
