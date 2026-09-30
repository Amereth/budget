import { describe, expect, test } from 'bun:test';

import { getMileageBounds, withRefuelStatistics } from './refuel';

describe('refuel mileage helpers', () => {
	const history = [
		{ id: 1, occurredAt: '2026-03-03T10:00', mileage: '300.25' },
		{ id: 2, occurredAt: '2026-03-01T10:00', mileage: '100.01' }
	];

	test('bounds a historical insertion by the surrounding dates, not ids', () => {
		expect(getMileageBounds(history, '2026-03-02T10:00')).toEqual({
			minimum: '100.01',
			maximum: '300.25'
		});
	});

	test('only sets an upper bound before the first entry', () => {
		expect(getMileageBounds(history, '2026-02-28T10:00')).toEqual({
			minimum: null,
			maximum: '100.01'
		});
	});

	test('only sets a lower bound after the last entry', () => {
		expect(getMileageBounds(history, '2026-03-04T10:00')).toEqual({
			minimum: '300.25',
			maximum: null
		});
	});

	test('allows the first refuel without historical bounds', () => {
		expect(getMileageBounds([], '2026-03-02T10:00')).toEqual({
			minimum: null,
			maximum: null
		});
	});

	test('inserts after existing entries at the same timestamp', () => {
		const rows = [
			...history,
			{ id: 3, occurredAt: '2026-03-01T10:00', mileage: '110' }
		];

		expect(getMileageBounds(rows, '2026-03-01T10:00')).toEqual({
			minimum: '110',
			maximum: '300.25'
		});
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

describe('refuel statistics', () => {
	test('compares each fuel separately in date order and preserves the display order', () => {
		const rows = [
			{ id: 2, occurredAt: '2026-03-04T10:00', fuelType: 'benzine', mileage: '1000', volume: '20' },
			{ id: 1, occurredAt: '2026-03-03T10:00', fuelType: 'lpg', mileage: '900', volume: '10' },
			{ id: 4, occurredAt: '2026-03-02T10:00', fuelType: 'benzine', mileage: '850', volume: '30' },
			{ id: 3, occurredAt: '2026-03-01T10:00', fuelType: 'lpg', mileage: '800', volume: '40' }
		];

		expect(withRefuelStatistics(rows)).toEqual([
			{ ...rows[0], distanceMiles: '150', litersPer100Km: '8.28' },
			{ ...rows[1], distanceMiles: '100', litersPer100Km: '6.21' },
			{ ...rows[2], distanceMiles: null, litersPer100Km: null },
			{ ...rows[3], distanceMiles: null, litersPer100Km: null }
		]);
		expect(rows.map((row) => row.id)).toEqual([2, 1, 4, 3]);
		expect(rows[0]).not.toHaveProperty('distanceMiles');
	});

	test('uses ids to order refuels at the same time and retains exact decimal mileage', () => {
		const rows = [
			{ id: 2, occurredAt: '2026-03-01T10:00', fuelType: 'lpg', mileage: '900.3', volume: '10' },
			{ id: 1, occurredAt: '2026-03-01T10:00', fuelType: 'lpg', mileage: '800.1', volume: '40' }
		];

		expect(withRefuelStatistics(rows)[0]).toMatchObject({
			distanceMiles: '100.2',
			litersPer100Km: '6.20'
		});
	});

	test('shows distance without volume and uses a previous refuel with unknown volume', () => {
		const rows = [
			{ id: 1, occurredAt: '2026-03-01T10:00', fuelType: 'lpg', mileage: '800', volume: '40' },
			{ id: 2, occurredAt: '2026-03-02T10:00', fuelType: 'lpg', mileage: '900', volume: null },
			{ id: 3, occurredAt: '2026-03-03T10:00', fuelType: 'lpg', mileage: '1000', volume: '10' }
		];

		expect(withRefuelStatistics(rows)).toMatchObject([
			{ distanceMiles: null, litersPer100Km: null },
			{ distanceMiles: '100', litersPer100Km: null },
			{ distanceMiles: '100', litersPer100Km: '6.21' }
		]);
	});

	test.each([
		{ mileage: '800', distanceMiles: '0' },
		{ mileage: '799', distanceMiles: null }
	])('does not calculate consumption for nonpositive distance at mileage $mileage', ({ mileage, distanceMiles }) => {
		const rows = [
			{ id: 1, occurredAt: '2026-03-01T10:00', fuelType: 'lpg', mileage: '800', volume: '40' },
			{ id: 2, occurredAt: '2026-03-02T10:00', fuelType: 'lpg', mileage, volume: '10' }
		];

		expect(withRefuelStatistics(rows)[1]).toMatchObject({ distanceMiles, litersPer100Km: null });
	});

	test('recalculates adjacent intervals when a historical refuel is inserted or edited', () => {
		const rows = [
			{ id: 1, occurredAt: '2026-03-01T10:00', fuelType: 'lpg', mileage: '800', volume: '40' },
			{ id: 2, occurredAt: '2026-03-03T10:00', fuelType: 'lpg', mileage: '1000', volume: '10' }
		];
		expect(withRefuelStatistics(rows)[1]).toMatchObject({ distanceMiles: '200', litersPer100Km: '3.11' });

		const historical = { id: 3, occurredAt: '2026-03-02T10:00', fuelType: 'lpg', mileage: '900', volume: '10' };
		expect(withRefuelStatistics([...rows, historical])[1]).toMatchObject({ distanceMiles: '100', litersPer100Km: '6.21' });
		expect(withRefuelStatistics([...rows, { ...historical, fuelType: 'benzine' }])[1]).toMatchObject({ distanceMiles: '200', litersPer100Km: '3.11' });
	});

	test('handles empty history', () => {
		expect(withRefuelStatistics([])).toEqual([]);
	});
});
