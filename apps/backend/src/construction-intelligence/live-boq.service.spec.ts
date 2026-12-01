import { LiveBoqService, layoutToBoqInput, tileKindOf } from './live-boq.service';

const lineItem = (key: string, quantity: number, rate: number | null, available = true) => ({
  item_key: key,
  item_name: key,
  unit: 'u',
  quantity,
  unit_rate: rate,
  subtotal: rate === null ? null : quantity * rate,
  source_tier: 'FIELD_REPORTED',
  source_name: 'Siraat daily market rates',
  recorded_date: '2026-12-01',
  is_stale: false,
  is_major: true,
  available,
  notes: null,
});

const expense = (o: Record<string, unknown>) => ({ id: `e-${Math.random()}`, status: 'ACTIVE', kind: 'MATERIAL', amount: 0, quantity: null, unit: null, description: '', ...o });

function build(opts: { expenses: any[]; layout?: any; est?: any; city?: string | null; market?: any[] }) {
  const projects = {
    getProjectWithSectionsAndExpenses: jest.fn().mockResolvedValue({
      id: 'p1',
      name: 'The Vista 5 Marla',
      city: opts.city === undefined ? 'Islamabad' : opts.city,
      sections: [{ expenses: opts.expenses }],
    }),
  };
  const forecast = { getLayout: jest.fn().mockResolvedValue(opts.layout ?? null) };
  const estimates = { getEstimate: jest.fn().mockResolvedValue(opts.est ?? { state: 'NOT_COVERED' }) };
  const marketRates = { currentRates: jest.fn().mockResolvedValue(opts.market ?? []) };
  return { svc: new LiveBoqService(projects as any, forecast as any, estimates as any, marketRates as any), estimates };
}

const layout = { status: 'CONFIRMED', finish_level: 'STANDARD', floors: [{ name: 'Ground', area_sqft: 1125 }, { name: 'First', area_sqft: 1125 }] };

describe('layoutToBoqInput', () => {
  it('excludes basement area, counts floors above ground and maps finish level', () => {
    const r = layoutToBoqInput([{ name: 'Basement', area_sqft: 1000 }, { name: 'Ground', area_sqft: 1000 }, { name: 'First', area_sqft: 900 }], 'BASIC');
    expect(r).toEqual({ area: 1900, floors: 2, basement: true, finish: 'ECONOMY' });
  });
  it('returns null with no usable area', () => {
    expect(layoutToBoqInput([], 'STANDARD')).toBeNull();
  });
});

