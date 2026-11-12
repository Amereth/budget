import { describe, expect, test } from 'bun:test';

import {
	getFuelHistory,
	getFuelPriceFromPerLitre,
	getFuelPricePerLitre,
	getMileageBounds,
	getRefuelConsumptionSummary,
	getRefuelCostSummary,
	getTransitionPlacementProblem,
	getTransitionProblem,
	getTransitionWindows,
	normalizeDecimal,
	withRefuelCostPerKm,
	withRefuelStatistics,
	withTransitionStatistics,
	type FuelContext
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

		expect(withRefuelStatistics(rows, { lpgInstalledOn: '2025-01-01' })).toEqual([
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
	type Row = Parameters<typeof withRefuelStatistics>[0][number];
	const empty = {
		lpgMode: { lpg: null, benzine: null, measuredBenzine: null, measuredBenzineShare: null },
		benzineOnly: null
	};
	const lpgOnly = (lpg: string | null) => ({ ...empty, lpgMode: { ...empty.lpgMode, lpg } });

	function summarize(rows: Row[], context: FuelContext | string | null = null) {
		return getRefuelConsumptionSummary(rows, typeof context === 'object' && context !== null ? context : { lpgInstalledOn: context });
	}

	test('excludes LPG before installation and leaves out a mixed benzine stretch without a benzine-only rate', () => {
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
				{ year: '2025', averages: lpgOnly('6.21') },
				{ year: '2024', averages: empty }
			],
			allTime: lpgOnly('6.21')
		});
	});

	test('requires two LPG refuels on or after installation and recalculates when the date is changed or cleared', () => {
		const rows = [
			{ id: 1, occurredAt: '2025-01-01T10:00', fuelType: 'lpg', mileage: '1000', volume: '40' },
			{ id: 2, occurredAt: '2025-01-02T10:00', fuelType: 'lpg', mileage: '1100', volume: '30' },
			{ id: 3, occurredAt: '2025-01-03T10:00', fuelType: 'lpg', mileage: '1200', volume: '10' }
		];

		for (const date of ['2025-01-03', '2025-01-04']) {
			expect(summarize(rows, date)).toEqual({ years: [{ year: '2025', averages: empty }], allTime: empty });
		}
		expect(summarize(rows, '2025-01-02').allTime.lpgMode.lpg).toBe('6.21');
		expect(summarize(rows, null).allTime.lpgMode.lpg).toBe('12.43');
		expect(summarize(rows, '')).toEqual(summarize(rows));
	});

	test('counts the period before the first LPG refuel as benzine only', () => {
		const rows = [
			{ id: 1, occurredAt: '2024-01-01T10:00', fuelType: 'benzine', mileage: '1000', volume: '40' },
			{ id: 2, occurredAt: '2025-01-01T10:00', fuelType: 'benzine', mileage: '10000', volume: '40' },
			{ id: 3, occurredAt: '2025-01-02T10:00', fuelType: 'lpg', mileage: '10100', volume: '40' },
			{ id: 4, occurredAt: '2025-01-03T10:00', fuelType: 'lpg', mileage: '10200', volume: '10' }
		];

		expect(summarize(rows, '2025-01-01').allTime).toEqual({ ...lpgOnly('6.21'), benzineOnly: '0.28' });
		expect(summarize(rows, '2025-01-01')).toEqual(summarize(rows));
		expect(summarize([], '2025-01-01')).toEqual({ years: [], allTime: empty });
	});

	test('weights yearly and all-time averages by distance and measures the benzine burned alongside LPG', () => {
		const rows = [
			{ id: 6, occurredAt: '2025-06-01T10:00', fuelType: 'lpg', mileage: '2000', volume: '30' },
			{ id: 5, occurredAt: '2025-03-01T10:00', fuelType: 'benzine', mileage: '1500', volume: '9' },
			{ id: 4, occurredAt: '2025-01-01T10:00', fuelType: 'lpg', mileage: '1400', volume: '60' },
			{ id: 3, occurredAt: '2024-12-31T10:00', fuelType: 'lpg', mileage: '1100', volume: '20' },
			{ id: 2, occurredAt: '2024-12-15T10:00', fuelType: 'benzine', mileage: '1050', volume: '30' },
			{ id: 1, occurredAt: '2024-12-01T10:00', fuelType: 'lpg', mileage: '1000', volume: '99' }
		];

		// 2025: 90 L LPG over 900 mi and 9 L benzine over 450 mi; 9 / (90 / 900 * 450 + 9) of litres is benzine.
		expect(summarize(rows)).toEqual({
			years: [
				{
					year: '2025',
					averages: { ...empty, lpgMode: { lpg: '6.21', benzine: '1.24', measuredBenzine: '1.24', measuredBenzineShare: '16.7' } }
				},
				{ year: '2024', averages: lpgOnly('12.43') }
			],
			allTime: { ...empty, lpgMode: { lpg: '6.84', benzine: '1.24', measuredBenzine: '1.24', measuredBenzineShare: '15.4' } }
		});
	});

	test('assigns a cross-year interval to the year of its ending refuel', () => {
		expect(summarize([
			{ id: 1, occurredAt: '2024-12-31T23:00', fuelType: 'lpg', mileage: '1000', volume: '99' },
			{ id: 2, occurredAt: '2025-01-01T01:00', fuelType: 'lpg', mileage: '1100', volume: '10' }
		])).toEqual({
			years: [
				{ year: '2025', averages: lpgOnly('6.21') },
				{ year: '2024', averages: empty }
			],
			allTime: lpgOnly('6.21')
		});
	});

	test('excludes missing volumes and their distances from both averages', () => {
		expect(summarize([
			{ id: 1, occurredAt: '2025-01-01T10:00', fuelType: 'lpg', mileage: '1000', volume: '40' },
			{ id: 2, occurredAt: '2025-01-02T10:00', fuelType: 'lpg', mileage: '1100', volume: '10' },
			{ id: 3, occurredAt: '2025-01-03T10:00', fuelType: 'lpg', mileage: '1200', volume: null },
			{ id: 4, occurredAt: '2025-01-04T10:00', fuelType: 'lpg', mileage: '1300', volume: '20' }
		])).toEqual({
			years: [{ year: '2025', averages: lpgOnly('9.32') }],
			allTime: lpgOnly('9.32')
		});
	});

	test.each([
		{ mileage: '1000', volume: '10' },
		{ mileage: '1100', volume: null },
		{ mileage: '1100', volume: '0' },
		{ mileage: '1100', volume: '-10' }
	])('shows unavailable averages for unusable intervals: %j', ({ mileage, volume }) => {
		expect(summarize([
			{ id: 1, occurredAt: '2025-01-01T10:00', fuelType: 'lpg', mileage: '1000', volume: '40' },
			{ id: 2, occurredAt: '2025-01-02T10:00', fuelType: 'lpg', mileage, volume }
		])).toEqual({
			years: [{ year: '2025', averages: empty }],
			allTime: empty
		});
	});

	test('adds a top-up at the same mileage to the refill it completes', () => {
		expect(summarize([
			{ id: 1, occurredAt: '2025-01-01T10:00', fuelType: 'lpg', mileage: '1000', volume: '40' },
			{ id: 2, occurredAt: '2025-01-02T10:00', fuelType: 'lpg', mileage: '1100', volume: '8' },
			{ id: 3, occurredAt: '2025-01-02T10:05', fuelType: 'lpg', mileage: '1100', volume: '2' }
		]).allTime.lpgMode.lpg).toBe('6.21');
	});

	test('retains exact decimal distances and rounds only the final average', () => {
		expect(summarize([
			{ id: 1, occurredAt: '2025-01-01T10:00', fuelType: 'lpg', mileage: '9007199254740993.1', volume: '40' },
			{ id: 2, occurredAt: '2025-01-02T10:00', fuelType: 'lpg', mileage: '9007199254740993.2', volume: '0.001' },
			{ id: 3, occurredAt: '2025-01-03T10:00', fuelType: 'lpg', mileage: '9007199254740993.4', volume: '0.004' }
		])).toEqual({
			years: [{ year: '2025', averages: lpgOnly('1.04') }],
			allTime: lpgOnly('1.04')
		});
	});

	test('recalculates the summary after historical insertions and edits', () => {
		const rows = [
			{ id: 1, occurredAt: '2025-01-01T10:00', fuelType: 'lpg', mileage: '1000', volume: '40' },
			{ id: 2, occurredAt: '2025-01-03T10:00', fuelType: 'lpg', mileage: '1200', volume: '10' }
		];
		const historical = { id: 3, occurredAt: '2025-01-02T10:00', fuelType: 'lpg', mileage: '1100', volume: '10' };

		expect(summarize(rows).allTime.lpgMode.lpg).toBe('3.11');
		expect(summarize([...rows, historical]).allTime.lpgMode.lpg).toBe('6.21');
		expect(summarize([...rows, { ...historical, volume: '20' }]).allTime.lpgMode.lpg).toBe('9.32');
	});

	test('handles empty history and a first refuel without reporting zero consumption', () => {
		expect(summarize([])).toEqual({ years: [], allTime: empty });
		expect(summarize([
			{ id: 1, occurredAt: '2025-01-01T10:00', fuelType: 'lpg', mileage: '1000', volume: '40' }
		])).toEqual({
			years: [{ year: '2025', averages: empty }],
			allTime: empty
		});
	});
});

