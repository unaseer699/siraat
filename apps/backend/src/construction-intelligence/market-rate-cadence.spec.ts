import {
  MARKET_RATE_ITEMS,
  RATE_TEMPLATES,
  dueItems,
  formatDue,
  itemsForTemplate,
  rateStatus,
  staleDaysFor,
} from './market-rate-catalog';
import { isMarketRateMessage, parseMarketRateMessage, parseRateCommand } from './market-rate-parser';
import { BOQ_ITEM_KEYS } from './boq-catalog';

describe('market rate cadence and templates', () => {
  it('every item has a cadence and stage, and keys are unique', () => {
    const keys = MARKET_RATE_ITEMS.map((i) => i.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const i of MARKET_RATE_ITEMS) {
      expect(['DAILY', 'WEEKLY']).toContain(i.cadence);
      expect(['GREY', 'FINISHING']).toContain(i.stage);
    }
  });

  it('the five structure materials are daily, everything else weekly', () => {
    const daily = MARKET_RATE_ITEMS.filter((i) => i.cadence === 'DAILY').map((i) => i.key).sort();
    expect(daily).toEqual(['BRICKS', 'CEMENT', 'CRUSH', 'SAND', 'STEEL']);
  });

  it('the three templates together cover every item exactly once', () => {
    const covered = [...itemsForTemplate('DAILY'), ...itemsForTemplate('WEEKLY_GREY'), ...itemsForTemplate('WEEKLY_FINISHING')].map((i) => i.key).sort();
    expect(covered).toEqual(MARKET_RATE_ITEMS.map((i) => i.key).sort());
  });

  it('every priced BOQ item has a rate item to feed it', () => {
    const feeds = new Set(['CEMENT', 'STEEL', 'BRICKS', 'SAND', 'CRUSH', 'PAINT_MATERIAL', 'EXCAVATION', 'DOORS', 'ALUMINIUM_WINDOWS', 'ELECTRICAL_ROUGH_IN', 'PLUMBING_ROUGH_IN']);
    for (const k of feeds) expect(MARKET_RATE_ITEMS.some((i) => i.key === k)).toBe(true);
    expect(BOQ_ITEM_KEYS).toContain('EXCAVATION');
  });

  it('new zero-weight items cannot move the cost forecast', () => {
    for (const k of ['EXCAVATION', 'WATER_TANK', 'GLASS', 'KITCHEN_CABINETS']) {
      expect(MARKET_RATE_ITEMS.find((i) => i.key === k)!.ref_cost).toBe(0);
    }
  });

  it('every template line is read back by the parser', () => {
    for (const kind of ['DAILY', 'WEEKLY_GREY', 'WEEKLY_FINISHING'] as const) {
      const filled = RATE_TEMPLATES[kind].replace(/___/g, '100');
      const r = parseMarketRateMessage(filled);
      const wrong = r.rejected.filter((x) => !/looks wrong|appears twice/.test(x.reason));
      expect(wrong).toEqual([]);
      expect(isMarketRateMessage(filled)).toBe(true);
    }
  });

  it('statuses follow the cadence', () => {
    expect(rateStatus('DAILY', 0)).toBe('CURRENT');
    expect(rateStatus('DAILY', 1)).toBe('CURRENT');
    expect(rateStatus('DAILY', 2)).toBe('DUE');
    expect(rateStatus('DAILY', 4)).toBe('OVERDUE');
    expect(rateStatus('WEEKLY', 7)).toBe('CURRENT');
    expect(rateStatus('WEEKLY', 9)).toBe('DUE');
    expect(rateStatus('WEEKLY', 11)).toBe('OVERDUE');
    expect(rateStatus('WEEKLY', null)).toBe('MISSING');
    expect(staleDaysFor('CEMENT')).toBe(3);
    expect(staleDaysFor('TILES')).toBe(10);
  });

  it('due list groups by cadence and stage, and says when all is current', () => {
    const all = MARKET_RATE_ITEMS.map((i) => ({ key: i.key, age_days: 0 }));
    expect(formatDue(dueItems(all))).toBe('All rates are up to date.');
    const partial = all.filter((c) => c.key !== 'CEMENT' && c.key !== 'TILES').map((c) => (c.key === 'STEEL' ? { ...c, age_days: 2 } : c));
    const text = formatDue(dueItems(partial));
    expect(text).toContain('Daily: Cement (no rate yet), Steel (2 days old)');
    expect(text).toContain('Weekly, finishing: Tiles (floor & wall, material only) (no rate yet)');
    expect(text).not.toContain('Weekly, grey');
  });
});

