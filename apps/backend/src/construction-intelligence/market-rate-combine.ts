import { MARKET_RATE_ITEMS } from './market-rate-catalog';
import type { CurrentMarketRate } from './market-rate.service';

// Until Dec 2026 these items were quoted as one complete (material + labour)
// price. They are now two lines. A quote dated before the split is a complete
// price, so adding labour to it would count the labour twice: it is ignored
// until a new material-only quote arrives.
export const SPLIT_DATE = '2026-12-01';

const round2 = (n: number) => Math.round(n * 100) / 100;

// Rates as the forecast and the BOQ should price them. An item with a labour
// line (doors, aluminium windows, gate, stair railing, window grills, false
// ceiling) is priced as material + labour, against the complete price paid on
// the reference house. With either half missing it is left out, so it stays at
// its reference price instead of being repriced from half a figure.
export function effectiveMarketRates(current: CurrentMarketRate[]): CurrentMarketRate[] {
  const byKey = new Map(current.map((c) => [c.key, c]));
  const out: CurrentMarketRate[] = [];
  for (const c of current) {
    const item = MARKET_RATE_ITEMS.find((i) => i.key === c.key);
    if (!item?.labourKey) {
      out.push(c);
      continue;
    }
    const lab = byKey.get(item.labourKey);
    if (!lab || c.rate_date < SPLIT_DATE) continue;
    out.push({
      ...c,
      label: item.fullLabel ?? c.label,
      rate: round2(c.rate + lab.rate),
      rate_date: c.rate_date < lab.rate_date ? c.rate_date : lab.rate_date,
      carried_forward: c.carried_forward || lab.carried_forward,
      age_days: Math.max(c.age_days, lab.age_days),
      extra_quote_ids: [lab.quote_id],
    });
  }
  return out;
}
