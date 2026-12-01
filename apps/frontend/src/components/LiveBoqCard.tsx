'use client';

import { useEffect, useState } from 'react';
import { fetchLiveBoq, type LiveBoq } from '@/lib/api';

const pkr = (n: number) => `PKR ${Math.round(n).toLocaleString()}`;
const qty = (n: number) => (Math.abs(n) >= 100 ? Math.round(n) : Math.round(n * 100) / 100).toLocaleString();

// The project's real purchases against the reviewed BOQ quantities, with the
// quantity still to buy priced at today's rates. Shown to the project owner
// only; it is not part of the public Real Builds pages.
export default function LiveBoqCard({ projectId }: { projectId: string }) {
  const [boq, setBoq] = useState<LiveBoq | null>(null);

  useEffect(() => {
    fetchLiveBoq(projectId)
      .then((r) => setBoq(r.state === 'NOT_COVERED' ? null : r))
      .catch(() => setBoq(null));
  }, [projectId]);

  if (!boq || boq.lines.length === 0) return null;
  const hasPlan = boq.lines.some((l) => l.planned_quantity !== null);

  return (
    <section style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '16px', background: '#fff' }}>
      <h2 style={{ fontSize: '16px', margin: '0 0 2px' }}>Materials: bought and still to buy</h2>
      <p style={{ fontSize: '12px', color: 'var(--muted)', margin: '0 0 10px' }}>
        {boq.project?.area_sqft
          ? `${boq.project.area_sqft.toLocaleString()} sq ft · ${boq.project.floors} floor${boq.project.floors === 1 ? '' : 's'}${boq.project.basement ? ' + basement' : ''} · ${boq.project.city}`
          : 'Layout not confirmed yet'}
      </p>
      {boq.totals.projected_cost !== null && (
        <div style={{ marginBottom: '10px' }}>
          <div style={{ fontSize: '22px', fontWeight: 800 }}>{pkr(boq.totals.projected_cost)}</div>
          <div style={{ fontSize: '12px', color: 'var(--muted)' }}>
            projected for these materials · {pkr(boq.totals.spent)} bought, {pkr(boq.totals.remaining_cost ?? 0)} still to buy at today&apos;s rates
          </div>
        </div>
      )}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
          <thead>
            <tr style={{ color: 'var(--muted)', fontSize: '12px', textAlign: 'left' }}>
              <th style={{ padding: '4px 0' }}>Item</th>
              {hasPlan && <th>Planned</th>}
              <th>Bought</th>
              {hasPlan && <th>To buy</th>}
              <th>Paid avg</th>
              <th>Today</th>
              {hasPlan && <th>To buy cost</th>}
            </tr>
          </thead>
          <tbody>
            {boq.lines.map((l) => (
              <tr key={l.item_key} style={{ borderTop: '1px solid var(--border)' }}>
                <td style={{ padding: '6px 0' }}>
                  {l.item_name} <span style={{ color: 'var(--muted)', fontSize: '11px' }}>({l.unit})</span>
                </td>
                {hasPlan && <td>{l.planned_quantity !== null ? qty(l.planned_quantity) : '—'}</td>}
                <td>
                  {l.alt ? `${qty(l.alt.bought_quantity)} ${l.alt.unit} (${qty(l.bought_quantity)} ${l.unit})` : qty(l.bought_quantity)}
                  {l.over_plan_quantity > 0 && <span style={{ color: '#b45309', fontSize: '11px' }}> +{qty(l.over_plan_quantity)} over</span>}
                </td>
                {hasPlan && <td>{l.remaining_quantity !== null ? qty(l.remaining_quantity) : '—'}</td>}
                <td>{l.average_paid_rate !== null ? pkr(l.alt?.average_paid_rate ?? l.average_paid_rate) + (l.alt ? ` /${l.alt.unit}` : '') : '—'}</td>
                <td>{l.today_rate !== null ? pkr(l.alt?.today_rate ?? l.today_rate) + (l.alt ? ` /${l.alt.unit}` : '') : 'no rate'}</td>
                {hasPlan && <td>{l.remaining_cost !== null ? pkr(l.remaining_cost) : '—'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {boq.notes.map((n) => (
        <p key={n} style={{ fontSize: '11px', color: 'var(--muted)', margin: '8px 0 0' }}>{n}</p>
      ))}
      <p style={{ fontSize: '11px', color: 'var(--muted)', margin: '8px 0 0' }}>
        An estimate, not a quote. Updated {new Date(boq.computed_at).toLocaleDateString()} · confidence {Math.round(boq.confidence_score * 100)}%
        {boq.is_stale ? ' · some rates are older than ' + boq.staleness_threshold_days + ' days' : ''}.
      </p>
    </section>
  );
}