describe('rate commands', () => {
  it.each([
    ['Rates due', { kind: 'DUE' }],
    ['rates status', { kind: 'DUE' }],
    ['Daily rates template', { kind: 'TEMPLATE', templates: ['DAILY'] }],
    ['Weekly grey rates template', { kind: 'TEMPLATE', templates: ['WEEKLY_GREY'] }],
    ['Weekly grey structure rates template', { kind: 'TEMPLATE', templates: ['WEEKLY_GREY'] }],
    ['Weekly finishing rates template', { kind: 'TEMPLATE', templates: ['WEEKLY_FINISHING'] }],
    ['Weekly rates template', { kind: 'TEMPLATE', templates: ['WEEKLY_GREY', 'WEEKLY_FINISHING'] }],
    ['Rates template', { kind: 'TEMPLATE', templates: ['DAILY', 'WEEKLY_GREY', 'WEEKLY_FINISHING'] }],
  ])('%s', (text, expected) => {
    expect(parseRateCommand(text)).toEqual(expected);
    expect(isMarketRateMessage(text)).toBe(true);
  });

  it('a normal rate message is not a command', () => {
    expect(parseRateCommand('Daily Rates\nCement: 1300 /bag')).toBeNull();
    expect(parseRateCommand('cement due')).toBeNull();
  });

  it('accepts the new headings and new items', () => {
    const r = parseMarketRateMessage('Weekly Rates - Grey Structure\nDate: 01-12-2026\nExcavation (khudai): 14 /cft\nShuttering labour: 45 /sqft');
    expect(r.rejected).toEqual([]);
    expect(r.lines.map((l) => l.item.key)).toEqual(['EXCAVATION', 'SHUTTERING_LABOUR']);
  });
});

describe('material and labour are separate lines', () => {
  it('reads the user example: tile 2000 per metre, floor labour 50, elevation labour 110', () => {
    const r = parseMarketRateMessage('Weekly Rates - Finishing\nTiles: 2000 /sqm\nTile labour: 50 /sqft\nElevation tile labour: 110 /sqft');
    expect(r.rejected).toEqual([]);
    const by = Object.fromEntries(r.lines.map((l) => [l.item.key, l.rate]));
    expect(by.TILES).toBeCloseTo(185.81, 2);
    expect(by.TILE_LABOUR).toBe(50);
    expect(by.ELEVATION_TILE_LABOUR).toBe(110);
  });

  it('"per meter" means square metre for tiles and running metre for length items', () => {
    const t = parseMarketRateMessage('Daily Rates\nElevation tiles: 3000 per meter');
    expect(t.lines[0].item.key).toBe('ELEVATION_TILES');
    expect(t.lines[0].rate).toBeCloseTo(278.71, 2);
    const p = parseMarketRateMessage('Weekly Rates\nPlumbing pipes & fittings: 500 /meter');
    expect(p.lines[0].rate).toBeCloseTo(152.4, 1);
  });

  it('a square-metre rate is refused for items not priced by area', () => {
    const r = parseMarketRateMessage('Daily Rates\nCement: 1300 /sqm');
    expect(r.lines).toEqual([]);
    expect(r.rejected).toHaveLength(1);
  });

  it('every material that has a labour rate has its own labour line', () => {
    const keys = new Set(MARKET_RATE_ITEMS.map((i) => i.key));
    for (const k of ['TILES', 'TILE_LABOUR', 'ELEVATION_TILES', 'ELEVATION_TILE_LABOUR', 'CHIPS', 'CHIPS_LABOUR', 'MARBLE', 'MARBLE_LABOUR', 'WOOD', 'CARPENTER_LABOUR', 'WOOD_POLISH_LABOUR', 'PAINT_MATERIAL', 'PAINT_LABOUR']) {
      expect(keys.has(k)).toBe(true);
    }
  });

  it('new labour and elevation lines carry no forecast weight', () => {
    for (const k of ['ELEVATION_TILES', 'ELEVATION_TILE_LABOUR', 'CHIPS_LABOUR', 'MARBLE_LABOUR']) {
      expect(MARKET_RATE_ITEMS.find((i) => i.key === k)!.ref_cost).toBe(0);
    }
  });
});

import { effectiveMarketRates } from './market-rate-combine';