describe('LPG + benzine and benzine-only modes', () => {
	type Row = { id: number; occurredAt: string; fuelType: string; mileage: string; volume: string | null };
	const row = (id: number, occurredAt: string, fuelType: string, mileage: string, volume: string | null = null): Row =>
		({ id, occurredAt, fuelType, mileage, volume });

	// LPG refuelled at 1000, ran dry at 1300, refuelled at 1320.
	const ranDry = [row(1, '2026-03-01T10:00', 'lpg', '1000', '40'), row(2, '2026-03-05T10:00', 'lpg', '1320', '30')];
	const transitions = [{ id: 7, mileage: '1300' }];

	test('measures an LPG refill over the miles driven on LPG + benzine only', () => {
		expect(withRefuelStatistics(ranDry, { transitions })[1]).toMatchObject({ distanceMiles: '300', litersPer100Km: '6.21' });
		expect(withRefuelStatistics(ranDry)[1]).toMatchObject({ distanceMiles: '320', litersPer100Km: '5.83' });
		expect(getRefuelConsumptionSummary(ranDry, { transitions }).allTime.lpgMode.lpg).toBe('6.21');
	});

	test('reports benzine-only miles once the next LPG refuel ends the transition', () => {
		expect(withTransitionStatistics(transitions, ranDry)).toEqual([{ id: 7, mileage: '1300', benzineOnlyMiles: '20' }]);
		expect(withTransitionStatistics([{ id: 8, mileage: '1320' }], ranDry)[0].benzineOnlyMiles).toBe('0');
		expect(withTransitionStatistics([{ id: 9, mileage: '1400' }], ranDry)[0].benzineOnlyMiles).toBeNull();
	});

	test('keeps a benzine refuel blended over both modes', () => {
		const rows = [...ranDry, row(3, '2026-03-01T09:00', 'benzine', '1000', '1'), row(4, '2026-03-06T10:00', 'benzine', '1500', '8')];

		expect(withRefuelStatistics(rows, { transitions }).find((refuel) => refuel.id === 4)).toMatchObject({
			distanceMiles: '500',
			litersPer100Km: '0.99'
		});
	});

	// Benzine only before installation at 2000: 40 L over 500 mi. After it, LPG burns 0.12 L/mi and
	// benzine 0.01 L/mi, so the 45 L refill at 2500 covers 500 benzine-only miles and 500 on LPG + benzine.
	const history = [
		row(1, '2025-01-01T10:00', 'benzine', '1000', '40'),
		row(2, '2025-06-01T10:00', 'benzine', '1500', '40'),
		row(3, '2026-01-10T10:00', 'lpg', '2000', '50'),
		row(4, '2026-03-01T10:00', 'benzine', '2500', '45'),
		row(5, '2026-03-01T11:00', 'lpg', '2500', '60')
	];
	const installed = { lpgInstalledMileage: '2000' };

	test('splits benzine between modes, charging benzine-only miles at the benzine-only rate', () => {
		const lpgMode = { lpg: '7.46', benzine: '0.62', measuredBenzine: '0.62', measuredBenzineShare: '7.7' };

		expect(getRefuelConsumptionSummary(history, installed)).toEqual({
			years: [
				{ year: '2026', averages: { lpgMode, benzineOnly: null } },
				{
					year: '2025',
					averages: { lpgMode: { lpg: null, benzine: null, measuredBenzine: null, measuredBenzineShare: null }, benzineOnly: '4.97' }
				}
			],
			allTime: { lpgMode, benzineOnly: '4.97' }
		});
	});

	test('derives benzine on LPG + benzine from the configured share and still shows the measured one', () => {
		expect(getRefuelConsumptionSummary(history, { ...installed, lpgModeBenzineShare: '5' }).allTime.lpgMode).toEqual({
			lpg: '7.46',
			benzine: '0.39',
			measuredBenzine: '0.62',
			measuredBenzineShare: '7.7'
		});
		expect(getRefuelConsumptionSummary(history, { ...installed, lpgModeBenzineShare: '0' }).allTime.lpgMode.benzine).toBe('0.00');
		expect(getRefuelConsumptionSummary(history, { ...installed, lpgModeBenzineShare: '100' }).allTime.lpgMode.benzine).toBe('0.62');
	});

	test('leaves out mixed benzine stretches until a benzine-only rate is known', () => {
		const rows = [
			...ranDry,
			row(3, '2026-03-01T09:00', 'benzine', '1000', '1'),
			row(4, '2026-03-06T10:00', 'benzine', '1500', '8'),
			row(5, '2026-03-09T10:00', 'benzine', '2000', '5')
		];

		expect(getRefuelConsumptionSummary(rows, { transitions }).allTime).toMatchObject({
			lpgMode: { lpg: '6.21', measuredBenzine: '0.62' },
			benzineOnly: null
		});
	});

	test('starts LPG + benzine at the installation mileage but measures LPG from the first refuel', () => {
		const rows = [
			row(1, '2026-01-01T10:00', 'lpg', '950', '40'),
			row(2, '2026-01-02T10:00', 'lpg', '1000', '40'),
			row(3, '2026-01-03T10:00', 'lpg', '1100', '10')
		];
		const context = { lpgInstalledMileage: '980' };

		expect(withRefuelStatistics(rows, context).map(({ distanceMiles }) => distanceMiles)).toEqual([null, null, '100']);
		expect(getRefuelConsumptionSummary(rows, context).allTime.lpgMode.lpg).toBe('6.21');
	});
});

