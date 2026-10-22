import { describe, expect, test } from 'bun:test';

import {
	getFuelPriceFromPerLitre,
	getFuelPricePerLitre,
	getMileageBounds,
	getRefuelConsumptionSummary,
	getRefuelCostSummary,
	withRefuelCostPerKm,
	withRefuelStatistics
} from './refuel';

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

	test('starts LPG intervals on the installation date while retaining benzine history', () => {
		const rows = [
			{ id: 6, occurredAt: '2025-01-02T10:00', fuelType: 'lpg', mileage: '1400', volume: '10' },
			{ id: 5, occurredAt: '2025-01-01T10:00', fuelType: 'benzine', mileage: '1350', volume: '20' },
			{ id: 4, occurredAt: '2025-01-01T00:00', fuelType: 'lpg', mileage: '1300', volume: '40' },
			{ id: 3, occurredAt: '2024-12-31T23:59', fuelType: 'lpg', mileage: '1200', volume: '30' },
			{ id: 2, occurredAt: '2024-12-15T10:00', fuelType: 'lpg', mileage: '1100', volume: '40' },
			{ id: 1, occurredAt: '2024-12-01T10:00', fuelType: 'benzine', mileage: '1000', volume: '20' }
		];

		expect(withRefuelStatistics(rows, '2025-01-01')).toEqual([
			{ ...rows[0], distanceMiles: '100', litersPer100Km: '6.21' },
			{ ...rows[1], distanceMiles: '350', litersPer100Km: '3.55' },
			{ ...rows[2], distanceMiles: null, litersPer100Km: null },
			{ ...rows[3], distanceMiles: null, litersPer100Km: null },
			{ ...rows[4], distanceMiles: null, litersPer100Km: null },
			{ ...rows[5], distanceMiles: null, litersPer100Km: null }
		]);
	});
});

