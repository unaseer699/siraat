import { Injectable, Optional } from '@nestjs/common';
import type { BoqItemKey, BoqFloors, BoqResponse, FinishLevel } from '@siraat/shared-types';
import { ConstructionProjectService } from './construction-project.service';
import { ProjectForecastService } from './project-forecast.service';
import { EstimatesService } from './estimates.service';
import { MarketRateService } from './market-rate.service';
import { SQFT_PER_SQM } from './market-rate-catalog';
import { BOQ_ITEM_LABELS, BOQ_ITEM_UNITS, ESTIMATE_STALENESS_THRESHOLD_DAYS, matchBoqItemKey, round2 } from './boq-catalog';

// LIVE BOQ — one project's real purchases set against the reviewed BOQ
// quantities, with what is still to buy priced at today's rates.
//
// Nothing here changes the estimator: planned quantities and today's unit
// rates come straight from EstimatesService (the same reviewed ratios and the
// same rate selection), and purchases come straight from the project's ACTIVE
// expenses. The result is GENERATED and never stored (CLAUDE.md law 3).

// Expense unit -> how many BOQ units one expense unit holds, per BOQ item.
// A purchase is only counted when its unit is listed here; there is no
// guessing (same policy as RATE_UNIT_CONVERSIONS in boq-catalog.ts).
const EXPENSE_UNIT_FACTORS: Partial<Record<BoqItemKey, Record<string, number>>> = {
  CEMENT: { BAG: 1 },
  STEEL: { KG: 1, TON: 1000 },
  BRICKS: { PCS: 1 },
  SAND: { CFT: 1 },
  CRUSH: { CFT: 1 },
  PAINT: { LTR: 1 },
  EXCAVATION: { CFT: 1 },
  DOORS: { PCS: 1 },
  WINDOWS: { SFT: 1 },
};

// Design bricks (decorative) are not part of the structural brick count.
const NOT_STRUCTURAL = /design|kinghar/i;

// Tiles are not a BOQ item (no planned quantity), but they are tracked from
// purchases. Material and labour stay separate: tile material is bought by the
// meter (a square metre), tile labour is paid per sq ft.
export function tileKindOf(description: string, kind: string | null): 'TILES' | 'TILE_LABOUR' | null {
  if (!/tile|tiling/i.test(description)) return null;
  if (/adhesive|glue|grout|fix\b|cement|elevation/i.test(description) && !/labou?r/i.test(description)) return null;
  if (kind === 'FEE') return null;
  if (kind === 'LABOUR' || /labou?r|mistri|fitting|laying/i.test(description)) return 'TILE_LABOUR';
  return 'TILES';
}

export interface LiveBoqLine {
  item_key: string;
  item_name: string;
  unit: string;
  planned_quantity: number | null;
  bought_quantity: number;
  remaining_quantity: number | null;
  over_plan_quantity: number;
  spent: number;
  average_paid_rate: number | null;
  today_rate: number | null;
  rate_source: string | null;
  rate_date: string | null;
  remaining_cost: number | null;
  projected_cost: number | null;
  // Tiles are bought by the meter: the same figures in meters (1 meter = 1 square metre).
  alt?: { unit: string; bought_quantity: number; average_paid_rate: number | null; today_rate: number | null };
}

export interface LiveBoqResponse {
  state: 'FULL' | 'DEGRADED_SUCCESS' | 'NOT_COVERED';
  record_type: 'GENERATED';
  derived_from: string[];
  project: { id: string; name: string; city: string; area_sqft: number | null; floors: number | null; basement: boolean; finish_level: string | null } | null;
  lines: LiveBoqLine[];
  totals: { spent: number; remaining_cost: number | null; projected_cost: number | null; lines_without_rate: number };
  untracked: { count: number; amount: number };
  confidence_score: number;
  is_stale: boolean;
  staleness_threshold_days: number;
  affiliation_disclosure: string | null;
  notes: string[];
  computed_at: string;
}

interface Layoutish {
  area: number;
  floors: BoqFloors;
  basement: boolean;
  finish: FinishLevel;
}

// Covered area above ground plus floor count and basement, from the confirmed
// layout. The estimator adds the basement itself, so basement floors are left
// out of the area passed in.
export function layoutToBoqInput(
  floors: { name: string; area_sqft: number }[],
  layoutFinish: string,
): Layoutish | null {
  const basement = floors.some((f) => /basement/i.test(f.name));
  const above = floors.filter((f) => !/basement/i.test(f.name));
  const area = above.reduce((s, f) => s + (Number(f.area_sqft) || 0), 0);
  if (above.length === 0 || area <= 0) return null;
  const count = Math.min(above.length, 3) as BoqFloors;
  const finish: FinishLevel = layoutFinish === 'BASIC' ? 'ECONOMY' : layoutFinish === 'PREMIUM' ? 'PREMIUM' : 'STANDARD';
  return { area, floors: count, basement, finish };
}

