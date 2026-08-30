import { describe, expect, test } from 'bun:test';

import { getMaximumMileage, getMileageBounds } from './refuel';

describe('refuel mileage helpers', () => {
	test('finds the maximum mileage using exact decimal comparisons', () => {
		expect(getMaximumMileage(['999.9', '1000.01', '1000'])).toBe('1000.01');
	});

	test('finds chronological mileage bounds while excluding the edited row', () => {
		const rows = [
			{ id: 3, occurredAt: '2026-03-03T10:00', mileage: '300' },
			{ id: 1, occurredAt: '2026-03-01T10:00', mileage: '100' },
			{ id: 2, occurredAt: '2026-03-02T10:00', mileage: '200' }
		];

		expect(getMileageBounds(rows, '2026-03-02T12:00', 2)).toEqual({
			minimum: '100',
			maximum: '300'
		});
	});

	test('uses ids to order entries with the same timestamp', () => {
		const rows = [
			{ id: 1, occurredAt: '2026-03-01T10:00', mileage: '100' },
			{ id: 2, occurredAt: '2026-03-01T10:00', mileage: '110' },
			{ id: 3, occurredAt: '2026-03-01T10:00', mileage: '120' }
		];

		expect(getMileageBounds(rows, '2026-03-01T10:00', 2)).toEqual({
			minimum: '100',
			maximum: '120'
		});
	});
});
