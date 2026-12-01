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
    expect(text).toContain('Weekly, finishing: Tiles (no rate yet)');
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
