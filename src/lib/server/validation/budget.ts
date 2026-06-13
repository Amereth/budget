import { type } from 'arktype';

export const entityIdSchema = type('number.integer > 0');

export const dateSchema = type('string.date');

export const decimalAmountSchema = type(/^(?:0|[1-9]\d*)(?:\.\d+)?$/).narrow(
	(amount, ctx) => /[1-9]/.test(amount) || ctx.mustBe('a positive decimal amount')
);

export const signedDecimalAmountSchema = type(/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/);

export const bucketKindSchema = type(
	"'card' | 'cash' | 'bank' | 'crypto_wallet' | 'exchange' | 'savings' | 'other'"
);

export const assetKindSchema = type("'fiat' | 'crypto' | 'other'");

export const txCategoryKindSchema = type("'income' | 'expense' | 'both'");

export const txKindSchema = type("'income' | 'expense'");

export const createBucketSchema = type({
	name: 'string >= 1',
	kind: bucketKindSchema
});

export const createBucketWithBalanceSchema = type({
	name: 'string >= 1',
	kind: bucketKindSchema,
	initialBalance: signedDecimalAmountSchema,
	assetCode: 'string >= 1'
});

export const createAssetSchema = type({
	code: 'string >= 1',
	kind: assetKindSchema,
	'network?': 'string >= 1',
	decimals: 'number.integer >= 0'
});

export const createTxCategorySchema = type({
	name: 'string >= 1',
	kind: txCategoryKindSchema
});

export const createLabelSchema = type({
	name: 'string >= 1'
});

export const createTxSchema = type({
	kind: txKindSchema,
	bucketId: entityIdSchema,
	assetId: entityIdSchema,
	'categoryId?': entityIdSchema,
	amount: decimalAmountSchema,
	description: 'string >= 1',
	occurredOn: dateSchema
});

export const assignTxLabelSchema = type({
	txId: entityIdSchema,
	labelId: entityIdSchema
});

export const createBucketTransferSchema = type({
	fromBucketId: entityIdSchema,
	fromAssetId: entityIdSchema,
	fromAmount: decimalAmountSchema,
	toBucketId: entityIdSchema,
	toAssetId: entityIdSchema,
	toAmount: decimalAmountSchema,
	description: 'string >= 1',
	occurredOn: dateSchema
});

export const assignBucketTransferLabelSchema = type({
	bucketTransferId: entityIdSchema,
	labelId: entityIdSchema
});

export type CreateBucketInput = typeof createBucketSchema.infer;
export type CreateBucketWithBalanceInput = typeof createBucketWithBalanceSchema.infer;
export type CreateAssetInput = typeof createAssetSchema.infer;
export type CreateTxCategoryInput = typeof createTxCategorySchema.infer;
export type CreateLabelInput = typeof createLabelSchema.infer;
export type CreateTxInput = typeof createTxSchema.infer;
export type AssignTxLabelInput = typeof assignTxLabelSchema.infer;
export type CreateBucketTransferInput = typeof createBucketTransferSchema.infer;
export type AssignBucketTransferLabelInput = typeof assignBucketTransferLabelSchema.infer;