describe('refuel consumption summary', () => {
	function summarize(rows: Parameters<typeof withRefuelStatistics>[0], lpgInstalledOn: string | null = null) {
		return getRefuelConsumptionSummary(withRefuelStatistics(rows, lpgInstalledOn));
	}

	test('excludes LPG before installation and intervals that cross installation from both averages', () => {
		const rows = [
			{ id: 1, occurredAt: '2024-12-01T10:00', fuelType: 'benzine', mileage: '1000', volume: '20' },
			{ id: 2, occurredAt: '2024-12-15T10:00', fuelType: 'lpg', mileage: '1100', volume: '40' },
			{ id: 3, occurredAt: '2024-12-31T23:59', fuelType: 'lpg', mileage: '1200', volume: '30' },
			{ id: 4, occurredAt: '2025-01-01T00:00', fuelType: 'lpg', mileage: '1300', volume: '40' },
			{ id: 5, occurredAt: '2025-01-01T10:00', fuelType: 'benzine', mileage: '1350', volume: '20' },
			{ id: 6, occurredAt: '2025-01-02T10:00', fuelType: 'lpg', mileage: '1400', volume: '10' }
		];

		expect(summarize(rows, '2025-01-01')).toEqual({
			years: [
				{ year: '2025', averages: { lpg: '6.21', benzine: '3.55' } },
				{ year: '2024', averages: { benzine: null, lpg: null } }
			],
			allTime: { benzine: '3.55', lpg: '6.21' }
		});
	});

	test('requires two LPG refuels on or after installation and recalculates when the date is changed or cleared', () => {
		const rows = [
			{ id: 1, occurredAt: '2025-01-01T10:00', fuelType: 'lpg', mileage: '1000', volume: '40' },
			{ id: 2, occurredAt: '2025-01-02T10:00', fuelType: 'lpg', mileage: '1100', volume: '30' },
			{ id: 3, occurredAt: '2025-01-03T10:00', fuelType: 'lpg', mileage: '1200', volume: '10' }
		];

		for (const date of ['2025-01-03', '2025-01-04']) {
			expect(summarize(rows, date)).toEqual({
				years: [{ year: '2025', averages: { lpg: null } }],
				allTime: { lpg: null }
			});
		}
		expect(summarize(rows, '2025-01-02').allTime.lpg).toBe('6.21');
		expect(summarize(rows, null).allTime.lpg).toBe('12.43');
		expect(summarize(rows, '')).toEqual(summarize(rows));
	});

	test('does not include the benzine-only period before the first LPG refuel', () => {
		const rows = [
			{ id: 1, occurredAt: '2024-01-01T10:00', fuelType: 'benzine', mileage: '1000', volume: '40' },
			{ id: 2, occurredAt: '2025-01-01T10:00', fuelType: 'benzine', mileage: '10000', volume: '40' },
			{ id: 3, occurredAt: '2025-01-02T10:00', fuelType: 'lpg', mileage: '10100', volume: '40' },
			{ id: 4, occurredAt: '2025-01-03T10:00', fuelType: 'lpg', mileage: '10200', volume: '10' }
		];

		expect(summarize(rows, '2025-01-01').allTime.lpg).toBe('6.21');
		expect(summarize(rows, '2025-01-01').allTime.benzine).toBe(summarize(rows).allTime.benzine);
		expect(summarize([], '2025-01-01')).toEqual({ years: [], allTime: {} });
	});

	test('weights yearly and all-time averages by distance, separately for each fuel', () => {
		const rows = [
			{ id: 6, occurredAt: '2025-06-01T10:00', fuelType: 'lpg', mileage: '2000', volume: '30' },
			{ id: 5, occurredAt: '2025-03-01T10:00', fuelType: 'benzine', mileage: '1500', volume: '9' },
			{ id: 4, occurredAt: '2025-01-01T10:00', fuelType: 'lpg', mileage: '1400', volume: '60' },
			{ id: 3, occurredAt: '2024-12-31T10:00', fuelType: 'lpg', mileage: '1100', volume: '20' },
			{ id: 2, occurredAt: '2024-12-15T10:00', fuelType: 'benzine', mileage: '1050', volume: '30' },
			{ id: 1, occurredAt: '2024-12-01T10:00', fuelType: 'lpg', mileage: '1000', volume: '99' }
		];

		expect(summarize(rows)).toEqual({
			years: [
				{ year: '2025', averages: { lpg: '6.21', benzine: '1.24' } },
				{ year: '2024', averages: { lpg: '12.43', benzine: null } }
			],
			allTime: { lpg: '6.84', benzine: '1.24' }
		});
	});

	test('assigns a cross-year interval to the year of its ending refuel', () => {
		expect(summarize([
			{ id: 1, occurredAt: '2024-12-31T23:00', fuelType: 'lpg', mileage: '1000', volume: '99' },
			{ id: 2, occurredAt: '2025-01-01T01:00', fuelType: 'lpg', mileage: '1100', volume: '10' }
		])).toEqual({
			years: [
				{ year: '2025', averages: { lpg: '6.21' } },
				{ year: '2024', averages: { lpg: null } }
			],
			allTime: { lpg: '6.21' }
		});
	});

	test('excludes missing volumes and their distances from both averages', () => {
		expect(summarize([
			{ id: 1, occurredAt: '2025-01-01T10:00', fuelType: 'lpg', mileage: '1000', volume: '40' },
			{ id: 2, occurredAt: '2025-01-02T10:00', fuelType: 'lpg', mileage: '1100', volume: '10' },
			{ id: 3, occurredAt: '2025-01-03T10:00', fuelType: 'lpg', mileage: '1200', volume: null },
			{ id: 4, occurredAt: '2025-01-04T10:00', fuelType: 'lpg', mileage: '1300', volume: '20' }
		])).toEqual({
			years: [{ year: '2025', averages: { lpg: '9.32' } }],
			allTime: { lpg: '9.32' }
		});
	});

	test.each([
		{ mileage: '1000', volume: '10' },
		{ mileage: '900', volume: '10' },
		{ mileage: '1100', volume: null },
		{ mileage: '1100', volume: '0' },
		{ mileage: '1100', volume: '-10' }
	])('shows unavailable averages for unusable intervals: %j', ({ mileage, volume }) => {
		expect(summarize([
			{ id: 1, occurredAt: '2025-01-01T10:00', fuelType: 'lpg', mileage: '1000', volume: '40' },
			{ id: 2, occurredAt: '2025-01-02T10:00', fuelType: 'lpg', mileage, volume }
		])).toEqual({
			years: [{ year: '2025', averages: { lpg: null } }],
			allTime: { lpg: null }
		});
	});

	test('retains exact decimal distances and rounds only the final average', () => {
		expect(summarize([
			{ id: 1, occurredAt: '2025-01-01T10:00', fuelType: 'lpg', mileage: '9007199254740993.1', volume: '40' },
			{ id: 2, occurredAt: '2025-01-02T10:00', fuelType: 'lpg', mileage: '9007199254740993.2', volume: '0.001' },
			{ id: 3, occurredAt: '2025-01-03T10:00', fuelType: 'lpg', mileage: '9007199254740993.4', volume: '0.004' }
		])).toEqual({
			years: [{ year: '2025', averages: { lpg: '1.04' } }],
			allTime: { lpg: '1.04' }
		});
	});

	test('recalculates the summary after historical insertions and edits', () => {
		const rows = [
			{ id: 1, occurredAt: '2025-01-01T10:00', fuelType: 'lpg', mileage: '1000', volume: '40' },
			{ id: 2, occurredAt: '2025-01-03T10:00', fuelType: 'lpg', mileage: '1200', volume: '10' }
		];
		const historical = { id: 3, occurredAt: '2025-01-02T10:00', fuelType: 'lpg', mileage: '1100', volume: '10' };

		expect(summarize(rows).allTime.lpg).toBe('3.11');
		expect(summarize([...rows, historical]).allTime.lpg).toBe('6.21');
		expect(summarize([...rows, { ...historical, volume: '20' }]).allTime.lpg).toBe('9.32');
	});

	test('handles empty history and a first refuel without reporting zero consumption', () => {
		expect(summarize([])).toEqual({ years: [], allTime: {} });
		expect(summarize([
			{ id: 1, occurredAt: '2025-01-01T10:00', fuelType: 'lpg', mileage: '1000', volume: '40' }
		])).toEqual({
			years: [{ year: '2025', averages: { lpg: null } }],
			allTime: { lpg: null }
		});
	});
});

