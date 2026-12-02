'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  fetchLiveBoq,
  fetchOwnerForecast,
  type ExpenseBill,
  type LiveBoq,
  type ProjectForecast,
  type ProjectWithSectionsAndExpenses,
} from '@/lib/api';
import { SECTION_CATEGORY_OPTIONS, SECTION_GROUP_LABELS, SECTION_GROUP_ORDER, sectionLabel } from '@/lib/sectionCategories';

// The printed / "Save as PDF" version of the project page. It is written for
// an owner who is not a construction expert: plain words, lakh/crore next to
// every big number, a short explanation under each heading, and a glossary.
// It is hidden on screen and shown only when printing; the normal page is
// hidden in print. It always shows the whole project (screen filters ignored).
// Information only: it never tells the owner what to decide.

const pkr = (n: number) => `PKR ${Math.round(n).toLocaleString('en-PK')}`;

// Pakistani readers think in lakh and crore, so show both.
function lakhCrore(n: number): string {
  const a = Math.abs(n);
  const trim = (v: number, d: number) => String(Number(v.toFixed(d)));
  if (a >= 1e7) return `${trim(n / 1e7, 2)} crore`;
  if (a >= 1e5) return `${trim(n / 1e5, 2)} lakh`;
  return '';
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-PK', { day: 'numeric', month: 'short', year: 'numeric' });
}

const qty = (n: number) => (Math.abs(n) >= 100 ? Math.round(n) : Math.round(n * 100) / 100).toLocaleString('en-PK');

const GROUP_MEANING: Record<string, string> = {
  LAND: 'Buying the plot, transfer fees, taxes, and government approvals needed before building starts.',
  STRUCTURE:
    'The “grey structure”: foundation, columns, walls and roof slabs. This is cement, bricks, steel, sand and crush, plus the labour that builds them.',
  SERVICES: 'Electrical wiring, plumbing and false ceiling inside the house.',
  FINISHING:
    'What makes the house ready to live in: tiles, marble, wood, doors, windows, paint, kitchen, and steel work.',
  SITE_OTHER: 'Site staff, the contractor, refreshments, lawn, cleaning, handover, and small costs that do not fit elsewhere.',
};

const SECTION_MEANING: Record<string, string> = {
  LAND_TRANSFER: 'Price of the plot and the fees and taxes for putting it in your name.',
  PRE_CONSTRUCTION: 'Approvals, map, soil test, water boring, electricity meter and other one-time costs before building.',
  EXCAVATION: 'Digging the ground for the foundation and basement.',
  MASON_GREY_STRUCTURE: 'Contractor or mason payments for building the grey structure.',
  MASON_LABOUR: 'Wages of the masons (rajmistri) and labourers who build walls, columns and slabs.',
  STEEL_FIXING: 'Labour for cutting, bending and tying the steel bars (saria).',
  SHUTTERING: 'Labour and material for the temporary wooden or steel moulds that hold concrete until it sets.',
  CEMENT: 'Cement bags bought for the project.',
  BRICKS: 'Bricks (eent) bought for walls.',
  STEEL_MATERIAL: 'Steel bars (saria) bought for the structure.',
  SAND_CRUSH: 'Sand (reti) and crush (bajri) bought for concrete and plaster.',
  ELECTRICIAN: 'Electrician labour and wiring work.',
  PLUMBER: 'Plumber labour and pipe work.',
  FALSE_CEILING: 'False ceiling work.',
  TILE_WORK: 'Tiles and the labour for fixing them.',
  MARBLE: 'Marble or granite and its fixing.',
  WOODWORK_CARPENTER: 'Doors, wardrobes, kitchen cabinets and other wood work.',
  ALUMINUM_GLASS: 'Windows, aluminium and glass work.',
  STEEL_WORK: 'Main gate, railings and window grills.',
  PAINTER: 'Paint, polish and painter labour.',
  KITCHEN_WORK: 'Kitchen counters and fittings.',
  GENERAL_CONTRACTOR: 'Payments to the general contractor.',
  SITE_STAFF: 'Salaries of the site supervisor, chowkidar and other site staff.',
  REFRESHMENT: 'Tea, food and small daily site expenses.',
  LAWN_CLEANING: 'Lawn work and final cleaning.',
  HANDOVER: 'Final handover costs.',
  MISCELLANEOUS: 'Other costs that do not belong to a section above.',
};