describe('every supplied-and-fitted item has its own labour line', () => {
  const q = (key: string, rate: number, date = '2026-12-02', age = 0) => ({ key, label: key, unit: 'x', rate, rate_date: date, carried_forward: age > 0, age_days: age, quote_id: `q-${key}` });

  it('each item with a labourKey points at a real labour line', () => {
    const keys = new Set(MARKET_RATE_ITEMS.map((i) => i.key));
    const withLabour = MARKET_RATE_ITEMS.filter((i) => i.labourKey);
    expect(withLabour.map((i) => i.key).sort()).toEqual(['ALUMINIUM_WINDOWS', 'DOORS', 'FALSE_CEILING', 'GATE', 'STAIR_RAILING', 'WINDOW_GRILLS']);
    for (const i of withLabour) {
      expect(keys.has(i.labourKey!)).toBe(true);
      expect(MARKET_RATE_ITEMS.find((x) => x.key === i.labourKey)!.unit).toBe(i.unit);
    }
    for (const k of ['KITCHEN_CABINETS_LABOUR', 'WARDROBES_LABOUR']) expect(keys.has(k)).toBe(true);
  });

  it('prices material + labour together, keeps both quote ids and the older date', () => {
    const out = effectiveMarketRates([q('DOORS', 9000, '2026-12-02'), q('DOOR_FITTING_LABOUR', 1500, '2026-12-01', 1)] as any);
    const d = out.find((c) => c.key === 'DOORS')!;
    expect(d.rate).toBe(10500);
    expect(d.rate_date).toBe('2026-12-01');
    expect(d.age_days).toBe(1);
    expect(d.extra_quote_ids).toEqual(['q-DOOR_FITTING_LABOUR']);
  });

  it('leaves the item out until both parts exist, so it is never repriced from half a figure', () => {
    expect(effectiveMarketRates([q('DOORS', 9000)] as any).some((c) => c.key === 'DOORS')).toBe(false);
    expect(effectiveMarketRates([q('DOOR_FITTING_LABOUR', 1500)] as any).some((c) => c.key === 'DOORS')).toBe(false);
  });

  it('ignores an old complete-price quote so labour is never counted twice', () => {
    const out = effectiveMarketRates([q('DOORS', 15000, '2026-11-20', 12), q('DOOR_FITTING_LABOUR', 1500)] as any);
    expect(out.some((c) => c.key === 'DOORS')).toBe(false);
  });

  it('items without a labour pair pass through unchanged', () => {
    const c = q('CEMENT', 1300);
    expect(effectiveMarketRates([c] as any)).toEqual([c]);
  });
});

describe('tiles are quoted per square metre', () => {
  it('template shows /sqm for tile material and /sqft for tile labour', () => {
    const t = RATE_TEMPLATES.WEEKLY_FINISHING;
    expect(t).toContain('Tiles (floor & wall, material only): ___ /meter');
    expect(t).toContain('Elevation tiles (material only): ___ /meter');
    expect(t).toContain('Tile labour (floor & wall): ___ /sqft');
    expect(t).toContain('Elevation tile labour: ___ /sqft');
  });

  it('a tile rate with no unit is read as per meter (square metre)', () => {
    const r = parseMarketRateMessage('Weekly Rates - Finishing\nTiles: 2000\nElevation tiles: 3,000');
    expect(r.lines[0].rate).toBeCloseTo(185.81, 2);
    expect(r.lines[0].entered).toBe('2,000/meter');
    expect(r.lines[1].rate).toBeCloseTo(278.71, 2);
  });

  it('labour with no unit stays per sq ft, and an explicit /sqft on tiles is respected', () => {
    const r = parseMarketRateMessage('Weekly Rates - Finishing\nTile labour: 50\nTiles: 190 /sqft');
    expect(r.lines.find((l) => l.item.key === 'TILE_LABOUR')!.rate).toBe(50);
    expect(r.lines.find((l) => l.item.key === 'TILES')!.rate).toBe(190);
  });

  it('the filled template reads back with no errors', () => {
    const r = parseMarketRateMessage(RATE_TEMPLATES.WEEKLY_FINISHING.replace(/___/g, '100'));
    expect(r.rejected.filter((x) => !/looks wrong|appears twice/.test(x.reason))).toEqual([]);
  });
});

describe('steel is quoted per ton', () => {
  it('the daily template shows steel per ton; other steel lines stay per kg', () => {
    expect(RATE_TEMPLATES.DAILY).toContain('Steel: ___ /ton');
    expect(RATE_TEMPLATES.WEEKLY_GREY).toContain('Steel fixing labour: ___ /kg');
    expect(RATE_TEMPLATES.WEEKLY_FINISHING).toContain('Steel work, other (chokhats, back grill): ___ /kg');
  });
  it('converts a per-ton rate to per kg, with or without the unit', () => {
    const a = parseMarketRateMessage('Daily Rates\nSteel: 235000 /ton');
    const b = parseMarketRateMessage('Daily Rates\nSteel: 235,000');
    const c = parseMarketRateMessage('Daily Rates\nSteel: 235 /kg');
    expect(a.lines[0].rate).toBe(235);
    expect(a.lines[0].entered).toBe('235,000/ton');
    expect(b.lines[0].rate).toBe(235);
    expect(c.lines[0].rate).toBe(235);
  });
  it('the filled daily template reads back with no errors', () => {
    const r = parseMarketRateMessage(RATE_TEMPLATES.DAILY.replace('Cement: ___', 'Cement: 1300').replace('Bricks: ___', 'Bricks: 22').replace('Sand: ___', 'Sand: 78').replace('Crush: ___', 'Crush: 96').replace('Steel: ___', 'Steel: 235000'));
    expect(r.rejected).toEqual([]);
    expect(r.lines).toHaveLength(5);
  });
});
