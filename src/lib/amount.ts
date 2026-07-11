import BigNumber from 'bignumber.js';

BigNumber.config({
	DECIMAL_PLACES: 80,
	EXPONENTIAL_AT: 1_000_000
});

export { BigNumber };

export type Amount = BigNumber;
export type AmountValue = string | BigNumber;
export type AssetBalanceMap = Map<number, Amount>;
export type BucketBalanceMap = Map<number, AssetBalanceMap>;

export function toAmount(value: AmountValue) {
	return BigNumber.isBigNumber(value) ? value : new BigNumber(value);
}

export function formatAmount(value: AmountValue) {
	return toAmount(value).toFixed();
}

export function plusAmount(first: AmountValue, second: AmountValue) {
	return toAmount(first).plus(toAmount(second));
}

export function minusAmount(first: AmountValue, second: AmountValue) {
	return toAmount(first).minus(toAmount(second));
}

export function negatedAmount(value: AmountValue) {
	return toAmount(value).negated();
}

export function absAmount(value: AmountValue) {
	return toAmount(value).abs();
}

export function isZeroAmount(value: AmountValue) {
	return toAmount(value).isZero();
}

export function isNegativeAmount(value: AmountValue) {
	return toAmount(value).isNegative() && !isZeroAmount(value);
}

export function compareAbsAmount(first: AmountValue, second: AmountValue) {
	return absAmount(first).comparedTo(absAmount(second)) ?? 0;
}

export function addAssetBalance(balances: AssetBalanceMap, assetId: number, amount: AmountValue) {
	balances.set(assetId, plusAmount(balances.get(assetId) ?? '0', amount));
}

export function addBucketBalance(
	balances: BucketBalanceMap,
	bucketId: number,
	assetId: number,
	amount: AmountValue
) {
	const bucketBalances = balances.get(bucketId) ?? new Map<number, Amount>();
	addAssetBalance(bucketBalances, assetId, amount);
	balances.set(bucketId, bucketBalances);
}

export function getPreferredAssetId(
	balances: AssetBalanceMap | undefined,
	configuredAssetId: number | null
) {
	const configuredAmount =
		configuredAssetId === null ? toAmount('0') : (balances?.get(configuredAssetId) ?? toAmount('0'));
	let preferredAssetId = configuredAssetId;
	let preferredAmount = configuredAmount;

	for (const [candidateAssetId, amount] of balances ?? []) {
		if (compareAbsAmount(amount, preferredAmount) > 0) {
			preferredAssetId = candidateAssetId;
			preferredAmount = amount;
		}
	}

	return preferredAssetId;
}
