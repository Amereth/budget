import { type } from 'arktype';

import { decimalAmountSchema, txKindSchema } from './budget';

export const transactionFormSchema = type({
	description: 'string >= 1',
	category: 'string >= 1',
	kind: txKindSchema,
	amount: decimalAmountSchema,
	occurredOn: 'string.date'
});

export type TransactionFormValues = {
	description: string;
	category: string;
	kind: string;
	amount: string;
	occurredOn: string;
};

export function getTransactionFormValues(formData: FormData): TransactionFormValues {
	return {
		description: String(formData.get('description') ?? '').trim(),
		category: String(formData.get('category') ?? '').trim() || 'General',
		kind: String(formData.get('kind') ?? 'expense'),
		amount: String(formData.get('amount') ?? '').trim(),
		occurredOn:
			String(formData.get('occurredOn') ?? '').trim() || new Date().toISOString().slice(0, 10)
	};
}

export function validateTransactionForm(formData: FormData) {
	const values = getTransactionFormValues(formData);
	const parsed = transactionFormSchema(values);

	if (parsed instanceof type.errors) {
		return {
			success: false as const,
			error: parsed.summary,
			values
		};
	}

	return {
		success: true as const,
		data: parsed,
		values
	};
}