describe('refuel price helpers', () => {
	test('calculates the total from the price per litre, rounded to cents', () => {
		expect(getFuelPriceFromPerLitre('3.45', '35.5')).toBe('122.48');
		expect(getFuelPriceFromPerLitre('7', '40')).toBe('280.00');
	});

	test('calculates the price per litre from the total with two to three decimals', () => {
		expect(getFuelPricePerLitre('122.48', '35.5')).toBe('3.45');
		expect(getFuelPricePerLitre('280', '40')).toBe('7.00');
		expect(getFuelPricePerLitre('100', '30')).toBe('3.333');
	});

	test('returns null without a positive price and volume', () => {
		for (const [price, volume] of [
			['3.45', null],
			['3.45', ''],
			[null, '35.5'],
			['abc', '35.5'],
			['3.45', '0'],
			['-3.45', '35.5']
		]) {
			expect(getFuelPriceFromPerLitre(price, volume)).toBeNull();
			expect(getFuelPricePerLitre(price, volume)).toBeNull();
		}
	});
});

describe('refuel cost per km', () => {
	type Row = { id: number; occurredAt: string; fuelType: string; mileage: string; priceEur: string | null };
	const row = (id: number, occurredAt: string, fuelType: string, mileage: string, priceEur: string | null = null): Row =>
		({ id, occurredAt, fuelType, mileage, priceEur });
	const costs = (rows: Row[], lpgInstalledOn: string | null = null) =>
		Object.fromEntries(withRefuelCostPerKm(rows, lpgInstalledOn).map((refuel) => [refuel.id, refuel.costPerKm]));

	// Miles: benzine costs 0.1 EUR/mi over 1000–1400; LPG 0.1 EUR/mi then 0.15 EUR/mi.
	const concurrent = [
		row(1, '2026-01-01T09:00', 'benzine', '1000'),
		row(2, '2026-01-01T10:00', 'lpg', '1000'),
		row(3, '2026-01-05T10:00', 'lpg', '1200', '20'),
		row(4, '2026-01-09T10:00', 'lpg', '1400', '30'),
		row(5, '2026-01-10T10:00', 'benzine', '1400', '40')
	];

	test('adds the benzine burned alongside LPG over the same distance', () => {
		expect(costs(concurrent)).toEqual({
			1: null,
			2: null,
			3: { eurPerKm: '0.124', complete: true },
			4: { eurPerKm: '0.155', complete: true },
			5: { eurPerKm: '0.140', complete: true }
		});
		expect(getRefuelCostSummary(concurrent)).toEqual({
			years: { '2026': { eurPerKm: '0.140', complete: true } },
			allTime: { eurPerKm: '0.140', complete: true }
		});
	});

	test('is a lower bound while another fuel has not been refilled since', () => {
		const rows = [...concurrent, row(6, '2026-01-15T10:00', 'lpg', '1600', '20')];

		expect(costs(rows)[6]).toEqual({ eurPerKm: '0.062', complete: false });
		expect(getRefuelCostSummary(rows).allTime).toEqual({ eurPerKm: '0.114', complete: false });
	});

	test('prices refills without a price like the same fuel’s priced refills over that distance', () => {
		const rows = concurrent.map((refuel) => (refuel.id === 4 ? { ...refuel, priceEur: null } : refuel));

		expect(costs(rows)[4]).toBeNull();
		expect(getRefuelCostSummary(rows).allTime).toEqual({ eurPerKm: '0.124', complete: true });
	});

	test('starts LPG at its first refuel after installation and splits years by stretch end', () => {
		const rows = [
			row(1, '2025-12-01T10:00', 'benzine', '1000'),
			row(2, '2025-12-20T10:00', 'benzine', '1500', '50'),
			row(3, '2025-12-25T10:00', 'lpg', '1550', '99'),
			row(4, '2026-01-02T10:00', 'lpg', '1600'),
			row(5, '2026-01-10T10:00', 'lpg', '1800', '20'),
			row(6, '2026-01-11T10:00', 'benzine', '1800', '10')
		];

		expect(costs(rows, '2026-01-01')).toMatchObject({
			3: null,
			5: { eurPerKm: '0.083', complete: true },
			6: { eurPerKm: '0.062', complete: true }
		});
		expect(getRefuelCostSummary(rows, '2026-01-01')).toEqual({
			years: {
				'2025': { eurPerKm: '0.062', complete: true },
				'2026': { eurPerKm: '0.062', complete: true }
			},
			allTime: { eurPerKm: '0.062', complete: true }
		});
	});

	test('adds a top-up at the same mileage to the refill it completes', () => {
		const rows = [
			row(1, '2026-01-01T10:00', 'lpg', '1000'),
			row(2, '2026-01-02T10:00', 'lpg', '1200', '20'),
			row(3, '2026-01-02T10:05', 'lpg', '1200', '5')
		];

		expect(costs(rows)).toEqual({ 1: null, 2: { eurPerKm: '0.078', complete: true }, 3: null });
	});

	test('has no cost without priced refills', () => {
		const rows = concurrent.map((refuel) => ({ ...refuel, priceEur: null }));

		expect(Object.values(costs(rows)).every((cost) => cost === null)).toBe(true);
		expect(getRefuelCostSummary(rows)).toEqual({ years: { '2026': null }, allTime: null });
	});
});