describe('benzine transitions', () => {
	type Row = { id: number; occurredAt: string; fuelType: string; mileage: string };
	const row = (id: number, fuelType: string, mileage: string, occurredAt = `2026-03-${String(id).padStart(2, '0')}T10:00`): Row =>
		({ id, occurredAt, fuelType, mileage });
	const rows = [row(1, 'lpg', '1000'), row(2, 'benzine', '1100'), row(3, 'lpg', '1300')];
	const problem = (transitions: { id: number; mileage: string }[], context: FuelContext = {}) =>
		getTransitionProblem(rows, { ...context, transitions });

	test('needs an LPG refuel strictly before each transition and between any two', () => {
		expect(problem([{ id: 1, mileage: '1200' }, { id: 2, mileage: '1400' }])).toBeNull();
		expect(problem([{ id: 1, mileage: '1300' }])).toBeNull();
		expect(problem([{ id: 1, mileage: '1000' }])).toBe('The transition to benzine at 1000 mi needs an LPG refuel before it.');
		expect(problem([{ id: 1, mileage: '900' }])).toBe('The transition to benzine at 900 mi needs an LPG refuel before it.');
		expect(problem([{ id: 2, mileage: '1250' }, { id: 1, mileage: '1200' }])).toBe(
			'The transitions to benzine at 1200 and 1250 mi need an LPG refuel between them.'
		);
		expect(problem([{ id: 1, mileage: '1200' }, { id: 2, mileage: '1300' }])).not.toBeNull();
	});

	test('ignores LPG refuels before the installation', () => {
		expect(problem([{ id: 1, mileage: '1200' }], { lpgInstalledMileage: '1100' })).toBe(
			'The transition to benzine at 1200 mi needs an LPG refuel before it.'
		);
		expect(problem([{ id: 1, mileage: '1200' }], { lpgInstalledOn: '2026-03-02' })).not.toBeNull();
	});

	test('reports where a new or moved transition may go', () => {
		const context = { transitions: [{ id: 5, mileage: '1400' }] };

		expect(getTransitionWindows(rows, context)).toEqual([
			{ after: '1000', upTo: '1300', occupiedBy: null },
			{ after: '1300', upTo: null, occupiedBy: '1400' }
		]);
		expect(getTransitionPlacementProblem(rows, context, '1200')).toBeNull();
		expect(getTransitionPlacementProblem(rows, context, '1500')).toBe(
			'The car is already on benzine from 1400 mi; add an LPG refuel between the two transitions.'
		);
		expect(getTransitionPlacementProblem(rows, context, '1500', 5)).toBeNull();
		expect(getTransitionPlacementProblem(rows, context, '1000')).toBe(
			'A transition to benzine at 1000 mi needs an LPG refuel before it.'
		);
		expect(getTransitionWindows([], context)).toEqual([]);
	});

	test('lists history newest first along the odometer, with a transition below an LPG refuel at its mileage', () => {
		const history = getFuelHistory(
			[row(1, 'lpg', '1000'), row(3, 'lpg', '1300'), row(2, 'benzine', '1300')],
			[{ id: 9, mileage: '1300' }, { id: 8, mileage: '1200' }]
		);

		expect(history.map((entry) => (entry.kind === 'refuel' ? `refuel ${entry.refuel.id}` : `transition ${entry.transition.id}`))).toEqual([
			'refuel 3',
			'refuel 2',
			'transition 9',
			'transition 8',
			'refuel 1'
		]);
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

	test('accepts a comma as the decimal separator', () => {
		expect(normalizeDecimal(' 35,5 ')).toBe('35.5');
		expect(getFuelPriceFromPerLitre('3,45', '35,5')).toBe('122.48');
		expect(getFuelPricePerLitre('122,48', '35.5')).toBe('3.45');
		expect(getFuelPricePerLitre('1,234,5', '35.5')).toBeNull();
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
	const costs = (rows: Row[], context: FuelContext = {}) =>
		Object.fromEntries(withRefuelCostPerKm(rows, context).map((refuel) => [refuel.id, refuel.costPerKm]));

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

		expect(costs(rows, { lpgInstalledOn: '2026-01-01' })).toMatchObject({
			3: null,
			5: { eurPerKm: '0.083', complete: true },
			6: { eurPerKm: '0.062', complete: true }
		});
		expect(getRefuelCostSummary(rows, { lpgInstalledOn: '2026-01-01' })).toEqual({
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

	test('spreads an LPG refill over LPG + benzine miles only, so benzine-only miles carry no LPG cost', () => {
		// Benzine costs 0.05 EUR/mi throughout; LPG ran dry at 1300 and was refilled at 1320 for 30 EUR.
		const rows = [
			row(1, '2026-01-01T09:00', 'benzine', '1000'),
			row(2, '2026-01-01T10:00', 'lpg', '1000'),
			row(3, '2026-12-31T10:00', 'benzine', '1310', '15.5'),
			row(4, '2027-01-01T10:00', 'lpg', '1320', '30'),
			row(5, '2027-01-02T10:00', 'benzine', '1320', '0.5')
		];
		const context = { transitions: [{ id: 1, mileage: '1300' }] };

		expect(getRefuelCostSummary(rows, context)).toEqual({
			years: {
				'2026': { eurPerKm: '0.091', complete: true },
				'2027': { eurPerKm: '0.031', complete: true }
			},
			allTime: { eurPerKm: '0.089', complete: true }
		});
		expect(getRefuelCostSummary(rows).years['2027']).toEqual({ eurPerKm: '0.089', complete: true });
		expect(costs(rows, context)[4]).toEqual({ eurPerKm: '0.089', complete: true });
	});

	test('has no cost without priced refills', () => {
		const rows = concurrent.map((refuel) => ({ ...refuel, priceEur: null }));

		expect(Object.values(costs(rows)).every((cost) => cost === null)).toBe(true);
		expect(getRefuelCostSummary(rows)).toEqual({ years: { '2026': null }, allTime: null });
	});
});
