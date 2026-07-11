import { describe, expect, test } from 'bun:test';

import {
	absAmount,
	compareAbsAmount,
	formatAmount,
	isNegativeAmount,
	isZeroAmount,
	minusAmount,
	negatedAmount,
	plusAmount,
	toAmount
} from './amount';

describe('amount helpers', () => {
	test('adds decimal amounts exactly', () => {
		expect(formatAmount(plusAmount('0.1', '0.2'))).toBe('0.3');
	});

	test('subtracts small crypto denominations exactly', () => {
		expect(formatAmount(plusAmount('0.05954768', negatedAmount('0.00000001')))).toBe('0.05954767');
	});

	test('calculates positive and negative balance corrections exactly', () => {
		expect(formatAmount(minusAmount('125.25', '100'))).toBe('25.25');
		expect(formatAmount(minusAmount('80', '100'))).toBe('-20');
		expect(formatAmount(minusAmount('-5.5', '-10'))).toBe('4.5');
	});

	test('formats absolute amounts without exponential notation', () => {
		expect(formatAmount(absAmount('-0.000000000000000000000000000001'))).toBe(
			'0.000000000000000000000000000001'
		);
	});

	test('compares absolute values exactly', () => {
		expect(compareAbsAmount('-0.05954768', '0.05954767')).toBe(1);
		expect(compareAbsAmount('-0.05954768', '0.05954768')).toBe(0);
		expect(compareAbsAmount('-0.05954767', '0.05954768')).toBe(-1);
	});

	test('detects sign and zero without coercing through number', () => {
		expect(isZeroAmount('0.0000')).toBe(true);
		expect(isNegativeAmount('-0.0000')).toBe(false);
		expect(isNegativeAmount('-0.00000001')).toBe(true);
	});

	test('does not emit scientific notation for large decimals', () => {
		const amount = toAmount('123456789012345678901234567890.12345678');
		expect(formatAmount(amount)).toBe('123456789012345678901234567890.12345678');
	});
});
