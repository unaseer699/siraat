import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { BoqRequest, BoqResponse, BoqLineItem, BoqItemKey } from '@siraat/shared-types';
import { ConstructionIntelligenceService } from './construction-intelligence.service';
import { ConstructionEstimateEntity } from './entities/construction-estimate.entity';
import { MaterialRateEntity } from './entities/material-rate.entity';
import { computeMaterialRateIsStale } from './staleness';
import { MarketRateService } from './market-rate.service';
import { computeWholeHouse } from './whole-house-estimate';
import { effectiveMarketRates } from './market-rate-combine';
import {
  BOQ_ITEM_KEYS,
  BOQ_ITEM_LABELS,
  BOQ_ITEM_UNITS,
  BOQ_MAJOR_ITEM_KEYS,
  BOQ_UNAVAILABLE_ITEM_NOTES,
  ESTIMATE_STALENESS_THRESHOLD_DAYS,
  computeBoqQuantity,
  computeExcavationCft,
  basementAreaSqft,
  BASEMENT_STRUCTURE_FACTOR,
  isBoqItemAvailable,
  matchBoqItemKey,
  rateUnitFactor,
  round2,
  toSqft,
} from './boq-catalog';

// Siraat's own daily market rates (WhatsApp / admin) are Islamabad-Rawalpindi
// prices, so they feed estimates for those two cities only, and only for the
// core materials the BOQ prices.
const DAILY_RATE_CITIES = new Set(['islamabad', 'rawalpindi']);
// Islamabad and Rawalpindi are one market (same rates, same cached estimate).
function marketCities(city: string): string[] {
  const c = city.trim().toLowerCase();
  return DAILY_RATE_CITIES.has(c) ? [...DAILY_RATE_CITIES] : [c];
}
// Daily-rate item key -> BOQ item it prices.
const DAILY_RATE_ITEMS: Readonly<Record<string, BoqItemKey>> = {
  CEMENT: 'CEMENT',
  STEEL: 'STEEL',
  BRICKS: 'BRICKS',
  SAND: 'SAND',
  CRUSH: 'CRUSH',
  DOORS: 'DOORS',
  ALUMINIUM_WINDOWS: 'WINDOWS',
  ELECTRICAL_ROUGH_IN: 'ELECTRICAL_ROUGH_IN',
  PLUMBING_ROUGH_IN: 'PLUMBING_ROUGH_IN',
  PAINT_MATERIAL: 'PAINT',
  EXCAVATION: 'EXCAVATION',
};

@Injectable()
export class EstimatesService {
  private readonly logger = new Logger(EstimatesService.name);

  constructor(
    private readonly ciSvc: ConstructionIntelligenceService,
    @InjectRepository(ConstructionEstimateEntity)
    private readonly estimateRepo: Repository<ConstructionEstimateEntity>,
    @Optional() private readonly marketRates?: MarketRateService,
  ) {}

  async getEstimate(req: BoqRequest): Promise<BoqResponse> {
    const base = await this.getBoqEstimate(req);
    return this.attachWholeHouse(base, req);
  }

  // Added after the (cacheable) BOQ so it always reflects today's rates.
  private async attachWholeHouse(resp: BoqResponse, req: BoqRequest): Promise<BoqResponse> {
    if (resp.state === 'NOT_COVERED') return resp;
    const regional = DAILY_RATE_CITIES.has(req.city.trim().toLowerCase());
    let market: Awaited<ReturnType<MarketRateService['currentRates']>> = [];
    let baselines: Record<string, { rate: number | null }> = {};
    if (regional && this.marketRates) {
      try {
        market = effectiveMarketRates(await this.marketRates.currentRates());
        baselines = await this.marketRates.baselines();
      } catch {
        market = [];
      }
    }
    const bArea = basementAreaSqft(resp.area_sqft, resp.floors, resp.basement);
    const basement =
      bArea > 0
        ? {
            areaSqft: bArea,
            structureFactor: BASEMENT_STRUCTURE_FACTOR,
            excavationRatio:
              computeExcavationCft(resp.area_sqft, resp.floors, true) / Math.max(computeExcavationCft(resp.area_sqft, resp.floors, false), 1),
          }
        : undefined;
    const whole_house = computeWholeHouse({ areaSqft: resp.area_sqft, finishLevel: resp.finish_level, market, baselines, basement });
    if (!regional) {
      whole_house.notes.push(`Priced at Islamabad reference prices; ${req.city} prices may differ.`);
    }
    return { ...resp, whole_house };
  }

