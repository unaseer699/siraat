'use client';

import { Fragment, useEffect, useState } from 'react';
import { fetchMarketRates, saveMarketRates, saveMarketRateBaseline, type MarketRatesView } from '@/lib/api';
import { AdminNav } from '../AdminNav';
import { plainButtonStyle, primaryButtonStyle } from '../buttonStyles';

function fmtDate(d: string): string {
  const [y, m, day] = d.split('-');
  return `${day}-${m}-${y}`;
}

const GROUPS: { key: string; label: string }[] = [
  { key: 'STRUCTURE', label: 'Structure' },
  { key: 'SERVICES', label: 'Services' },
  { key: 'FINISHING', label: 'Finishing' },
  { key: 'SITE_OTHER', label: 'Site & other' },
];

const SQFT_PER_SQM = 10.7639;
// How many stored units one quoted unit holds: a meter (square metre) is 10.7639 sq ft, a ton is 1,000 kg.
const QUOTE_FACTOR = { sqm: SQFT_PER_SQM, ton: 1000 } as const;
const QUOTE_LABEL = { sqm: 'meter', ton: 'ton' } as const;

const cell = { padding: '6px 10px', borderBottom: '1px solid var(--border)', fontSize: '13px' } as const;

export default function AdminDailyRatesPage() {
  const [view, setView] = useState<MarketRatesView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [date, setDate] = useState('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [baseVals, setBaseVals] = useState<Record<string, string>>({});

  function load() {
    fetchMarketRates(14)
      .then((v) => {
        setView(v);
        setDate((d) => d || v.today);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load'));
  }
  useEffect(load, []);

  async function save() {
    const rates: Record<string, number> = {};
    for (const [k, v] of Object.entries(values)) {
      if (v.trim() === '') continue;
      const n = Number(v.replace(/,/g, ''));
      if (!(n > 0)) return setError(`${k}: enter a number`);
      // Tiles are entered per meter (square metre) and stored per sq ft.
      const qu = view?.items.find((i) => i.key === k)?.quote_unit ?? null;
      rates[k] = qu ? Math.round((n / QUOTE_FACTOR[qu]) * 100) / 100 : n;
    }
    if (Object.keys(rates).length === 0) return setError('Enter at least one rate');
    setBusy(true);
    setError(null);
    try {
      setView(await saveMarketRates(date, rates));
      setValues({});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  async function saveBaseline(key: string) {
    const n = Number((baseVals[key] ?? '').replace(/,/g, ''));
    if (!(n > 0)) return setError('Enter a baseline number');
    setBusy(true);
    setError(null);
    try {
      setView(await saveMarketRateBaseline(key, n));
      setBaseVals((b) => ({ ...b, [key]: '' }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setBusy(false);
    }
  }

  const template = view?.template.replace('DD-MM-YYYY', view ? fmtDate(view.today) : 'DD-MM-YYYY') ?? '';

  return (
    <main style={{ minHeight: '100vh', padding: '32px 24px 48px' }}>
      <div style={{ maxWidth: '1100px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '24px' }}>
        <AdminNav active="daily-rates" />
        <div>
          <p style={{ fontSize: '12px', color: 'var(--muted)', fontWeight: 600, marginBottom: '4px' }}>ADMIN — INTERNAL ONLY</p>
          <h1 style={{ fontSize: '24px', fontWeight: 800 }}>Daily Market Rates</h1>
          <p style={{ fontSize: '14px', color: 'var(--muted)', marginTop: '6px' }}>
            Rates sent by WhatsApp (or entered here) price the cost forecast. A day with no new rate keeps the previous day&apos;s rate.
          </p>
        </div>
        {error && <p style={{ color: 'var(--error)', fontSize: '13px' }}>{error}</p>}

        <section style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '16px', background: '#fff' }}>
          <h2 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '8px' }}>Still due</h2>
          {view && view.due.length === 0 && <p style={{ fontSize: '13px' }}>All rates are up to date.</p>}
          {(
            [
              ['Daily', (d: MarketRatesView['due'][number]) => d.cadence === 'DAILY'],
              ['Weekly, grey structure', (d: MarketRatesView['due'][number]) => d.cadence === 'WEEKLY' && d.stage === 'GREY'],
              ['Weekly, finishing', (d: MarketRatesView['due'][number]) => d.cadence === 'WEEKLY' && d.stage === 'FINISHING'],
            ] as const
          ).map(([title, test]) => {
            const list = view?.due.filter(test) ?? [];
            if (list.length === 0) return null;
            return (
              <p key={title} style={{ fontSize: '13px', margin: '4px 0' }}>
                <strong>{title}:</strong>{' '}
                {list.map((d) => (d.status === 'MISSING' ? `${d.label} (no rate yet)` : `${d.label} (${d.age_days}d)`)).join(', ')}
              </p>
            );
          })}
          <p style={{ fontSize: '12px', color: 'var(--muted)', marginTop: '8px' }}>
            Daily items need a rate every day (one day of grace). Weekly items need one each week. On WhatsApp, send &quot;Rates due&quot; to get this list.
          </p>
        </section>

        <section style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '16px', background: '#fff' }}>
          <h2 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '8px' }}>WhatsApp message templates</h2>
          {(
            [
              ['DAILY', 'Daily rates (every morning)'],
              ['WEEKLY_GREY', 'Weekly: grey structure'],
              ['WEEKLY_FINISHING', 'Weekly: finishing'],
            ] as const
          ).map(([k, title]) => {
            const text = view?.templates[k].replace('DD-MM-YYYY', fmtDate(view.today)) ?? '';
            return (
              <details key={k} style={{ marginBottom: '8px' }} open={k === 'DAILY'}>
                <summary style={{ fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}>{title}</summary>
                <pre style={{ background: '#f6f6f6', padding: '10px', borderRadius: '4px', fontSize: '13px', whiteSpace: 'pre-wrap' }}>{text}</pre>
                <button
                  style={{ ...plainButtonStyle, marginTop: '4px' }}
                  onClick={() => {
                    navigator.clipboard?.writeText(text).then(() => setCopied(k)).catch(() => undefined);
                  }}
                >
                  {copied === k ? 'Copied' : 'Copy template'}
                </button>
              </details>
            );
          })}
          <p style={{ fontSize: '12px', color: 'var(--muted)', marginTop: '8px' }}>
            Send from your own number. Fill only the lines you have a new rate for; blank lines are skipped and the item keeps its last rate. Steel can be per kg or per ton. No city needed: rates are Islamabad rates. On WhatsApp you can also send &quot;Daily rates template&quot;, &quot;Weekly grey rates template&quot; or &quot;Weekly finishing rates template&quot; to get these forms.
          </p>
        </section>

        <section style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '16px', background: '#fff' }}>
          <h2 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '8px' }}>Current rates</h2>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', fontSize: '12px', color: 'var(--muted)' }}>
                <th style={cell}>Item</th><th style={cell}>Rate</th><th style={cell}>From</th><th style={cell}>Status</th><th style={cell}>Baseline</th>
              </tr>
            </thead>
            <tbody>
              {GROUPS.map((g) => (
                <Fragment key={g.key}>
                  <tr><td colSpan={5} style={{ ...cell, fontWeight: 700, background: '#fafafa' }}>{g.label}</td></tr>
                  {view?.items.filter((i) => i.group === g.key).map((i) => {
                    const c = view.current.find((x) => x.key === i.key);
                    const bl = view.baselines[i.key];
                    return (
                      <tr key={i.key}>
                        <td style={cell}>{i.label}</td>
                        <td style={cell}>{c ? `Rs ${c.rate.toLocaleString()} /${c.unit}${i.quote_unit ? ` (about ${Math.round(c.rate * QUOTE_FACTOR[i.quote_unit]).toLocaleString()} /${QUOTE_LABEL[i.quote_unit]})` : ''}` : '—'}</td>
                        <td style={cell}>{c ? fmtDate(c.rate_date) : 'no rate yet'}</td>
                        <td style={{ ...cell, color: c && c.status !== 'CURRENT' ? '#b45309' : undefined }}>
                          {c
                            ? `${i.cadence === 'DAILY' ? 'daily' : 'weekly'} · ${c.age_days === 0 ? 'updated today' : `${c.age_days} day${c.age_days === 1 ? '' : 's'} old`}${c.status === 'OVERDUE' ? ' · overdue' : c.status === 'DUE' ? ' · due' : ''}`
                            : `${i.cadence === 'DAILY' ? 'daily' : 'weekly'}`}
                        </td>
                        <td style={cell}>
                          {bl?.rate ? `${bl.rate.toLocaleString()} (${bl.source === 'REFERENCE' ? 'finished house' : bl.source === 'ADMIN' ? 'set by you' : `first quote ${bl.set_date ? fmtDate(bl.set_date) : ''}`})` : '—'}
                          {i.key !== 'BOUNDARY_WALL' && bl?.source !== 'REFERENCE' && (
                            <span style={{ marginLeft: '8px', whiteSpace: 'nowrap' }}>
                              <input
                                inputMode="decimal"
                                placeholder="edit"
                                value={baseVals[i.key] ?? ''}
                                onChange={(e) => setBaseVals({ ...baseVals, [i.key]: e.target.value })}
                                style={{ padding: '2px 6px', border: '1px solid var(--border)', borderRadius: '4px', width: '70px', fontSize: '12px' }}
                              />
                              <button style={{ ...plainButtonStyle, marginLeft: '4px' }} disabled={busy} onClick={() => saveBaseline(i.key)}>Set</button>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </Fragment>
              ))}
            </tbody>
          </table>
          <p style={{ fontSize: '12px', color: 'var(--muted)', marginTop: '8px' }}>
            The baseline is the rate the forecast compares today&apos;s rate against. Where the finished house has no unit rate, the first quote is used until you set the true figure.
          </p>
        </section>

        <section style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '16px', background: '#fff' }}>
          <h2 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '8px' }}>Enter rates here instead</h2>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: '12px' }}>
            <label style={{ fontSize: '12px' }}>Date<br />
              <input type="date" value={date} max={view?.today} onChange={(e) => setDate(e.target.value)} style={{ padding: '6px 8px', border: '1px solid var(--border)', borderRadius: '4px' }} />
            </label>
            <button style={primaryButtonStyle(busy)} disabled={busy} onClick={save}>Save rates</button>
          </div>
          {GROUPS.map((g) => (
            <div key={g.key} style={{ marginBottom: '8px' }}>
              <div style={{ fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>{g.label}</div>
              <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                {view?.items.filter((i) => i.group === g.key).map((i) => (
                  <label key={i.key} style={{ fontSize: '12px' }}>{i.label} (/{i.quote_unit ? QUOTE_LABEL[i.quote_unit] : i.unit})<br />
                    <input
                      inputMode="decimal"
                      value={values[i.key] ?? ''}
                      onChange={(e) => setValues({ ...values, [i.key]: e.target.value })}
                      style={{ padding: '6px 8px', border: '1px solid var(--border)', borderRadius: '4px', width: '90px' }}
                    />
                  </label>
                ))}
              </div>
            </div>
          ))}
        </section>

        <section style={{ border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '16px', background: '#fff', overflowX: 'auto' }}>
          <h2 style={{ fontSize: '16px', fontWeight: 700, marginBottom: '8px' }}>Last 14 days</h2>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', fontSize: '12px', color: 'var(--muted)' }}>
                <th style={cell}>Date</th>
                {view?.items.filter((i) => view.history.some((h) => h.rates[i.key])).map((i) => <th key={i.key} style={cell}>{i.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {view?.history.map((h) => (
                <tr key={h.date}>
                  <td style={cell}>{fmtDate(h.date)}</td>
                  {view.items.filter((i) => view.history.some((x) => x.rates[i.key])).map((i) => {
                    const r = h.rates[i.key];
                    return (
                      <td key={i.key} style={{ ...cell, color: r?.carried_forward ? 'var(--muted)' : undefined }}>
                        {r ? `${r.rate.toLocaleString()}${r.carried_forward ? ' ↺' : ''}` : '—'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ fontSize: '12px', color: 'var(--muted)', marginTop: '8px' }}>↺ means no new rate that day, so the previous day&apos;s rate was kept.</p>
        </section>
      </div>
    </main>
  );
}