function confidenceWords(score: number): string {
  if (score >= 0.75) return 'High';
  if (score >= 0.5) return 'Medium';
  return 'Low';
}

function vsToday(paid: number | null, today: number | null): string {
  if (paid === null || today === null || today <= 0) return '—';
  const diff = Math.round(((paid - today) / today) * 100);
  if (Math.abs(diff) <= 5) return 'About the same';
  return diff > 0 ? `${diff}% above today` : `${Math.abs(diff)}% below today`;
}

function groupOfCategory(category: string) {
  return SECTION_CATEGORY_OPTIONS.find((o) => o.value === category)?.group ?? 'SITE_OTHER';
}

export default function ProjectPrintReport({
  project,
  bills,
}: {
  project: ProjectWithSectionsAndExpenses;
  bills: ExpenseBill[];
}) {
  const [fc, setFc] = useState<ProjectForecast | null>(null);
  const [boq, setBoq] = useState<LiveBoq | null>(null);

  useEffect(() => {
    fetchOwnerForecast(project.id)
      .then((r) => setFc(r.state === 'FULL' ? (r as ProjectForecast) : null))
      .catch(() => setFc(null));
    fetchLiveBoq(project.id)
      .then((r) => setBoq(r.state === 'NOT_COVERED' ? null : r))
      .catch(() => setBoq(null));
  }, [project.id]);

  const total = project.total;
  const sections = useMemo(
    () => project.sections.filter((s) => s.expenses.length > 0).sort((a, b) => b.subtotal - a.subtotal),
    [project.sections],
  );
  const byGroup = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of project.sections) {
      const g = groupOfCategory(s.category);
      m.set(g, (m.get(g) ?? 0) + s.subtotal);
    }
    return SECTION_GROUP_ORDER.map((g) => ({ group: g, amount: m.get(g) ?? 0 })).filter((r) => r.amount !== 0);
  }, [project.sections]);

  const share = (n: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
  const today = formatDate(new Date().toISOString());
  const forecastPct = fc && fc.forecast_total > 0 ? Math.min(100, Math.round((fc.spent_total / fc.forecast_total) * 100)) : null;
  const remaining = fc ? Math.max(fc.forecast_total - fc.spent_total, 0) : null;
  const boughtLines = (boq?.lines ?? []).filter((l) => l.bought_quantity > 0 || l.spent > 0);
  
  return (
    <div className="rp">
      <style>{REPORT_CSS}</style>

      <header className="rp-head">
        <div className="rp-brand">
          <span className="rp-logo">SIRAAT</span>
          <span className="rp-tag">Property Intelligence</span>
        </div>
        <div className="rp-title">House Construction Cost Report</div>
        <h1 className="rp-name">{project.name}</h1>
        <div className="rp-meta">
          Work started {formatDate(project.start_date)} · Status: {project.status.replace('_', ' ').toLowerCase()} · Report date {today}
          {boq?.project?.area_sqft
            ? ` · ${boq.project.area_sqft.toLocaleString('en-PK')} sq ft · ${boq.project.city}`
            : fc?.layout
              ? ` · ${fc.layout.total_area_sqft.toLocaleString('en-PK')} sq ft`
              : ''}
        </div>
      </header>

      <section className="rp-section">
        <h2>1. Your money at a glance</h2>
        <div className="rp-cards">
          <div className="rp-card rp-card-main">
            <div className="rp-card-label">Spent so far</div>
            <div className="rp-card-value">{pkr(total)}</div>
            {lakhCrore(total) && <div className="rp-card-sub">{lakhCrore(total)}</div>}
          </div>
          {fc && (
            <>
              <div className="rp-card">
                <div className="rp-card-label">Expected final cost</div>
                <div className="rp-card-value">{pkr(fc.forecast_total)}</div>
                {lakhCrore(fc.forecast_total) && <div className="rp-card-sub">{lakhCrore(fc.forecast_total)}</div>}
              </div>
              <div className="rp-card">
                <div className="rp-card-label">Still to spend (expected)</div>
                <div className="rp-card-value">{pkr(remaining ?? 0)}</div>
                {lakhCrore(remaining ?? 0) && <div className="rp-card-sub">{lakhCrore(remaining ?? 0)}</div>}
              </div>
            </>
          )}
        </div>
        {fc && forecastPct !== null && (
          <>
            <div className="rp-bar"><div className="rp-bar-fill" style={{ width: `${forecastPct}%` }} /></div>
            <p className="rp-plain">
              About <b>{forecastPct}%</b> of the expected final cost has been spent.
              {fc.per_sqft ? ` At today’s prices the whole house works out to about ${pkr(fc.per_sqft)} per sq ft.` : ''}
            </p>
          </>
        )}
        {!fc && (
          <p className="rp-plain">
            This is the total of all payments recorded so far. An expected final cost appears here once the house plan (covered
            area) is added in Siraat.
          </p>
        )}
      </section>

      {byGroup.length > 0 && (
        <section className="rp-section">
          <h2>2. Where your money went</h2>
          <table className="rp-table">
            <thead>
              <tr>
                <th>Part of the house</th>
                <th className="rp-num">Spent</th>
                <th className="rp-num">Share</th>
                {fc && <th className="rp-num">Work done</th>}
                {fc && <th className="rp-num">Expected total</th>}
              </tr>
            </thead>
            <tbody>
              {byGroup.map((r) => {
                const f = fc?.groups.find((g) => g.group === r.group);
                return (
                  <tr key={r.group}>
                    <td>
                      <b>{SECTION_GROUP_LABELS[r.group]}</b>
                      <div className="rp-small">{GROUP_MEANING[r.group]}</div>
                      <div className="rp-minibar"><div style={{ width: `${share(r.amount)}%` }} /></div>
                    </td>
                    <td className="rp-num">{pkr(r.amount)}</td>
                    <td className="rp-num">{share(r.amount)}%</td>
                    {fc && <td className="rp-num">{f && f.progress_pct !== null ? `${Math.round(f.progress_pct)}%` : '—'}</td>}
                    {fc && <td className="rp-num">{f ? pkr(f.forecast_at_completion) : '—'}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {boughtLines.length > 0 && (
        <section className="rp-section">
          <h2>3. What you bought</h2>
          <p className="rp-small">“Today’s rate” is the latest market price Siraat has. Prices differ by supplier and day.</p>
          <table className="rp-table">
            <thead>
              <tr>
                <th>Item</th>
                <th className="rp-num">Bought</th>
                <th className="rp-num">Still to buy</th>
                <th className="rp-num">You paid (avg)</th>
                <th className="rp-num">Today’s rate</th>
                <th>Compared with today</th>
              </tr>
            </thead>
            <tbody>
              {boughtLines.map((l) => (
                <tr key={l.item_key}>
                  <td>{l.item_name}</td>
                  <td className="rp-num">
                    {qty(l.bought_quantity)} {l.unit}
                    {l.alt && l.alt.bought_quantity > 0 && (
                      <div className="rp-small">{qty(l.alt.bought_quantity)} {l.alt.unit}</div>
                    )}
                  </td>
                  <td className="rp-num">{l.remaining_quantity !== null ? `${qty(Math.max(l.remaining_quantity, 0))} ${l.unit}` : '—'}</td>
                  <td className="rp-num">{l.average_paid_rate !== null ? pkr(l.average_paid_rate) : '—'}</td>
                  <td className="rp-num">{l.today_rate !== null ? pkr(l.today_rate) : '—'}</td>
                  <td>{vsToday(l.average_paid_rate, l.today_rate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {boq && boq.untracked.count > 0 && (
            <p className="rp-small">
              {boq.untracked.count} other purchases ({pkr(boq.untracked.amount)}) are in the payment list below but are not matched
              to an item here.
            </p>
          )}
        </section>
      )}

      <section className="rp-section">
        <h2>{boughtLines.length > 0 ? '4' : '3'}. Every payment</h2>
        {sections.length === 0 && <p className="rp-plain">No payments recorded yet.</p>}
        {sections.map((s) => (
          <div key={s.id} className="rp-pay">
            <div className="rp-pay-head">
              <div>
                <div className="rp-pay-name">{sectionLabel(s.category)}</div>
                {SECTION_MEANING[s.category] && <div className="rp-small">{SECTION_MEANING[s.category]}</div>}
              </div>
              <div className="rp-pay-total">
                {pkr(s.subtotal)}
                <div className="rp-small">{share(s.subtotal)}% of total</div>
              </div>
            </div>
            <table className="rp-table rp-table-tight">
              <thead>
                <tr>
                  <th style={{ width: '16%' }}>Date</th>
                  <th>What it was for</th>
                  <th style={{ width: '24%' }}>Paid to</th>
                  <th className="rp-num" style={{ width: '20%' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {s.expenses.map((e) => {
                  const hasBill = bills.some((b) => b.expense_ref === e.id);
                  return (
                    <tr key={e.id}>
                      <td>{formatDate(e.expense_date)}</td>
                      <td>
                        {e.description}
                        {e.amount < 0 && <span className="rp-small"> (correction)</span>}
                        {hasBill && <div className="rp-small">Bill on file</div>}
                      </td>
                      <td>{e.vendor_name || '—'}{e.paid_by ? <div className="rp-small">paid by {e.paid_by}</div> : null}</td>
                      <td className="rp-num">{e.amount < 0 ? '−' : ''}{pkr(Math.abs(e.amount))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
        <div className="rp-grand">
          <span>Total of all payments</span>
          <span>{pkr(total)}{lakhCrore(total) ? ` (${lakhCrore(total)})` : ''}</span>
        </div>
      </section>

      <p className="rp-disclaimer">
        This report is for your information only. The expected cost is an estimate, not a quote{fc ? ` (confidence: ${confidenceWords(fc.confidence_score)})` : ''}. Please check amounts against your bills. Siraat does not take responsibility for decisions made from this report.
        {fc?.affiliation_disclosure ? ` ${fc.affiliation_disclosure}` : ''}
        {boq?.affiliation_disclosure && boq.affiliation_disclosure !== fc?.affiliation_disclosure ? ` ${boq.affiliation_disclosure}` : ''}
      </p>

      <footer className="rp-foot">Prepared by Siraat · siraat-frontend.vercel.app · {today}</footer>
    </div>
  );
}

const REPORT_CSS = `
.rp { display: none; }
@media print {
  .rp { display: block !important; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif; color: #111; font-size: 12px; line-height: 1.45; }
  .rp * { box-sizing: border-box; }
  .rp h1, .rp h2 { margin: 0; }
  .rp-head { border-bottom: 4px solid #0f766e; padding-bottom: 10px; margin-bottom: 14px; }
  .rp-brand { display: flex; align-items: baseline; gap: 10px; }
  .rp-logo { font-size: 20px; font-weight: 900; letter-spacing: 0.18em; }
  .rp-tag { font-size: 10px; color: #555; letter-spacing: 0.06em; text-transform: uppercase; }
  .rp-title { font-size: 12px; font-weight: 700; color: #555; margin-top: 10px; text-transform: uppercase; letter-spacing: 0.06em; }
  .rp-name { font-size: 26px; font-weight: 800; margin-top: 2px; }
  .rp-meta { font-size: 11px; color: #555; margin-top: 4px; }
  .rp-box { border: 1px solid #ccc; border-radius: 6px; padding: 10px 14px; margin-bottom: 14px; background: #f7f7f7; break-inside: avoid; }
  .rp-box h2 { font-size: 13px; margin-bottom: 4px; }
  .rp-section { margin-bottom: 18px; }
  .rp-section h2 { font-size: 16px; font-weight: 800; color: #0f766e; margin-bottom: 6px; padding-bottom: 3px; border-bottom: 1px solid #bbf7d0; break-after: avoid; }
  .rp-plain { font-size: 12px; margin: 6px 0; }
  .rp-small { font-size: 10px; color: #666; margin-top: 2px; }
  .rp-cards { display: flex; gap: 8px; margin: 8px 0; }
  .rp-card { flex: 1; border: 1px solid #ccc; border-radius: 6px; padding: 10px 12px; break-inside: avoid; }
  .rp-card-main { background: #0f766e; color: #fff; border-color: #0f766e; }
  .rp-card:not(.rp-card-main) { background: #f0fdf4; border-color: #bbf7d0; }
  .rp-card-main .rp-card-sub { color: #d1fae5; }
  .rp-card-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; opacity: 0.8; }
  .rp-card-value { font-size: 17px; font-weight: 800; margin-top: 2px; white-space: nowrap; }
  .rp-card-sub { font-size: 11px; color: #555; }
  .rp-bar { height: 10px; border-radius: 5px; background: #dcfce7; overflow: hidden; margin: 8px 0 2px; }
  .rp-bar-fill { height: 100%; background: #16a34a; }
  .rp-minibar { height: 4px; background: #e5e5e5; border-radius: 2px; margin-top: 4px; max-width: 220px; }
  .rp-minibar div { height: 100%; background: #16a34a; border-radius: 2px; }
  .rp-table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 6px; }
  .rp-table th { text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.04em; color: #0f766e; border-bottom: 1.5px solid #0f766e; padding: 4px 6px 4px 0; }
  .rp-table td { padding: 5px 6px 5px 0; border-bottom: 1px solid #e3e3e3; vertical-align: top; }
  .rp-table tr { break-inside: avoid; }
  .rp-table thead { display: table-header-group; }
  .rp-num { text-align: right !important; white-space: nowrap; padding-right: 0 !important; padding-left: 6px !important; }
  .rp-pay { margin-top: 12px; }
  .rp-pay-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; background: #ecfdf5; border-left: 4px solid #16a34a; border-radius: 4px; padding: 6px 10px; break-after: avoid; }
  .rp-pay-name { font-size: 13px; font-weight: 800; }
  .rp-pay-total { font-size: 13px; font-weight: 800; text-align: right; white-space: nowrap; }
  .rp-table-tight td { padding: 4px 6px 4px 0; }
  .rp-grand { display: flex; justify-content: space-between; margin-top: 14px; padding: 8px 10px; background: #0f766e; color: #fff; border-radius: 4px; font-size: 13px; font-weight: 800; break-inside: avoid; }
  .rp-disclaimer { font-size: 10px; color: #555; margin: 14px 0 0; }
  .rp-foot { margin-top: 10px; padding-top: 6px; border-top: 1px solid #ccc; font-size: 10px; color: #666; text-align: center; }
  main { padding: 0 !important; min-height: 0 !important; display: block !important; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
@page { margin: 14mm 12mm 16mm; @bottom-right { content: 'Page ' counter(page) ' of ' counter(pages); font-size: 9px; color: #666; } @bottom-left { content: 'Siraat · Project cost report'; font-size: 9px; color: #666; } }
`;