@Injectable()
export class LiveBoqService {
  constructor(
    private readonly projects: ConstructionProjectService,
    private readonly forecast: ProjectForecastService,
    private readonly estimates: EstimatesService,
    @Optional() private readonly marketRates?: MarketRateService,
  ) {}

  async get(projectId: string): Promise<LiveBoqResponse | null> {
    const full = await this.projects.getProjectWithSectionsAndExpenses(projectId);
    if (!full) return null;
    const city = (full.city ?? '').trim() || 'Islamabad';
    const layout = await this.forecast.getLayout(projectId);
    const confirmed = layout && layout.status === 'CONFIRMED' ? layout : null;
    const input = confirmed ? layoutToBoqInput(confirmed.floors, confirmed.finish_level) : null;

    // Planned quantities and today's rates come from the estimator.
    let est: BoqResponse | null = null;
    if (input) {
      est = await this.estimates.getEstimate({
        city,
        area: input.area,
        area_unit: 'SQFT',
        floors: input.floors,
        basement: input.basement,
        finish_level: input.finish,
      });
      if (est.state === 'NOT_COVERED') est = null;
    }
    const estLine = new Map(est?.line_items.map((li) => [li.item_key, li]) ?? []);

    // Real purchases, ACTIVE only, matched to a BOQ item by description + unit.
    const bought = new Map<BoqItemKey, { qty: number; amount: number }>();
    const tiles = new Map<'TILES' | 'TILE_LABOUR', { sqft: number; amount: number }>();
    const derived: string[] = [];
    let untrackedCount = 0;
    let untrackedAmount = 0;
    for (const s of full.sections) {
      for (const e of s.expenses ?? []) {
        if (e.status !== 'ACTIVE') continue;
        const tile = tileKindOf(e.description, e.kind);
        if (tile) {
          const f = e.unit === 'SQM' ? SQFT_PER_SQM : e.unit === 'SFT' ? 1 : null;
          if (!e.quantity || !(e.quantity > 0) || f === null) {
            untrackedCount += 1;
            untrackedAmount += e.amount;
          } else {
            const cur = tiles.get(tile) ?? { sqft: 0, amount: 0 };
            cur.sqft += e.quantity * f;
            cur.amount += e.amount;
            tiles.set(tile, cur);
            derived.push(e.id);
          }
          continue;
        }
        const key = matchBoqItemKey(e.description);
        if (!key || NOT_STRUCTURAL.test(e.description)) continue;
        if (e.kind === 'LABOUR' && key !== 'EXCAVATION') continue;
        if (e.kind === 'FEE') continue;
        const factor = e.unit ? EXPENSE_UNIT_FACTORS[key]?.[e.unit] : undefined;
        if (!e.quantity || !(e.quantity > 0) || factor === undefined) {
          // Looks like a BOQ item but has no usable quantity and unit.
          untrackedCount += 1;
          untrackedAmount += e.amount;
          continue;
        }
        const cur = bought.get(key) ?? { qty: 0, amount: 0 };
        cur.qty += e.quantity * factor;
        cur.amount += e.amount;
        bought.set(key, cur);
        derived.push(e.id);
      }
    }

    const keys = new Set<BoqItemKey>([...bought.keys(), ...[...estLine.values()].filter((l) => l.available).map((l) => l.item_key)]);
    const lines: LiveBoqLine[] = [];
    for (const key of keys) {
      const plan = estLine.get(key);
      const b = bought.get(key) ?? { qty: 0, amount: 0 };
      const planned = plan?.available ? plan.quantity : null;
      const rate = plan?.unit_rate ?? null;
      const remaining = planned === null ? null : Math.max(planned - b.qty, 0);
      const remainingCost = remaining !== null && rate !== null ? round2(remaining * rate) : null;
      lines.push({
        item_key: key,
        item_name: BOQ_ITEM_LABELS[key],
        unit: BOQ_ITEM_UNITS[key],
        planned_quantity: planned,
        bought_quantity: round2(b.qty),
        remaining_quantity: remaining === null ? null : round2(remaining),
        over_plan_quantity: planned !== null ? round2(Math.max(b.qty - planned, 0)) : 0,
        spent: round2(b.amount),
        average_paid_rate: b.qty > 0 ? round2(b.amount / b.qty) : null,
        today_rate: rate,
        rate_source: plan?.source_name ?? null,
        rate_date: plan?.recorded_date ?? null,
        remaining_cost: remainingCost,
        projected_cost: remainingCost === null ? null : round2(b.amount + remainingCost),
      });
    }
    const order = Object.keys(BOQ_ITEM_LABELS);
    lines.sort((a, b) => order.indexOf(a.item_key) - order.indexOf(b.item_key));
    if (tiles.size > 0) {
      let market: Awaited<ReturnType<MarketRateService['currentRates']>> = [];
      try {
        market = (await this.marketRates?.currentRates()) ?? [];
      } catch {
        market = [];
      }
      for (const [k, t] of tiles) {
        const m = market.find((x) => x.key === k);
        const avg = t.sqft > 0 ? round2(t.amount / t.sqft) : null;
        lines.push({
          item_key: k,
          item_name: k === 'TILES' ? 'Tiles, material (bought by the meter)' : 'Tile labour (per sq ft)',
          unit: 'sq ft',
          planned_quantity: null,
          bought_quantity: round2(t.sqft),
          remaining_quantity: null,
          over_plan_quantity: 0,
          spent: round2(t.amount),
          average_paid_rate: avg,
          today_rate: m ? m.rate : null,
          rate_source: m ? 'Siraat daily market rates' : null,
          rate_date: m ? m.rate_date : null,
          remaining_cost: null,
          projected_cost: null,
          ...(k === 'TILES'
            ? {
                alt: {
                  unit: 'meter',
                  bought_quantity: round2(t.sqft / SQFT_PER_SQM),
                  average_paid_rate: avg === null ? null : round2(t.amount / (t.sqft / SQFT_PER_SQM)),
                  today_rate: m ? round2(m.rate * SQFT_PER_SQM) : null,
                },
              }
            : {}),
        });
      }
    }

    const priced = lines.filter((l) => l.remaining_cost !== null);
    const withoutRate = lines.filter((l) => l.planned_quantity !== null && l.remaining_cost === null).length;
    const spent = round2(lines.reduce((s, l) => s + l.spent, 0));
    const complete = est !== null && withoutRate === 0 && priced.length > 0;
    const remainingTotal = complete ? round2(priced.reduce((s, l) => s + (l.remaining_cost ?? 0), 0)) : null;

    const notes: string[] = [
      'Remaining quantity is planned quantity minus what has been bought. Buying is not the same as using, and the planned quantities come from one reference house, so treat the remaining figures as a guide.',
    ];
    if (tiles.size > 0) notes.push('Tiles have no planned quantity (it depends on the floor plan), so they show what has been bought and what it cost. Tile material is shown per sq ft and per meter; labour is per sq ft.');
    if (!input) notes.push('The project layout is not confirmed yet, so planned quantities are not shown. Purchases are still listed.');
    if (est === null && input) notes.push('Planned quantities could not be computed for this project.');
    if (untrackedCount > 0) notes.push(`${untrackedCount} purchase${untrackedCount === 1 ? '' : 's'} (PKR ${Math.round(untrackedAmount).toLocaleString()}) look like BOQ items but have no quantity or a unit that cannot be matched, so they are not counted above.`);
    if (withoutRate > 0) notes.push(`${withoutRate} item${withoutRate === 1 ? ' has' : 's have'} no current rate, so the projected total is left out.`);
    if (est) {
      if (!['islamabad', 'rawalpindi'].includes(city.toLowerCase())) notes.push(`Rates are Islamabad reference prices; ${city} prices may differ.`);
    }

    const rateDerived = est ? est.derived_from : [];
    const state: LiveBoqResponse['state'] = !input || !est ? (lines.length > 0 ? 'DEGRADED_SUCCESS' : 'NOT_COVERED') : complete ? 'FULL' : 'DEGRADED_SUCCESS';
    return {
      state,
      record_type: 'GENERATED',
      derived_from: [...rateDerived, ...derived],
      project: { id: full.id, name: full.name, city, area_sqft: input?.area ?? null, floors: input?.floors ?? null, basement: input?.basement ?? false, finish_level: confirmed?.finish_level ?? null },
      lines,
      totals: { spent, remaining_cost: remainingTotal, projected_cost: remainingTotal === null ? null : round2(spent + remainingTotal), lines_without_rate: withoutRate },
      untracked: { count: untrackedCount, amount: round2(untrackedAmount) },
      confidence_score: est ? est.confidence_score : 0,
      is_stale: est ? est.is_stale : true,
      staleness_threshold_days: ESTIMATE_STALENESS_THRESHOLD_DAYS,
      // Rates come from Siraat's own market rates and directory data; no
      // affiliated entity feeds this payload.
      affiliation_disclosure: null,
      notes,
      computed_at: new Date().toISOString(),
    };
  }
}