describe('LiveBoqService', () => {
  it('returns null for an unknown project', async () => {
    const { svc } = build({ expenses: [] });
    (svc as any).projects.getProjectWithSectionsAndExpenses.mockResolvedValue(null);
    expect(await svc.get('x')).toBeNull();
  });

  it('subtracts bought quantity from the plan and prices the rest at today\'s rate', async () => {
    const est = {
      state: 'FULL', confidence_score: 1, is_stale: false, derived_from: ['q1'],
      line_items: [lineItem('CEMENT', 100, 1500), lineItem('STEEL', 1000, 250)],
    };
    const { svc } = build({
      layout,
      est,
      expenses: [
        expense({ description: 'Lucky cement', quantity: 40, unit: 'BAG', amount: 56000 }),
        expense({ description: 'Steel sariya', quantity: 0.5, unit: 'TON', amount: 120000 }),
      ],
    });
    const r = (await svc.get('p1'))!;
    const cement = r.lines.find((l) => l.item_key === 'CEMENT')!;
    expect(cement.bought_quantity).toBe(40);
    expect(cement.remaining_quantity).toBe(60);
    expect(cement.remaining_cost).toBe(90000);
    expect(cement.projected_cost).toBe(146000);
    const steel = r.lines.find((l) => l.item_key === 'STEEL')!;
    expect(steel.bought_quantity).toBe(500); // 0.5 ton = 500 kg
    expect(steel.remaining_quantity).toBe(500);
    expect(r.state).toBe('FULL');
    expect(r.totals.spent).toBe(176000);
    expect(r.totals.remaining_cost).toBe(90000 + 125000);
    expect(r.affiliation_disclosure).toBeNull();
    expect(r.record_type).toBe('GENERATED');
    expect(r.derived_from).toContain('q1');
  });

  it('ignores void rows, labour, design bricks and mismatched units; reports untracked ones', async () => {
    const est = { state: 'FULL', confidence_score: 1, is_stale: false, derived_from: [], line_items: [lineItem('BRICKS', 1000, 20), lineItem('CEMENT', 10, 1500)] };
    const { svc } = build({
      layout,
      est,
      expenses: [
        expense({ description: 'Bricks', quantity: 100, unit: 'PCS', amount: 2000 }),
        expense({ description: 'Bricks', quantity: 999, unit: 'PCS', amount: 9999, status: 'VOID' }),
        expense({ description: 'Design bricks', quantity: 500, unit: 'PCS', amount: 20000 }),
        expense({ description: 'Brick mason labour', quantity: 1, unit: 'PCS', amount: 8000, kind: 'LABOUR' }),
        expense({ description: 'Cement', quantity: 3, unit: 'KG', amount: 500 }), // wrong unit
        expense({ description: 'Cement advance', quantity: null, unit: null, amount: 10000 }),
      ],
    });
    const r = (await svc.get('p1'))!;
    expect(r.lines.find((l) => l.item_key === 'BRICKS')!.bought_quantity).toBe(100);
    expect(r.lines.find((l) => l.item_key === 'CEMENT')!.bought_quantity).toBe(0);
    expect(r.untracked.count).toBe(2);
    expect(r.untracked.amount).toBe(10500);
  });

  it('flags over-plan purchases and never returns negative remaining', async () => {
    const est = { state: 'FULL', confidence_score: 1, is_stale: false, derived_from: [], line_items: [lineItem('CEMENT', 10, 1500)] };
    const { svc } = build({ layout, est, expenses: [expense({ description: 'Cement', quantity: 14, unit: 'BAG', amount: 21000 })] });
    const c = (await svc.get('p1'))!.lines[0];
    expect(c.remaining_quantity).toBe(0);
    expect(c.over_plan_quantity).toBe(4);
    expect(c.remaining_cost).toBe(0);
  });

  it('degrades, without a projected total, when an item has no current rate', async () => {
    const est = { state: 'DEGRADED_SUCCESS', confidence_score: 0.8, is_stale: true, derived_from: [], line_items: [lineItem('CEMENT', 10, 1500), lineItem('SAND', 50, null)] };
    const { svc } = build({ layout, est, expenses: [] });
    const r = (await svc.get('p1'))!;
    expect(r.state).toBe('DEGRADED_SUCCESS');
    expect(r.totals.projected_cost).toBeNull();
    expect(r.totals.lines_without_rate).toBe(1);
  });

  it('without a confirmed layout it lists purchases only and does not call the estimator', async () => {
    const { svc, estimates } = build({
      layout: { ...layout, status: 'UNTRUSTED_DATA' },
      expenses: [expense({ description: 'Cement', quantity: 5, unit: 'BAG', amount: 7500 })],
    });
    const r = (await svc.get('p1'))!;
    expect(estimates.getEstimate).not.toHaveBeenCalled();
    expect(r.state).toBe('DEGRADED_SUCCESS');
    expect(r.lines[0].planned_quantity).toBeNull();
    expect(r.lines[0].bought_quantity).toBe(5);
  });

  it('returns NOT_COVERED when there is neither a layout nor purchases', async () => {
    const { svc } = build({ expenses: [] });
    expect((await svc.get('p1'))!.state).toBe('NOT_COVERED');
  });
});

describe('tiles in the live BOQ', () => {
  it('classifies tile material and tile labour separately', () => {
    expect(tileKindOf('Floor tiles ground floor', 'MATERIAL')).toBe('TILES');
    expect(tileKindOf('Tile labour', 'LABOUR')).toBe('TILE_LABOUR');
    expect(tileKindOf('Tile fitting mistri', null)).toBe('TILE_LABOUR');
    expect(tileKindOf('Tile adhesive 20 bags', 'MATERIAL')).toBeNull();
    expect(tileKindOf('Cement', 'MATERIAL')).toBeNull();
  });

  it('converts meters to sq ft, keeps labour per sq ft, and shows the meter figures', async () => {
    const { svc } = build({
      expenses: [
        expense({ description: 'Floor tiles', quantity: 200, unit: 'SQM', amount: 400000 }),
        expense({ description: 'Tile labour', kind: 'LABOUR', quantity: 2152.78, unit: 'SFT', amount: 107639 }),
      ],
      market: [
        { key: 'TILES', rate: 185.81, rate_date: '2026-12-01' },
        { key: 'TILE_LABOUR', rate: 50, rate_date: '2026-12-01' },
      ],
    });
    const r = (await svc.get('p1'))!;
    const tiles = r.lines.find((l) => l.item_key === 'TILES')!;
    expect(tiles.bought_quantity).toBeCloseTo(2152.78, 2);
    expect(tiles.alt!.bought_quantity).toBe(200);
    expect(tiles.alt!.average_paid_rate).toBe(2000);
    expect(tiles.alt!.today_rate).toBeCloseTo(2000, 0);
    expect(tiles.planned_quantity).toBeNull();
    const labour = r.lines.find((l) => l.item_key === 'TILE_LABOUR')!;
    expect(labour.bought_quantity).toBeCloseTo(2152.78, 2);
    expect(labour.average_paid_rate).toBe(50);
    expect(labour.alt).toBeUndefined();
    expect(r.totals.spent).toBe(507639);
  });

  it('a tile purchase in an unusable unit is reported as untracked, not dropped', async () => {
    const { svc } = build({ expenses: [expense({ description: 'Tiles', quantity: 40, unit: 'PCS', amount: 90000 })] });
    const r = (await svc.get('p1'))!;
    expect(r.untracked.count).toBe(1);
    expect(r.untracked.amount).toBe(90000);
  });
});
