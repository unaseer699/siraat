import type { ExpenseKind, SectionCategory } from '@siraat/shared-types';

// A plain-words backstop for the smart reader. The AI picks the section for each
// expense line; when it fails, times out or answers "none", the line used to fall
// into Miscellaneous (only cement was caught). These rules catch the common,
// unambiguous words so bricks, refreshment, chokhats and the like land in the
// right section even then. The owner's own learned rules and the AI's answer
// still come first; this only fills the gap.

export interface CategoryHint {
  category: SectionCategory;
  kind: ExpenseKind | null;
}

const LABOUR = /labou?r|mistri|majdoor|mazdoor/i;

// Order matters: the first rule that matches wins, so the specific ones
// (shuttering, steel fixing, contractor) come before the generic ones.
const RULES: { test: RegExp; category: SectionCategory; kind?: ExpenseKind }[] = [
  { test: /\bshuttering|centering|centring|formwork\b/i, category: 'SHUTTERING' },
  { test: /steel\s*fixing|bar\s*bending|steel\s*fixer/i, category: 'STEEL_FIXING' },
  { test: /\bcontractor\b/i, category: 'GENERAL_CONTRACTOR' },
  { test: /\bgera\b|\bgara\b|compaction/i, category: 'MASON_GREY_STRUCTURE' },
  { test: /\bmason|masonry|mistri/i, category: 'MASON_LABOUR', kind: 'LABOUR' },
  { test: /excavation|khudai|digging/i, category: 'EXCAVATION' },
  { test: /transfer\s*fee|registry|stamp\s*duty|\b236[-\s]?k\b|\bcvt\b|\bcta\b/i, category: 'LAND_TRANSFER', kind: 'FEE' },
  // One-time costs paid before building starts, not costs that grow with the house: approvals,
  // map and architect fees, soil test, water boring, and the electricity / gas / water connections.
  { test: /non[-\s]?utili[sz]ation|\bmap\b|approval|\bnoc\b|vetting|architect|soil\s*test|boring|electricity\s*meter|\bmeter\s*(?:fee|connection|installation)|\b(?:iesco|wapda|lesco|sui\s*gas)\b|(?:gas|water|electricity)\s*connection/i, category: 'PRE_CONSTRUCTION' },
  { test: /\bbricks?\b|\beent\b/i, category: 'BRICKS', kind: 'MATERIAL' },
  { test: /\bcement\b/i, category: 'CEMENT', kind: 'MATERIAL' },
  { test: /\bsteel\b|sariya|saria|sootar|rebar/i, category: 'STEEL_MATERIAL', kind: 'MATERIAL' },
  { test: /\bsand\b|\bcrush|bajri|\breti\b|raiti/i, category: 'SAND_CRUSH', kind: 'MATERIAL' },
  { test: /chokhat|chowkhat|\bgates?\b|\bgrills?\b|railing/i, category: 'STEEL_WORK' },
  { test: /refreshment|\btea\b|\blunch\b|dinner|snacks|\bdaig\b|\bduck\b/i, category: 'REFRESHMENT' },
  { test: /\btiles?\b|tiling|\bchips\b|mosaic/i, category: 'TILE_WORK' },
  { test: /\bpaint|emulsion|putty/i, category: 'PAINTER' },
  { test: /marble|granite/i, category: 'MARBLE' },
  { test: /false\s*ceiling/i, category: 'FALSE_CEILING' },
  { test: /\bdoors?\b|\bwood|carpent|polish|kikar|deodar/i, category: 'WOODWORK_CARPENTER' },
  { test: /window|aluminium|aluminum|\bglass\b/i, category: 'ALUMINUM_GLASS' },
  { test: /plumb|\bpipes?\b|sanitary|commode|geyser/i, category: 'PLUMBER' },
  { test: /electric|\bwir(?:e|ing)\b|\bmeter\b|switch|socket/i, category: 'ELECTRICIAN' },
  { test: /kitchen|cabinet|wardrobe/i, category: 'KITCHEN_WORK' },
  { test: /salary|chowkidar|caretaker|supervisor/i, category: 'SITE_STAFF' },
  { test: LABOUR, category: 'MASON_LABOUR', kind: 'LABOUR' },
];

export function hintCategory(description: string): CategoryHint | null {
  for (const r of RULES) {
    if (!r.test.test(description)) continue;
    const labour = LABOUR.test(description);
    // "Cement labour" is labour, not cement.
    if (r.kind === 'MATERIAL' && labour) return { category: 'MASON_LABOUR', kind: 'LABOUR' };
    return { category: r.category, kind: r.kind ?? (labour ? 'LABOUR' : null) };
  }
  return null;
}

// "Bricks 8000" or "8000 bricks" or "50k bricks" has a count but no unit word, so
// the reader leaves quantity empty and the live BOQ cannot count it. Reads a
// brick count as pieces. Other counts are read only when a unit word is present.
export function inferQuantity(description: string): { quantity: number; unit: string } | null {
  const num = (s: string, k?: string) => Number(s.replace(/,/g, '')) * (k && /k/i.test(k) ? 1000 : 1);
  const b = /\b(?:bricks?|eent)\s+(\d[\d,]*)\s*(k)?\b(?!\s*(?:bags?|cft|rs|pkr))/i.exec(description) ?? /\b(\d[\d,]*)\s*(k)?\s*(?:bricks?|eent)\b/i.exec(description);
  if (b && !LABOUR.test(description)) {
    const q = num(b[1], b[2]);
    if (q >= 100) return { quantity: q, unit: 'pcs' };
  }
  const g = /\b(\d[\d,]*(?:\.\d+)?)\s*(bags?|cft|sft|rft|kg|tons?|ltr|litres?|liters?|pcs|pieces?)\b/i.exec(description);
  if (g) return { quantity: Number(g[1].replace(/,/g, '')), unit: g[2].toLowerCase() };
  return null;
}
