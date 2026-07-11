import { type } from 'arktype';

export const entityIdSchema = type('number.integer > 0');

export const nullableEntityIdSchema = type('number.integer > 0 | null');

export const nullableUserIdSchema = type('string >= 1 | null');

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
	name: 'string | null',
	kind: bucketKindSchema,
	groupId: nullableEntityIdSchema,
	ownerId: nullableUserIdSchema,
	tagIds: '(number.integer > 0)[]',
	newTagNames: '(string >= 1)[]'
});

export const createBucketWithBalanceSchema = type({
	name: 'string | null',
	kind: bucketKindSchema,
	initialBalance: signedDecimalAmountSchema,
	assetCode: 'string >= 1'
});

export const createBucketOpeningBalanceSchema = type({
	amount: signedDecimalAmountSchema,
	assetCode: 'string >= 1'
});

export const renameBucketSchema = type({
	id: entityIdSchema,
	name: 'string | null'
});

export const updateBucketSchema = type({
	id: entityIdSchema,
	name: 'string | null',
	ownerId: nullableUserIdSchema,
	tagIds: '(number.integer > 0)[]',
	balance: signedDecimalAmountSchema
});

export const deleteBucketSchema = type({
	id: entityIdSchema
});

export const createBucketGroupSchema = type({
	name: 'string >= 1',
	'parentGroupId?': entityIdSchema
});

export const createBucketTagSchema = type({
	name: 'string >= 1'
});

export const updateBucketTagSchema = type({
	id: entityIdSchema,
	name: 'string >= 1'
});

export const deleteBucketTagSchema = type({
	id: entityIdSchema
});

export const updateSettingsSchema = type({
	name: 'string >= 1',
	color: /^#[0-9A-F]{6}$/
});

export const setBucketGroupSchema = type({
	bucketId: entityIdSchema,
	groupId: nullableEntityIdSchema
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
	'description?': 'string >= 1',
	'occurredOn?': dateSchema
});

export const assignTxLabelSchema = type({
	txId: entityIdSchema,
	labelId: entityIdSchema
});

export const createBucketSwapSchema = type({
	fromBucketId: entityIdSchema,
	fromAssetId: entityIdSchema,
	fromAmount: decimalAmountSchema,
	toBucketId: entityIdSchema,
	toAssetId: entityIdSchema,
	toAmount: decimalAmountSchema,
	description: 'string',
	occurredOn: dateSchema
});

export const assignBucketSwapLabelSchema = type({
	bucketSwapId: entityIdSchema,
	labelId: entityIdSchema
});

export type CreateBucketInput = typeof createBucketSchema.infer;
export type CreateBucketWithBalanceInput = typeof createBucketWithBalanceSchema.infer;
export type CreateBucketOpeningBalanceInput = typeof createBucketOpeningBalanceSchema.infer;
export type RenameBucketInput = typeof renameBucketSchema.infer;
export type UpdateBucketInput = typeof updateBucketSchema.infer;
export type DeleteBucketInput = typeof deleteBucketSchema.infer;
export type CreateBucketGroupInput = typeof createBucketGroupSchema.infer;
export type CreateBucketTagInput = typeof createBucketTagSchema.infer;
export type UpdateBucketTagInput = typeof updateBucketTagSchema.infer;
export type DeleteBucketTagInput = typeof deleteBucketTagSchema.infer;
export type UpdateSettingsInput = typeof updateSettingsSchema.infer;
export type SetBucketGroupInput = typeof setBucketGroupSchema.infer;
export type CreateAssetInput = typeof createAssetSchema.infer;
export type CreateTxCategoryInput = typeof createTxCategorySchema.infer;
export type CreateLabelInput = typeof createLabelSchema.infer;
export type CreateTxInput = typeof createTxSchema.infer;
export type AssignTxLabelInput = typeof assignTxLabelSchema.infer;
export type CreateBucketSwapInput = typeof createBucketSwapSchema.infer;
export type AssignBucketSwapLabelInput = typeof assignBucketSwapLabelSchema.infer;