  private async getBoqEstimate(req: BoqRequest): Promise<BoqResponse> {
    const areaSqft = round2(toSqft(req.area, req.area_unit));

    // Reuse a cached estimate within the staleness window — same pattern as
    // ScoringService.computeAndSave. Trade-off accepted there too: a fresher
    // material rate entered mid-window won't be picked up until the cached
    // estimate itself expires. Keyed on the CONVERTED sqft figure (not the
    // raw area/area_unit the user typed) so "10 marla" and "2250 sqft" hit
    // the same cache row.
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - ESTIMATE_STALENESS_THRESHOLD_DAYS);
    const existing = await this.estimateRepo
      .createQueryBuilder('e')
      .where('LOWER(e.city) IN (:...cities)', { cities: marketCities(req.city) })
      .andWhere('e.area_sqft = :areaSqft', { areaSqft })
      .andWhere('e.floors = :floors', { floors: req.floors })
      .andWhere('e.basement = :basement', { basement: req.basement })
      .andWhere('e.finish_level = :finishLevel', { finishLevel: req.finish_level })
      .andWhere('e.is_stale = false')
      .orderBy('e.computed_at', 'DESC')
      .getOne();
    const useDaily = DAILY_RATE_CITIES.has(req.city.trim().toLowerCase()) && this.marketRates !== undefined;
    let newerRates = false;
    if (existing && useDaily) {
      try {
        const latest = await this.marketRates!.latestQuoteAt();
        newerRates = latest !== null && latest > existing.computed_at;
      } catch {
        newerRates = false;
      }
    }
    if (existing && existing.computed_at > cutoff && !newerRates) {
      // A cached Islamabad estimate also serves Rawalpindi; show the city asked for.
      return { ...this.toResponse(existing), city: req.city } as BoqResponse;
    }

