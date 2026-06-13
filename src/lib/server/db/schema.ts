import { sql } from 'drizzle-orm';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const transactions = sqliteTable('transactions', {
	id: integer('id').primaryKey({ autoIncrement: true }),
	description: text('description').notNull(),
	category: text('category').notNull().default('General'),
	kind: text('kind', { enum: ['income', 'expense'] }).notNull(),
	amountCents: integer('amount_cents').notNull(),
	occurredOn: text('occurred_on')
		.notNull()
		.default(sql`(date('now'))`),
	createdAt: text('created_at')
		.notNull()
		.default(sql`(datetime('now'))`)
});

export type Transaction = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;