    // Quantities never depend on rate coverage (pure geometry/ratio math), so
    // — unlike the retired grey-structure-only estimate — there is no
    // "nothing to compute" condition here; rates are looked up per line item
    // below, independently of whether any exist at all for this city.
    const rates = await this.ciSvc.listRawRatesForCity(req.city);
    if (useDaily) rates.push(...(await this.dailyMarketRatesAsRates(req.city, areaSqft, req)));
    return this.computeAndSave(req, areaSqft, rates);
  }

  // Today's daily market rates (carried forward when a day has no new quote)
  // presented as first-party FIELD_REPORTED rates, so the normal staleness
  // rule still applies to a rate that has not been refreshed for too long.
  // Their id is the market-rate quote FACT, which becomes a derived_from entry.
  private async dailyMarketRatesAsRates(city: string, areaSqft: number, req: BoqRequest): Promise<MaterialRateEntity[]> {
    try {
      const current = effectiveMarketRates((await this.marketRates?.currentRates()) ?? []);
      let baselines: Awaited<ReturnType<MarketRateService['baselines']>> = {};
      try {
        baselines = (await this.marketRates?.baselines()) ?? {};
      } catch {
        baselines = {};
      }
      const today = new Date().toISOString().slice(0, 10);
      const toRate = (key: string, price: number, id: string, date: string, source: string, extraIds: string[] = []): MaterialRateEntity => {
        const item = DAILY_RATE_ITEMS[key];
        let unitPrice = price;
        // Paint material is quoted per sq ft of covered area; the BOQ counts
        // litres, so convert using the same area and litres the BOQ uses.
        if (key === 'PAINT_MATERIAL') {
          const litres = computeBoqQuantity('PAINT', areaSqft, req.floors, req.basement, 'STANDARD');
          unitPrice = litres && litres > 0 ? (price * (areaSqft + basementAreaSqft(areaSqft, req.floors, req.basement))) / litres : 0;
        }
        return {
          id,
          material_name: BOQ_ITEM_LABELS[item],
          unit: BOQ_ITEM_UNITS[item],
          price: unitPrice,
          city,
          source_tier: 'FIELD_REPORTED',
          source_name: source,
          source_contact: null,
          supplier_id: null,
          recorded_date: date,
          record_type: 'FACT',
          is_stale: false,
          // Other quotes a combined material + labour rate is built from.
          extra_ids: extraIds,
        } as unknown as MaterialRateEntity;
      };
      const out: MaterialRateEntity[] = [];
      const quoted = new Set<string>();
      for (const c of current) {
        if (!(c.key in DAILY_RATE_ITEMS)) continue;
        quoted.add(c.key);
        out.push(toRate(c.key, c.rate, c.quote_id, c.rate_date, 'Siraat daily market rates', c.extra_quote_ids));
      }
      // No quote yet for an item: use the completed reference house's own rate
      // (clearly labelled) so the estimate is not left blank.
      for (const key of Object.keys(DAILY_RATE_ITEMS)) {
        if (quoted.has(key)) continue;
        const base = baselines[key];
        if (!base || base.rate === null || base.source !== 'REFERENCE') continue;
        out.push(toRate(key, base.rate, `reference:${key}`, today, 'Zoraiz One reference house rate (no recent quote)'));
      }
      return out;
    } catch (err) {
      this.logger.warn(`Daily market rates unavailable for estimate: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  private async computeAndSave(
    req: BoqRequest,
    areaSqft: number,
    rates: MaterialRateEntity[],
  ): Promise<BoqResponse> {
    const now = new Date();

    const lineItems: BoqLineItem[] = [];
    const missingMajorItems: string[] = [];
    const derivedFrom: string[] = [];

    for (const key of BOQ_ITEM_KEYS) {
      const isMajor = (BOQ_MAJOR_ITEM_KEYS as readonly BoqItemKey[]).includes(key);
      const itemName = BOQ_ITEM_LABELS[key];
      const unit = BOQ_ITEM_UNITS[key];

      // Step 0 Tier C — no standard ratio exists for this item anywhere.
      // Never looked up against a rate: there's no quantity to price.
      if (!isBoqItemAvailable(key)) {
        lineItems.push({
          item_key: key,
          item_name: itemName,
          unit,
          quantity: null,
          unit_rate: null,
          subtotal: null,
          source_tier: null,
          source_name: null,
          recorded_date: null,
          is_stale: false,
          is_major: isMajor,
          available: false,
          notes: BOQ_UNAVAILABLE_ITEM_NOTES[key] ?? null,
        });
        continue;
      }

      const quantity = computeBoqQuantity(key, areaSqft, req.floors, req.basement, req.finish_level)!;
      const best = this.selectBestRate(rates, key, now);

      if (!best) {
        if (isMajor) missingMajorItems.push(itemName);
        lineItems.push({
          item_key: key,
          item_name: itemName,
          unit,
          quantity,
          unit_rate: null,
          subtotal: null,
          source_tier: null,
          source_name: null,
          recorded_date: null,
          // A line's is_stale describes its rate. With no rate there is nothing
          // to be stale; "no rate" is already told by unit_rate: null and, for
          // a major item, by missing_major_items plus the estimate-level is_stale.
          is_stale: false,
          is_major: isMajor,
          available: true,
          notes: null,
        });
        continue;
      }

      // Price per BOQ unit. For example, a steel rate per ton is divided by
      // 1000 to price a quantity in kg. The factor is 1 when the units match.
      // The subtotal uses the unrounded per-unit price, so rounding the
      // displayed rate never shifts the line total.
      const pricePerBoqUnit = Number(best.rate.price) / best.factor;
      const unitRate = round2(pricePerBoqUnit);
      const subtotal = round2(quantity * pricePerBoqUnit);
      if (!String(best.rate.id).startsWith('reference:')) derivedFrom.push(best.rate.id, ...((best.rate as unknown as { extra_ids?: string[] }).extra_ids ?? []));
      lineItems.push({
        item_key: key,
        item_name: itemName,
        unit,
        quantity,
        unit_rate: unitRate,
        subtotal,
        source_tier: best.rate.source_tier,
        source_name: best.rate.source_name,
        recorded_date: best.rate.recorded_date,
        is_stale: false,
        is_major: isMajor,
        available: true,
        notes: null,
      });
    }

    const freshMajorCount = BOQ_MAJOR_ITEM_KEYS.length - missingMajorItems.length;
    const supplierVerifiedCount = lineItems.filter((li) => li.source_tier === 'SUPPLIER_VERIFIED').length;
    // Simple, documented formula (not a black box): coverage across the 6
    // major items is the base signal, with a small bonus for higher-tier
    // sourcing — same shape as ScoringService's evidence-count docBonus.
    const confidenceScore = parseFloat(
      Math.max(
        0,
        Math.min(1, freshMajorCount / BOQ_MAJOR_ITEM_KEYS.length + Math.min(supplierVerifiedCount * 0.02, 0.1)),
      ).toFixed(4),
    );

    const isFull = missingMajorItems.length === 0;
    // Sums every line item that has a subtotal (major AND non-major, e.g.
    // Excavation once priced) — the "major" gate only decides WHETHER a
    // grand total is shown at all, not which subtotals it includes.
    const summedSubtotal = round2(lineItems.reduce((sum, li) => sum + (li.subtotal ?? 0), 0));
    const totalEstimate = isFull ? summedSubtotal : null;
    const partialSubtotal = isFull ? null : summedSubtotal;

    const entity = this.estimateRepo.create({
      city: req.city,
      area: req.area,
      area_unit: req.area_unit,
      area_sqft: areaSqft,
      floors: req.floors,
      basement: req.basement,
      finish_level: req.finish_level,
      state: isFull ? 'FULL' : 'DEGRADED_SUCCESS',
      line_items: lineItems,
      total_estimate: totalEstimate,
      partial_subtotal: partialSubtotal,
      missing_major_items: missingMajorItems,
      confidence_score: confidenceScore,
      is_stale: !isFull,
      staleness_threshold_days: ESTIMATE_STALENESS_THRESHOLD_DAYS,
      derived_from: derivedFrom,
      // Always null — see ConstructionEstimateEntity.affiliation_disclosure comment.
      affiliation_disclosure: null,
      record_type: 'GENERATED',
      extended_attributes: null,
    });
    const saved = await this.estimateRepo.save(entity);
    return this.toResponse(saved);
  }

  // MOST RECENT non-stale rate for the item, preferring SUPPLIER_VERIFIED
  // over MARKET_REFERENCE when both exist. Staleness is recomputed here (not
  // read off the stored MaterialRate.is_stale flag) so freshness reflects "as
  // of now", not "as of the day the rate was entered". A rate whose unit is
  // neither the BOQ unit nor a listed conversion (RATE_UNIT_CONVERSIONS) is
  // treated exactly like no rate at all. It is logged, never guessed at.
  // Never called for a Tier C item (available=false).
  private selectBestRate(
    rates: MaterialRateEntity[],
    key: BoqItemKey,
    now: Date,
  ): { rate: MaterialRateEntity; factor: number } | null {
    const usable: { rate: MaterialRateEntity; factor: number }[] = [];
    for (const r of rates) {
      if (matchBoqItemKey(r.material_name) !== key) continue;
      if (computeMaterialRateIsStale(r.recorded_date, r.source_tier, now)) continue;
      const factor = rateUnitFactor(key, r.unit);
      if (factor === null) {
        this.logger.warn(
          `Skipped rate ${r.id} ("${r.material_name}", ${r.city}) for ${key}: rate unit "${r.unit}" ` +
            `has no listed conversion to BOQ unit "${BOQ_ITEM_UNITS[key]}". Item shown as "Rate not yet ` +
            `available". If "${r.unit}" is a genuine fixed equivalent, add it to RATE_UNIT_CONVERSIONS ` +
            `(boq-catalog.ts) — see REVIEW_BACKLOG #20.`,
        );
        continue;
      }
      usable.push({ rate: r, factor });
    }
    if (usable.length === 0) return null;

    const supplierVerified = usable.filter((u) => u.rate.source_tier === 'SUPPLIER_VERIFIED');
    const pool = supplierVerified.length > 0 ? supplierVerified : usable;
    return pool.reduce((latest, u) => (u.rate.recorded_date > latest.rate.recorded_date ? u : latest));
  }

  private toResponse(e: ConstructionEstimateEntity): BoqResponse {
    const shared = {
      id: e.id,
      city: e.city,
      area: Number(e.area),
      area_unit: e.area_unit,
      area_sqft: Number(e.area_sqft),
      floors: e.floors,
      basement: e.basement,
      finish_level: e.finish_level,
      line_items: e.line_items,
      confidence_score: Number(e.confidence_score),
      staleness_threshold_days: e.staleness_threshold_days,
      affiliation_disclosure: e.affiliation_disclosure,
      derived_from: e.derived_from,
      record_type: e.record_type,
      computed_at: e.computed_at.toISOString(),
    };

    if (e.state === 'FULL') {
      return {
        ...shared,
        state: 'FULL',
        is_stale: false,
        total_estimate: Number(e.total_estimate),
      };
    }

    return {
      ...shared,
      state: 'DEGRADED_SUCCESS',
      is_stale: true,
      total_estimate: null,
      partial_subtotal: e.partial_subtotal === null ? null : Number(e.partial_subtotal),
      missing_major_items: e.missing_major_items,
    };
  }
}
