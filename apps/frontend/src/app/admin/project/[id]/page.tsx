'use client';

import { Fragment, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import Link from 'next/link';
import { ForecastPanel } from '@/components/ForecastPanel';
import type { SectionCategory, ExpenseKind } from '@siraat/shared-types';
import {
  fetchProject,
  createProjectSection,
  moveProjectExpenses,
  importProjectExpenses,
  createSectionExpense,
  editProjectExpense,
  voidProjectExpense,
  updateProject,
  searchContractorsByName,
  searchSuppliers,
  EXPENSE_UNIT_OPTIONS,
  expenseUnitLabel,
  sqftEquivalent,
  type ProjectWithSectionsAndExpenses,
  type ExpenseResult,
  type ExpenseStatus,
  type ExpenseUnit,
  type CreateExpenseBody,
  type UpdateProjectBody,
  type ConstructionProjectStatus,
  attachBill,
  listAdminBills,
  type ExpenseBill,
} from '@/lib/api';
import ExpenseBills from '@/components/ExpenseBills';
import { SECTION_CATEGORY_OPTIONS, SECTION_GROUP_ORDER, SECTION_GROUP_LABELS, sectionLabel } from '@/lib/sectionCategories';
import { CopyLinkButton } from '@/components/CopyLinkButton';
import WhatsappBadge from '@/components/WhatsappBadge';
import VendorLabel from '@/components/VendorLabel';
import { fieldGroupStyle, inputStyle, labelStyle } from '../../constants';
import { AdminNav } from '../../AdminNav';
import { TRUST_GREEN, RADIUS } from '@/styles/tokens';

interface Props {
  params: { id: string };
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function formatPKR(n: number): string {
  return `PKR ${n.toLocaleString()}`;
}

// EXPENSE QUANTITY/RATE Chunk 2 — "100 PCS × Rs 21.3 = Rs 2,130" when both
// quantity and rate are present (unit optional); "500 KG" when only
// quantity/unit were saved (rate null — a valid, independent combination);
// null (show amount alone, as before) when quantity itself is absent.
function formatQtyRateBreakdown(expense: ExpenseResult): string | null {
  if (expense.quantity == null) return null;
  const qty = expense.quantity.toLocaleString();
  const unitLabel = expense.unit ? ` ${expenseUnitLabel(expense.unit)}` : '';
  const sqft = sqftEquivalent(expense.quantity, expense.unit);
  if (expense.rate == null) return `${qty}${unitLabel}${sqft}`;
  return `${qty}${unitLabel}${sqft} × Rs ${expense.rate.toLocaleString()} = ${formatPKR(Math.abs(expense.amount))}`;
}

function tradeLabel(value: string): string {
  return sectionLabel(value);
}

// ADMIN PROJECT EDIT — same closed status list as admin/new-project/page.tsx's
// STATUS_OPTIONS.
const PROJECT_STATUS_OPTIONS: ConstructionProjectStatus[] = ['ACTIVE', 'COMPLETE', 'ON_HOLD'];

interface ProjectEditDraft {
  name: string;
  boq_template: string;
  city: string;
  owner_contact: string;
  status: ConstructionProjectStatus;
  is_public: boolean;
  public_title: string;
}

// ADMIN PROJECT EDIT — small pre-filled form for the four administrative
// fields (name/city/owner_contact/status), matching the EditRow pattern used
// by admin/house-plans/page.tsx: shared fieldGroupStyle/inputStyle/labelStyle,
// primaryButtonStyle/plainButtonStyle for Save/Cancel.
function EditProjectForm({
  draft,
  onChange,
  onSave,
  onCancel,
  saving,
  error,
}: {
  draft: ProjectEditDraft;
  onChange: (next: ProjectEditDraft) => void;
  onSave: () => void;
  onCancel: () => void;
  saving: boolean;
  error: string | null;
}) {
  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onSave();
  }

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        padding: '16px',
        background: '#f9fafb',
        border: '1px solid var(--border)',
        borderRadius: RADIUS.md,
      }}
    >
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <div style={{ ...fieldGroupStyle, flex: 2, minWidth: '200px' }}>
          <label style={labelStyle}>Name</label>
          <input
            type="text"
            value={draft.name}
            onChange={(e) => onChange({ ...draft, name: e.target.value })}
            required
            style={inputStyle}
          />
        </div>
        <div style={{ ...fieldGroupStyle, flex: 1, minWidth: '140px' }}>
          <label style={labelStyle}>City</label>
          <input
            type="text"
            value={draft.city}
            onChange={(e) => onChange({ ...draft, city: e.target.value })}
            maxLength={100}
            style={inputStyle}
          />
        </div>
      </div>

      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <div style={{ ...fieldGroupStyle, flex: 1, minWidth: '200px' }}>
          <label style={labelStyle}>BOQ reference on dashboard</label>
          <select
            value={draft.boq_template}
            onChange={(e) => onChange({ ...draft, boq_template: e.target.value })}
            style={inputStyle}
          >
            <option value="">None</option>
            <option value="5_MARLA">5 Marla (25 × 50)</option>
          </select>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <div style={{ ...fieldGroupStyle, flex: 2, minWidth: '200px' }}>
          <label style={labelStyle}>Owner contact</label>
          <input
            type="text"
            value={draft.owner_contact}
            onChange={(e) => onChange({ ...draft, owner_contact: e.target.value })}
            required
            style={inputStyle}
          />
        </div>
        <div style={{ ...fieldGroupStyle, flex: 1, minWidth: '140px' }}>
          <label style={labelStyle}>Status</label>
          <select
            value={draft.status}
            onChange={(e) => onChange({ ...draft, status: e.target.value as ConstructionProjectStatus })}
            style={inputStyle}
          >
            {PROJECT_STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s.replace('_', ' ')}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div style={{ ...fieldGroupStyle, padding: '12px', background: '#fff', border: '1px solid var(--border)', borderRadius: RADIUS.md }}>
        <label style={{ display: 'flex', gap: '10px', alignItems: 'flex-start', fontSize: '14px', fontWeight: 700, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={draft.is_public}
            onChange={(e) => onChange({ ...draft, is_public: e.target.checked })}
            style={{ marginTop: '3px' }}
          />
          <span>
            Share on the public &quot;Real builds&quot; page
            <span style={{ display: 'block', fontSize: '12px', fontWeight: 400, color: 'var(--muted)', marginTop: '2px' }}>
              Only if the owner agreed. Shows phase progress and cost against estimate. Name, location and contact details are never shown.
              Needs a confirmed layout.
            </span>
          </span>
        </label>
        {draft.is_public && (
          <>
            <label style={labelStyle}>Public title (anonymous, optional)</label>
            <input
              type="text"
              value={draft.public_title}
              onChange={(e) => onChange({ ...draft, public_title: e.target.value })}
              maxLength={100}
              placeholder="e.g. 5 Marla family home"
              style={inputStyle}
            />
          </>
        )}
      </div>

      {error && <p style={{ fontSize: '13px', color: 'var(--error)' }}>{error}</p>}

      <div style={{ display: 'flex', gap: '8px' }}>
        <button type="submit" disabled={saving} style={primaryButtonStyle(saving)}>
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={onCancel} disabled={saving} style={plainButtonStyle}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// ─── PROJECT COST TRACKER Chunk 2 — vendor directory link (optional) ───────
// Generic over Contractor/Supplier search rather than two near-duplicate
// components — mirrors DeveloperSearchField (new-society/page.tsx) and
// SupplierSearchField (material-rates/page.tsx), parameterized by which
// endpoint to hit.
type LinkType = 'NONE' | 'CONTRACTOR' | 'SUPPLIER';

function VendorLinkPicker({
  linkType,
  onLinkTypeChange,
  query,
  onQueryChange,
  linkedId,
  onSelect,
  onClear,
}: {
  linkType: LinkType;
  onLinkTypeChange: (t: LinkType) => void;
  query: string;
  onQueryChange: (v: string) => void;
  linkedId: string | null;
  onSelect: (r: { id: string; name: string }) => void;
  onClear: () => void;
}) {
  const [results, setResults] = useState<{ id: string; name: string }[]>([]);
  const [searching, setSearching] = useState(false);
  const requestId = useRef(0);

  useEffect(() => {
    const trimmed = query.trim();
    if (linkType === 'NONE' || !trimmed || linkedId) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const id = ++requestId.current;
    const timer = setTimeout(async () => {
      try {
        const found =
          linkType === 'CONTRACTOR' ? await searchContractorsByName(trimmed) : await searchSuppliers(trimmed);
        if (id === requestId.current) setResults(found);
      } catch {
        if (id === requestId.current) setResults([]);
      } finally {
        if (id === requestId.current) setSearching(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [query, linkType, linkedId]);

  const showDropdown = linkType !== 'NONE' && !linkedId && query.trim().length > 0 && (searching || results.length > 0);

  return (
    <div style={{ ...fieldGroupStyle, position: 'relative' }}>
      <label style={labelStyle}>Link to directory (optional)</label>
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
        {(['NONE', 'CONTRACTOR', 'SUPPLIER'] as LinkType[]).map((t) => (
          <label key={t} style={{ fontSize: '13px', display: 'flex', alignItems: 'center', gap: '4px' }}>
            <input
              type="radio"
              name="link-type"
              checked={linkType === t}
              onChange={() => {
                onLinkTypeChange(t);
                onClear();
                onQueryChange('');
              }}
            />
            {t === 'NONE' ? 'None' : t === 'CONTRACTOR' ? 'Contractor' : 'Supplier'}
          </label>
        ))}
      </div>

      {linkType !== 'NONE' && (
        <>
          <div style={{ display: 'flex', gap: '8px' }}>
            <input
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder={`Search ${linkType === 'CONTRACTOR' ? 'contractors' : 'suppliers'}…`}
              autoComplete="off"
              style={{ ...inputStyle, flex: 1 }}
            />
            {linkedId && (
              <button type="button" onClick={onClear} style={smallClearButtonStyle}>
                Clear
              </button>
            )}
          </div>
          {linkedId && <p style={{ fontSize: '12px', color: '#166534' }}>✓ Linked</p>}
          {showDropdown && (
            <ul style={dropdownStyle}>
              {searching && <li style={dropdownItemStyle}>Searching…</li>}
              {!searching && results.length === 0 && <li style={dropdownItemStyle}>No matches</li>}
              {!searching &&
                results.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(r)}
                      onMouseDown={(e) => e.preventDefault()}
                      style={dropdownButtonStyle}
                    >
                      {r.name}
                    </button>
                  </li>
                ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

// ─── Expense entry form — used for "+ Add Expense", "+ Correction", and Edit ──
// Same form for all three: a correction is just another createExpense call
// with a pre-filled description and a hint about the sign convention. Edit
// (EXPENSE EDIT/DELETE Chunk 2) also submits through this form, pre-filled
// with the row's current values — but NEVER edits in place server-side: it
// PATCHes to editProjectExpense, which creates a new superseding row and
// flips the original to CORRECTED (Law 3: FACT records are immutable — see
// ProjectExpenseEntity).

interface ExpenseDraft {
  expense_date: string;
  description: string;
  vendor_name: string;
  vendor_contact: string;
  amount: string;
  // EXPENSE QUANTITY/RATE Chunk 2 — all optional, independent controlled
  // inputs (empty string = not filled, same convention as `amount`).
  quantity: string;
  unit: ExpenseUnit | '';
  rate: string;
  // Only populated when opening Edit on a row that already has a directory
  // link — Add/Correction always start unlinked. linkQuery is deliberately
  // left blank even when linkedId is set: the expense only carries the
  // linked contractor/supplier's id, not its name, and looking that name up
  // would need a new backend call this chunk doesn't add. The "✓ Linked"
  // indicator (VendorLinkPicker) is the honest signal here — see openEditExpense.
  linkType?: LinkType;
  linkedId?: string | null;
  linkQuery?: string;
}

type ExpenseFormMode = 'ADD' | 'CORRECT' | 'EDIT';

function ExpenseForm({
  initial,
  mode,
  onSubmit,
  onCancel,
  submitting,
  error,
}: {
  initial: ExpenseDraft;
  mode: ExpenseFormMode;
  onSubmit: (data: CreateExpenseBody, bill: File | null) => void;
  onCancel: () => void;
  submitting: boolean;
  error: string | null;
}) {
  const [draft, setDraft] = useState<ExpenseDraft>(initial);
  const [billFile, setBillFile] = useState<File | null>(null);
  const [linkType, setLinkType] = useState<LinkType>(initial.linkType ?? 'NONE');
  const [linkQuery, setLinkQuery] = useState(initial.linkQuery ?? '');
  const [linkedId, setLinkedId] = useState<string | null>(initial.linkedId ?? null);

  // EXPENSE QUANTITY/RATE Chunk 2 — quantity/rate drive a client-side
  // preview only (requirement #2); the server is the single source of truth
  // for what actually gets saved (resolveActualCost, requirement #3) — see
  // handleSubmit below, which sends amount: null whenever both are present
  // rather than the value computed here.
  const quantityNum = draft.quantity.trim() ? Number(draft.quantity) : null;
  const rateNum = draft.rate.trim() ? Number(draft.rate) : null;
  const bothQtyRatePresent =
    quantityNum != null && Number.isFinite(quantityNum) && rateNum != null && Number.isFinite(rateNum);
  const computedAmount = bothQtyRatePresent ? Math.round(quantityNum! * rateNum!) : null;
  const displayAmount = bothQtyRatePresent ? String(computedAmount) : draft.amount;

  // No amount/quantity/rate check here, deliberately (requirement #3): the
  // "amount required unless quantity+rate both present" rule is the
  // server's alone to enforce (ConstructionProjectService.resolveActualCost)
  // — duplicating it here would mean this form silently blocks combinations
  // the server would actually accept, or vice versa. Only description/
  // vendor_name/expense_date stay required client-side; a submission the
  // server rejects surfaces its 400 message below instead.
  const canSubmit =
    draft.description.trim().length > 0 && draft.vendor_name.trim().length > 0 && draft.expense_date.length > 0;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    const amountNum = draft.amount.trim() ? Number(draft.amount) : null;
    onSubmit({
      expense_date: draft.expense_date,
      description: draft.description.trim(),
      vendor_name: draft.vendor_name.trim(),
      vendor_contact: draft.vendor_contact.trim() || null,
      linked_contractor_id: linkType === 'CONTRACTOR' ? linkedId : null,
      linked_supplier_id: linkType === 'SUPPLIER' ? linkedId : null,
      // Never the client-computed preview — when both are present the
      // server recomputes amount itself; sending null here makes that
      // explicit instead of trusting/forwarding this form's own math.
      amount: bothQtyRatePresent ? null : amountNum,
      quantity: quantityNum,
      unit: draft.unit || null,
      rate: rateNum,
    }, billFile);
  }

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        padding: '14px',
        background: '#f9fafb',
        border: '1px solid var(--border)',
        borderRadius: 'var(--radius)',
      }}
    >
      {mode === 'CORRECT' && (
        <p style={amberHintStyle}>
          Adding a correcting entry — this does not edit the original expense. Use a negative
          amount to reduce a prior total.
        </p>
      )}
      {mode === 'EDIT' && (
        <p style={amberHintStyle}>
          Saving creates a new version of this expense — the original is kept, marked Corrected,
          for history.
        </p>
      )}

      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <div style={{ ...fieldGroupStyle, flex: 1, minWidth: '140px' }}>
          <label style={labelStyle}>Date</label>
          <input
            type="date"
            value={draft.expense_date}
            onChange={(e) => setDraft({ ...draft, expense_date: e.target.value })}
            required
            style={inputStyle}
          />
        </div>
        <div style={{ ...fieldGroupStyle, flex: 1, minWidth: '140px' }}>
          <label style={labelStyle}>Amount (PKR)</label>
          <input
            type="number"
            step="any"
            value={displayAmount}
            onChange={(e) => setDraft({ ...draft, amount: e.target.value })}
            placeholder={mode === 'CORRECT' ? 'e.g. -5000' : 'e.g. 45000'}
            readOnly={bothQtyRatePresent}
            style={bothQtyRatePresent ? { ...inputStyle, background: '#f3f4f6', color: 'var(--muted)' } : inputStyle}
          />
        </div>
      </div>

      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <div style={{ ...fieldGroupStyle, flex: 1, minWidth: '110px' }}>
          <label style={labelStyle}>Quantity (optional)</label>
          <input
            type="number"
            step="any"
            value={draft.quantity}
            onChange={(e) => setDraft({ ...draft, quantity: e.target.value })}
            placeholder="e.g. 1000"
            style={inputStyle}
          />
        </div>
        <div style={{ ...fieldGroupStyle, flex: 1, minWidth: '100px' }}>
          <label style={labelStyle}>Unit</label>
          <select
            value={draft.unit}
            onChange={(e) => setDraft({ ...draft, unit: e.target.value as ExpenseUnit | '' })}
            style={inputStyle}
          >
            <option value="">—</option>
            {EXPENSE_UNIT_OPTIONS.map((u) => (
              <option key={u} value={u}>
                {expenseUnitLabel(u)}
              </option>
            ))}
          </select>
        </div>
        <div style={{ ...fieldGroupStyle, flex: 1, minWidth: '120px' }}>
          <label style={labelStyle}>Rate (PKR, optional)</label>
          <input
            type="number"
            step="any"
            value={draft.rate}
            onChange={(e) => setDraft({ ...draft, rate: e.target.value })}
            placeholder="e.g. 12.5"
            style={inputStyle}
          />
        </div>
      </div>
      {bothQtyRatePresent && (
        <p style={{ fontSize: '12px', color: 'var(--muted)', margin: 0 }}>
          Amount computed: {draft.quantity}
          {draft.unit ? ` ${expenseUnitLabel(draft.unit)}` : ''}{sqftEquivalent(draft.quantity, draft.unit)} × Rs {draft.rate} = {formatPKR(computedAmount!)} — the server
          recalculates this on save, not the preview shown here.
        </p>
      )}

      <div style={fieldGroupStyle}>
        <label style={labelStyle}>Description</label>
        <input
          type="text"
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          required
          autoFocus
          style={inputStyle}
        />
      </div>

      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
        <div style={{ ...fieldGroupStyle, flex: 1, minWidth: '160px' }}>
          <label style={labelStyle}>Vendor name</label>
          <input
            type="text"
            value={draft.vendor_name}
            onChange={(e) => setDraft({ ...draft, vendor_name: e.target.value })}
            required
            style={inputStyle}
          />
        </div>
        <div style={{ ...fieldGroupStyle, flex: 1, minWidth: '160px' }}>
          <label style={labelStyle}>Vendor contact (optional)</label>
          <input
            type="text"
            value={draft.vendor_contact}
            onChange={(e) => setDraft({ ...draft, vendor_contact: e.target.value })}
            style={inputStyle}
          />
        </div>
      </div>

      <VendorLinkPicker
        linkType={linkType}
        onLinkTypeChange={setLinkType}
        query={linkQuery}
        onQueryChange={(v) => {
          setLinkQuery(v);
          setLinkedId(null);
        }}
        linkedId={linkedId}
        onSelect={(r) => {
          setLinkedId(r.id);
          setLinkQuery(r.name);
        }}
        onClear={() => {
          setLinkedId(null);
          setLinkQuery('');
        }}
      />

      {mode !== 'EDIT' && (
        <div style={fieldGroupStyle}>
          <label style={labelStyle}>Bill or invoice (optional)</label>
          <input
            type="file"
            accept="application/pdf,image/png,image/jpeg,image/webp"
            onChange={(e) => setBillFile(e.target.files?.[0] ?? null)}
            style={{ fontSize: '12px' }}
          />
        </div>
      )}

      {error && <p style={{ fontSize: '12px', color: 'var(--error)', margin: 0 }}>{error}</p>}

      <div style={{ display: 'flex', gap: '8px' }}>
        <button type="submit" disabled={submitting || !canSubmit} style={primaryButtonStyle(submitting || !canSubmit)}>
          {submitting
            ? 'Saving…'
            : mode === 'CORRECT'
              ? 'Add correction'
              : mode === 'EDIT'
                ? 'Save correction'
                : 'Add expense'}
        </button>
        <button type="button" onClick={onCancel} disabled={submitting} style={plainButtonStyle}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// EXPENSE EDIT/DELETE Chunk 2 — Edit/Delete icon actions, matching the
// established Admin CRUD Phase 1 pattern (admin/candidates/page.tsx,
// admin/house-plans/page.tsx): a neutral "Edit" button + a red-bordered
// "Delete" button per row, sized to sit alongside the pre-existing
// "+ Correction" button in this same actions cell.
function ExpenseRow({
  expense,
  onCorrect,
  onEdit,
  onDeleteClick,
  selected,
  onToggleSelect,
  projectId,
  bills,
  onBillsChanged,
}: {
  projectId: string;
  bills: ExpenseBill[];
  onBillsChanged: () => void;
  expense: ExpenseResult;
  onCorrect: () => void;
  onEdit: () => void;
  onDeleteClick: () => void;
  selected: boolean;
  onToggleSelect: () => void;
}) {
  const isCorrection = expense.amount < 0;
  return (
    <tr style={{ borderTop: '1px solid var(--border)' }}>
      <td style={tdStyle}>{expense.expense_date}</td>
      <td style={tdStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <input type="checkbox" checked={selected} onChange={onToggleSelect} aria-label="Select expense" />
          <span>{expense.description}</span>
          {expense.source === 'WHATSAPP' && <WhatsappBadge />}
          {expense.source === 'IMPORT' && <span style={{ fontSize: '10px', color: 'var(--muted)' }}>imported · date unknown</span>}
          {expense.kind && <span style={{ fontSize: '10px', color: 'var(--muted)', border: '1px solid var(--border)', borderRadius: '4px', padding: '0 4px' }}>{expense.kind.toLowerCase()}</span>}
        </div>
        <ExpenseBills projectId={projectId} expenseId={expense.id} bills={bills} onChanged={onBillsChanged} />
      </td>
      <td style={tdStyle}>
        <VendorLabel vendor_name={expense.vendor_name} source={expense.source} />
        {expense.paid_by && <span style={{ fontSize: '11px', color: 'var(--muted)', display: 'block' }}>paid by {expense.paid_by}</span>}
        {(expense.linked_contractor_id || expense.linked_supplier_id) && (
          <span style={{ fontSize: '11px', color: TRUST_GREEN, marginLeft: '6px' }}>✓ linked</span>
        )}
      </td>
      <td style={{ ...tdStyle, textAlign: 'right' }}>
        <div style={{ fontWeight: 700, color: isCorrection ? 'var(--error)' : 'var(--text)' }}>
          {isCorrection ? '−' : ''}
          {formatPKR(Math.abs(expense.amount))}
        </div>
        {formatQtyRateBreakdown(expense) && (
          <div style={{ fontSize: '11px', color: 'var(--muted)', fontWeight: 400 }}>
            {formatQtyRateBreakdown(expense)}
          </div>
        )}
      </td>
      <td style={tdStyle}>
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          <button onClick={onCorrect} style={correctionButtonStyle}>
            + Correction
          </button>
          <button onClick={onEdit} style={rowEditButtonStyle}>
            Edit
          </button>
          <button onClick={onDeleteClick} style={rowDeleteButtonStyle}>
            Delete
          </button>
        </div>
      </td>
    </tr>
  );
}

// Muted/struck-through history row for a CORRECTED or VOID expense — read-
// only (no Edit/Delete/Correction: those only apply to the current ACTIVE
// version). Rendered only when the collapsed-by-default history toggle is on.
function HistoryExpenseRow({ expense }: { expense: ExpenseResult }) {
  return (
    <tr style={{ borderTop: '1px solid var(--border)', opacity: 0.65 }}>
      <td style={tdStyle}>{expense.expense_date}</td>
      <td style={{ ...tdStyle, textDecoration: 'line-through' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <span>{expense.description}</span>
          {expense.source === 'WHATSAPP' && (
            <span style={{ textDecoration: 'none' }}>
              <WhatsappBadge />
            </span>
          )}
        </div>
      </td>
      <td style={tdStyle}>
        <VendorLabel vendor_name={expense.vendor_name} source={expense.source} />
      </td>
      <td style={{ ...tdStyle, textAlign: 'right' }}>
        <div style={{ textDecoration: 'line-through' }}>
          {expense.amount < 0 ? '−' : ''}
          {formatPKR(Math.abs(expense.amount))}
        </div>
        {formatQtyRateBreakdown(expense) && (
          <div style={{ fontSize: '11px', textDecoration: 'line-through' }}>{formatQtyRateBreakdown(expense)}</div>
        )}
      </td>
      <td style={tdStyle}>
        <span style={historyBadgeStyle(expense.status)}>{expense.status}</span>
        {expense.void_reason && (
          <p style={{ fontSize: '11px', color: 'var(--muted)', marginTop: '4px' }}>&ldquo;{expense.void_reason}&rdquo;</p>
        )}
      </td>
    </tr>
  );
}

// Delete's reason-prompt — an expand-row under the row being deleted, same
// mechanism admin/house-plans/page.tsx's EditRow uses for its edit form
// (a second <tr> spanning every column), applied here to a short required
// reason instead. Deliberately not a bare window.confirm(): the brief calls
// for a real (if minimal) input, since void_reason is stored and shown back
// in the history reveal above.
function VoidReasonRow({
  columnCount,
  reason,
  onReasonChange,
  onConfirm,
  onCancel,
  submitting,
  error,
}: {
  columnCount: number;
  reason: string;
  onReasonChange: (v: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  submitting: boolean;
  error: string | null;
}) {
  const canConfirm = reason.trim().length > 0;
  return (
    <tr style={{ borderTop: '1px solid var(--border)', background: '#fef2f2' }}>
      <td colSpan={columnCount} style={{ padding: '12px' }}>
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            value={reason}
            onChange={(e) => onReasonChange(e.target.value)}
            placeholder="Reason for deleting this expense (required)"
            autoFocus
            style={{ ...inputStyle, flex: 1, minWidth: '220px' }}
          />
          <button onClick={onConfirm} disabled={submitting || !canConfirm} style={rowDeleteConfirmButtonStyle(submitting || !canConfirm)}>
            {submitting ? 'Deleting…' : 'Confirm delete'}
          </button>
          <button onClick={onCancel} disabled={submitting} style={plainButtonStyle}>
            Cancel
          </button>
        </div>
        {error && <p style={{ fontSize: '12px', color: 'var(--error)', marginTop: '6px' }}>{error}</p>}
      </td>
    </tr>
  );
}

export default function AdminProjectPage({ params }: Props) {
  const [project, setProject] = useState<ProjectWithSectionsAndExpenses | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bills, setBills] = useState<ExpenseBill[]>([]);
  async function refetchBills() {
    try {
      setBills(await listAdminBills(params.id));
    } catch {
      /* bills are optional; leave the list as is */
    }
  }
  useEffect(() => {
    void refetchBills();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id]);

  // ADMIN PROJECT EDIT
  const [editingProject, setEditingProject] = useState(false);
  const [projectDraft, setProjectDraft] = useState<ProjectEditDraft | null>(null);
  const [projectSaving, setProjectSaving] = useState(false);
  const [projectEditError, setProjectEditError] = useState<string | null>(null);

  const [addingSection, setAddingSection] = useState(false);
  const [newSectionCategory, setNewSectionCategory] = useState<SectionCategory>(SECTION_CATEGORY_OPTIONS[0].value);
  const [sectionSubmitting, setSectionSubmitting] = useState(false);
  const [sectionError, setSectionError] = useState<string | null>(null);

  const [activeForm, setActiveForm] = useState<{
    sectionId: string;
    // null = creating a new row (ADD/CORRECT both POST). Set = editing this
    // expense (EDIT PATCHes editProjectExpense instead of createSectionExpense).
    expenseId: string | null;
    mode: ExpenseFormMode;
    initial: ExpenseDraft;
    // Unique per open* call — used as ExpenseForm's React key so switching
    // targets (e.g. "+ Correction" on a different row in the same section,
    // without cancelling first) always remounts with fresh `initial` values
    // instead of reusing stale internal draft/link state from the last target.
    formKey: string;
  } | null>(null);
  const [expenseSubmitting, setExpenseSubmitting] = useState(false);
  const [expenseError, setExpenseError] = useState<string | null>(null);

  // EXPENSE EDIT/DELETE Chunk 2 — Delete's reason-prompt.
  const [voidPrompt, setVoidPrompt] = useState<{ expense: ExpenseResult } | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voidSubmitting, setVoidSubmitting] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);

  // Collapsed-by-default reveal of CORRECTED/VOID rows. Separate from
  // `project` (which always stays ACTIVE-only, so the running total/subtotals
  // never need a second source of truth) — fetched only once the toggle is
  // turned on, keyed by section id.
  const [showHistory, setShowHistory] = useState(false);
  const [inactiveBySection, setInactiveBySection] = useState<Record<string, ExpenseResult[]> | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  // Failures on a post-action refetch (after edit/delete) — distinct from
  // the page-level `error` above, which replaces the whole page and is only
  // appropriate for the *initial* load failing. A refetch failure after a
  // successful edit/delete should surface as a small banner over the
  // (stale but still valid) data already on screen, not blank the page.
  const [refetchError, setRefetchError] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [moveCategory, setMoveCategory] = useState<SectionCategory>('MASON_LABOUR');
  const [moveKind, setMoveKind] = useState<ExpenseKind | ''>('');
  const [moving, setMoving] = useState(false);
  const [moveMessage, setMoveMessage] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleMoveSelected() {
    if (selectedIds.size === 0) return;
    setMoving(true);
    setMoveMessage(null);
    try {
      const r = await moveProjectExpenses(params.id, Array.from(selectedIds), moveCategory, moveKind || null);
      setMoveMessage(`Moved ${r.moved}${r.skipped ? `, skipped ${r.skipped}` : ''}.`);
      setSelectedIds(new Set());
      await refetchProject();
      if (showHistory) await refetchHistory();
    } catch (err) {
      setMoveMessage(err instanceof Error ? err.message : 'Move failed');
    } finally {
      setMoving(false);
    }
  }

  async function handleImportFile(file: File | null) {
    if (!file) return;
    setImporting(true);
    setMoveMessage(null);
    try {
      const parsed = JSON.parse(await file.text()) as { lines?: unknown[] } | unknown[];
      const lines = Array.isArray(parsed) ? parsed : parsed.lines ?? [];
      let imported = 0;
      for (let i = 0; i < lines.length; i += 200) {
        const r = await importProjectExpenses(params.id, lines.slice(i, i + 200));
        imported += r.imported;
      }
      setMoveMessage(`Imported ${imported} expenses.`);
      await refetchProject();
    } catch (err) {
      setMoveMessage(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setImporting(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    fetchProject(params.id)
      .then((data) => {
        if (!cancelled) setProject(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load project');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [params.id]);

  // Refetches the ACTIVE-only project view from the server — used after a
  // successful edit or void so CORRECTED/VOID status is reflected honestly,
  // per the brief, rather than guessing at the new state locally.
  async function refetchProject(): Promise<boolean> {
    try {
      const data = await fetchProject(params.id);
      setProject(data);
      setRefetchError(null);
      return true;
    } catch (err) {
      setRefetchError(err instanceof Error ? err.message : 'Failed to refresh — the list below may be out of date');
      return false;
    }
  }

  async function refetchHistory() {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const data = await fetchProject(params.id, { includeAllStatuses: true });
      const map: Record<string, ExpenseResult[]> = {};
      for (const s of data.sections) {
        map[s.id] = s.expenses.filter((e) => e.status !== 'ACTIVE');
      }
      setInactiveBySection(map);
    } catch (err) {
      setHistoryError(err instanceof Error ? err.message : 'Failed to load corrected/voided expenses');
    } finally {
      setHistoryLoading(false);
    }
  }

  function toggleHistory() {
    const next = !showHistory;
    setShowHistory(next);
    if (next) refetchHistory();
  }

  // ADMIN PROJECT EDIT — opens pre-filled with the project's current values.
  function startEditProject() {
    if (!project) return;
    setProjectDraft({
      name: project.name,
      boq_template: project.boq_template ?? '',
      city: project.city ?? '',
      owner_contact: project.owner_contact,
      status: project.status,
      is_public: project.is_public === true,
      public_title: project.public_title ?? '',
    });
    setProjectEditError(null);
    setEditingProject(true);
  }

  function cancelEditProject() {
    setEditingProject(false);
    setProjectDraft(null);
    setProjectEditError(null);
  }

  async function saveEditProject() {
    if (!projectDraft || !project) return;
    setProjectSaving(true);
    setProjectEditError(null);
    try {
      const body: UpdateProjectBody = {
        name: projectDraft.name,
        boq_template: projectDraft.boq_template || null,
        city: projectDraft.city,
        owner_contact: projectDraft.owner_contact,
        status: projectDraft.status,
        is_public: projectDraft.is_public,
        public_title: projectDraft.public_title,
      };
      await updateProject(project.id, body);
      setEditingProject(false);
      setProjectDraft(null);
      await refetchProject();
    } catch (err) {
      setProjectEditError(err instanceof Error ? err.message : 'Failed to update project');
    } finally {
      setProjectSaving(false);
    }
  }

  async function handleAddSection(e: FormEvent) {
    e.preventDefault();
    if (!project) return;
    setSectionSubmitting(true);
    setSectionError(null);
    try {
      const section = await createProjectSection(project.id, {
        category: newSectionCategory,
        display_order: project.sections.length,
      });
      setProject({ ...project, sections: [...project.sections, { ...section, expenses: [], subtotal: 0 }] });
      setAddingSection(false);
    } catch (err) {
      setSectionError(err instanceof Error ? err.message : 'Failed to add section');
    } finally {
      setSectionSubmitting(false);
    }
  }

  async function handleExpenseFormSubmit(data: CreateExpenseBody, bill: File | null) {
    if (!activeForm || !project) return;
    setExpenseSubmitting(true);
    setExpenseError(null);
    try {
      if (activeForm.mode === 'EDIT' && activeForm.expenseId) {
        // PATCH — creates a new superseding row server-side and flips the
        // original to CORRECTED (Law 3). Refetch, don't mutate locally: the
        // superseded row needs to disappear from this ACTIVE-only list and
        // (if the history panel is open) reappear there as CORRECTED.
        await editProjectExpense(project.id, activeForm.expenseId, data);
        setActiveForm(null);
        await refetchProject();
        if (showHistory) await refetchHistory();
      } else {
        const expense = await createSectionExpense(activeForm.sectionId, data);
        if (bill) {
          try {
            await attachBill(project.id, expense.id, bill, false);
            await refetchBills();
          } catch (billErr) {
            setExpenseError(`Expense saved, but the bill did not upload: ${billErr instanceof Error ? billErr.message.replace(/^API error \d+: /, '') : 'failed'}. Use "Attach bill" on the row.`);
          }
        }
        // Applied locally rather than refetching the whole nested tree — this
        // form gets used repeatedly in one sitting (WhatsApp-relay entry), so
        // speed matters more here than anywhere else in the admin. Only the
        // EDIT path above refetches (that's what the brief calls for; a
        // freshly-created row has no history/status ambiguity to get honest
        // about the way an edit or delete does).
        setProject((prev) => {
          if (!prev) return prev;
          const sections = prev.sections.map((s) =>
            s.id === activeForm.sectionId
              ? { ...s, expenses: [...s.expenses, expense], subtotal: s.subtotal + expense.amount }
              : s,
          );
          return { ...prev, sections, total: prev.total + expense.amount };
        });
        setActiveForm(null);
      }
    } catch (err) {
      setExpenseError(err instanceof Error ? err.message : 'Failed to save expense');
    } finally {
      setExpenseSubmitting(false);
    }
  }

  function openAddExpense(sectionId: string) {
    setExpenseError(null);
    setVoidPrompt(null);
    setActiveForm({
      sectionId,
      expenseId: null,
      mode: 'ADD',
      formKey: `add-${sectionId}`,
      initial: {
        expense_date: todayIso(),
        description: '',
        vendor_name: '',
        vendor_contact: '',
        amount: '',
        quantity: '',
        unit: '',
        rate: '',
      },
    });
  }

  function openCorrection(sectionId: string, expense: ExpenseResult) {
    setExpenseError(null);
    setVoidPrompt(null);
    setActiveForm({
      sectionId,
      expenseId: null,
      mode: 'CORRECT',
      formKey: `correct-${expense.id}`,
      initial: {
        expense_date: todayIso(),
        description: `Correction: ${expense.description}`,
        vendor_name: expense.vendor_name,
        vendor_contact: expense.vendor_contact ?? '',
        amount: '',
        // A correction is a fresh entry, not a copy of the original's
        // quantity/rate — those start blank same as amount does.
        quantity: '',
        unit: '',
        rate: '',
      },
    });
  }

  function openEditExpense(sectionId: string, expense: ExpenseResult) {
    setExpenseError(null);
    setVoidPrompt(null);
    setActiveForm({
      sectionId,
      expenseId: expense.id,
      mode: 'EDIT',
      formKey: `edit-${expense.id}`,
      initial: {
        expense_date: expense.expense_date,
        description: expense.description,
        vendor_name: expense.vendor_name,
        vendor_contact: expense.vendor_contact ?? '',
        amount: String(expense.amount),
        // EXPENSE QUANTITY/RATE Chunk 2 — pre-filled from the row exactly
        // like amount is, above.
        quantity: expense.quantity != null ? String(expense.quantity) : '',
        unit: expense.unit ?? '',
        rate: expense.rate != null ? String(expense.rate) : '',
        linkType: expense.linked_contractor_id ? 'CONTRACTOR' : expense.linked_supplier_id ? 'SUPPLIER' : 'NONE',
        linkedId: expense.linked_contractor_id ?? expense.linked_supplier_id ?? null,
      },
    });
  }

  function openVoidPrompt(expense: ExpenseResult) {
    setVoidError(null);
    setVoidReason('');
    setActiveForm(null);
    setVoidPrompt({ expense });
  }

  function cancelVoidPrompt() {
    setVoidPrompt(null);
    setVoidReason('');
    setVoidError(null);
  }

  async function confirmVoid() {
    if (!voidPrompt || !project) return;
    const reason = voidReason.trim();
    if (!reason) return;
    setVoidSubmitting(true);
    setVoidError(null);
    try {
      await voidProjectExpense(project.id, voidPrompt.expense.id, reason);
      setVoidPrompt(null);
      setVoidReason('');
      // Refetch, don't mutate locally — same reasoning as editExpense above.
      await refetchProject();
      if (showHistory) await refetchHistory();
    } catch (err) {
      setVoidError(err instanceof Error ? err.message : 'Failed to delete expense');
    } finally {
      setVoidSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main style={pageStyle}>
        <p style={{ color: 'var(--muted)', fontSize: '14px' }}>Loading…</p>
      </main>
    );
  }

  if (error || !project) {
    return (
      <main style={pageStyle}>
        <div style={{ maxWidth: '900px', width: '100%' }}>
          <AdminNav active="projects" />
          <div style={{ marginTop: '20px', padding: '12px 16px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 'var(--radius)', color: 'var(--error)', fontSize: '14px' }}>
            {error ?? 'Project not found'}
          </div>
        </div>
      </main>
    );
  }

  return (
    <main style={pageStyle}>
      <div style={{ maxWidth: '900px', width: '100%', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <AdminNav active="projects" />

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '16px', flexWrap: 'wrap' }}>
          <div>
            <p style={{ fontSize: '12px', color: 'var(--muted)', fontWeight: 600, marginBottom: '4px' }}>
              ADMIN — INTERNAL ONLY
            </p>
            <h1 style={{ fontSize: '24px', fontWeight: 800 }}>{project.name}</h1>
            <p style={{ fontSize: '13px', color: 'var(--muted)', marginTop: '4px' }}>
              {project.owner_contact} · Started {project.start_date} · {project.status.replace('_', ' ')}
            </p>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            {!editingProject && (
              <button onClick={startEditProject} style={plainButtonStyle}>
                Edit project
              </button>
            )}
            <Link href={`/project/${project.id}`} style={plainButtonLinkStyle}>
              View dashboard →
            </Link>
            <CopyLinkButton
              label="Copy dashboard link"
              text={typeof window !== 'undefined' ? `${window.location.origin}/project/${project.id}` : ''}
            />
          </div>
        </div>

        {editingProject && projectDraft && (
          <EditProjectForm
            draft={projectDraft}
            onChange={setProjectDraft}
            onSave={saveEditProject}
            onCancel={cancelEditProject}
            saving={projectSaving}
            error={projectEditError}
          />
        )}

        <div
          style={{
            background: '#111',
            color: '#fff',
            borderRadius: RADIUS.md,
            padding: '20px 24px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '8px',
          }}
        >
          <div>
            <span style={{ fontSize: '13px', fontWeight: 600, opacity: 0.8 }}>RUNNING TOTAL</span>
          </div>
          <div style={{ textAlign: 'right' }}>
            <span style={{ fontSize: '28px', fontWeight: 800 }}>{formatPKR(project.total)}</span>
            {project.whatsapp_activity.confirmed_count > 0 && (
              <div style={{ fontSize: '12px', opacity: 0.75, marginTop: '2px' }}>
                {project.whatsapp_activity.confirmed_count}{' '}
                {project.whatsapp_activity.confirmed_count === 1 ? 'expense' : 'expenses'} (
                {formatPKR(project.whatsapp_activity.total_amount)}) added via WhatsApp
              </div>
            )}
          </div>
        </div>

        <div style={{ marginTop: '24px' }}>
          <ForecastPanel projectId={params.id} isPublic={project?.is_public === true} isComplete={project?.status === 'COMPLETE'} />
        </div>

        {refetchError && (
          <div style={{ padding: '10px 16px', background: '#fffbeb', border: '1px solid #f59e0b', borderRadius: 'var(--radius)', color: '#92400e', fontSize: '13px' }}>
            {refetchError}
          </div>
        )}

        <div>
          <button onClick={toggleHistory} style={plainButtonStyle}>
            {showHistory ? 'Hide corrected & voided expenses' : 'Show corrected & voided expenses'}
          </button>
          {historyLoading && <span style={{ fontSize: '12px', color: 'var(--muted)', marginLeft: '10px' }}>Loading…</span>}
          {historyError && <span style={{ fontSize: '12px', color: 'var(--error)', marginLeft: '10px' }}>{historyError}</span>}
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', padding: '10px 14px', background: '#fff', border: '1px solid var(--border)', borderRadius: RADIUS.md }}>
          <span style={{ fontSize: '13px', fontWeight: 600 }}>{selectedIds.size} selected</span>
          <select value={moveCategory} onChange={(e) => setMoveCategory(e.target.value as SectionCategory)} style={inputStyle}>
            {SECTION_GROUP_ORDER.map((g) => (
              <optgroup key={g} label={SECTION_GROUP_LABELS[g]}>
                {SECTION_CATEGORY_OPTIONS.filter((o) => o.group === g).map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </optgroup>
            ))}
          </select>
          <select value={moveKind} onChange={(e) => setMoveKind(e.target.value as ExpenseKind | '')} style={inputStyle}>
            <option value="">Keep tag</option>
            <option value="MATERIAL">Material</option>
            <option value="LABOUR">Labour</option>
            <option value="FEE">Fee</option>
            <option value="OTHER">Other</option>
          </select>
          <button onClick={handleMoveSelected} disabled={moving || selectedIds.size === 0} style={plainButtonStyle}>
            {moving ? 'Moving…' : 'Move selected'}
          </button>
          <label style={{ fontSize: '12px', color: 'var(--muted)', marginLeft: 'auto' }}>
            {importing ? 'Importing…' : 'Import expenses (JSON): '}
            <input type="file" accept="application/json,.json" disabled={importing} onChange={(e) => handleImportFile(e.target.files?.[0] ?? null)} />
          </label>
          {moveMessage && <span style={{ fontSize: '12px', color: 'var(--muted)', width: '100%' }}>{moveMessage}</span>}
        </div>

        {project.sections.length === 0 && !addingSection && (
          <p style={{ fontSize: '14px', color: 'var(--muted)' }}>No sections yet — add the first one below.</p>
        )}

        {project.sections.map((section) => (
          <div key={section.id} style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: RADIUS.md, overflow: 'hidden' }}>
            <div
              style={{
                padding: '14px 18px',
                background: '#f9fafb',
                borderBottom: '1px solid var(--border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '8px',
              }}
            >
              <h2 style={{ fontSize: '15px', fontWeight: 700 }}>{tradeLabel(section.category)}</h2>
              <span style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text)' }}>{formatPKR(section.subtotal)}</span>
            </div>

            {(section.expenses.length > 0 || (showHistory && (inactiveBySection?.[section.id]?.length ?? 0) > 0)) && (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', minWidth: '560px', borderCollapse: 'collapse', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ textAlign: 'left', background: '#fff' }}>
                      <th style={thStyle}>Date</th>
                      <th style={thStyle}>Description</th>
                      <th style={thStyle}>Vendor</th>
                      <th style={{ ...thStyle, textAlign: 'right' }}>Amount</th>
                      <th style={thStyle}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {section.expenses.map((expense) => (
                      <Fragment key={expense.id}>
                        <ExpenseRow
                          expense={expense}
                          onCorrect={() => openCorrection(section.id, expense)}
                          onEdit={() => openEditExpense(section.id, expense)}
                          onDeleteClick={() => openVoidPrompt(expense)}
                          selected={selectedIds.has(expense.id)}
                          onToggleSelect={() => toggleSelected(expense.id)}
                          projectId={project.id}
                          bills={bills.filter((b) => b.expense_ref === expense.id)}
                          onBillsChanged={refetchBills}
                        />
                        {voidPrompt?.expense.id === expense.id && (
                          <VoidReasonRow
                            columnCount={5}
                            reason={voidReason}
                            onReasonChange={setVoidReason}
                            onConfirm={confirmVoid}
                            onCancel={cancelVoidPrompt}
                            submitting={voidSubmitting}
                            error={voidError}
                          />
                        )}
                      </Fragment>
                    ))}
                    {showHistory &&
                      (inactiveBySection?.[section.id] ?? []).map((expense) => (
                        <HistoryExpenseRow key={expense.id} expense={expense} />
                      ))}
                  </tbody>
                </table>
              </div>
            )}

            <div style={{ padding: '12px 18px' }}>
              {activeForm?.sectionId === section.id ? (
                <ExpenseForm
                  key={activeForm.formKey}
                  initial={activeForm.initial}
                  mode={activeForm.mode}
                  onSubmit={handleExpenseFormSubmit}
                  onCancel={() => setActiveForm(null)}
                  submitting={expenseSubmitting}
                  error={expenseError}
                />
              ) : (
                <button onClick={() => openAddExpense(section.id)} style={plainButtonStyle}>
                  + Add Expense
                </button>
              )}
            </div>
          </div>
        ))}

        <div style={{ background: '#fff', border: '1px dashed var(--border)', borderRadius: RADIUS.md, padding: '16px 18px' }}>
          {addingSection ? (
            <form onSubmit={handleAddSection} style={{ display: 'flex', gap: '10px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div style={{ ...fieldGroupStyle, flex: 1, minWidth: '200px' }}>
                <label style={labelStyle}>Category</label>
                <select value={newSectionCategory} onChange={(e) => setNewSectionCategory(e.target.value as SectionCategory)} style={inputStyle}>
                  {SECTION_CATEGORY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit" disabled={sectionSubmitting} style={primaryButtonStyle(sectionSubmitting)}>
                {sectionSubmitting ? 'Adding…' : 'Add section'}
              </button>
              <button type="button" onClick={() => setAddingSection(false)} disabled={sectionSubmitting} style={plainButtonStyle}>
                Cancel
              </button>
              {sectionError && <p style={{ fontSize: '12px', color: 'var(--error)', width: '100%' }}>{sectionError}</p>}
            </form>
          ) : (
            <button onClick={() => setAddingSection(true)} style={plainButtonStyle}>
              + Add Section
            </button>
          )}
        </div>
      </div>
    </main>
  );
}

const pageStyle: CSSProperties = {
  minHeight: '100vh',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  padding: '32px 16px 48px',
};

const thStyle: CSSProperties = { padding: '8px 12px', fontWeight: 700, fontSize: '11px', color: 'var(--muted)' };
const tdStyle: CSSProperties = { padding: '8px 12px', verticalAlign: 'middle' };

const plainButtonStyle: CSSProperties = {
  fontSize: '13px',
  fontWeight: 600,
  padding: '8px 14px',
  border: '1px solid var(--border)',
  borderRadius: 'var(--radius)',
  background: '#fff',
  cursor: 'pointer',
};

const plainButtonLinkStyle: CSSProperties = {
  fontSize: '13px',
  fontWeight: 600,
  padding: '6px 12px',
  border: '1px solid var(--border)',
  borderRadius: 'var(--radius)',
  textDecoration: 'none',
  color: 'var(--text)',
};

const smallClearButtonStyle: CSSProperties = {
  padding: '0 12px',
  border: '1px solid var(--border)',
  borderRadius: 'var(--radius)',
  background: '#fff',
  fontSize: '13px',
  color: 'var(--muted)',
  cursor: 'pointer',
};

const correctionButtonStyle: CSSProperties = {
  fontSize: '11px',
  fontWeight: 600,
  color: 'var(--muted)',
  background: 'none',
  border: '1px solid var(--border)',
  borderRadius: '4px',
  padding: '4px 8px',
  cursor: 'pointer',
  whiteSpace: 'nowrap',
};

// EXPENSE EDIT/DELETE Chunk 2 — Edit/Delete row-action buttons. Same
// treatment (neutral Edit, red-bordered Delete) as the Admin CRUD Phase 1
// pattern (candidates/house-plans pages), sized to match correctionButtonStyle
// above since all three actions share one compact table-row cell.
const rowEditButtonStyle: CSSProperties = {
  ...correctionButtonStyle,
  color: 'var(--text)',
};

const rowDeleteButtonStyle: CSSProperties = {
  ...correctionButtonStyle,
  border: '1px solid var(--error)',
  color: 'var(--error)',
};

function rowDeleteConfirmButtonStyle(disabled: boolean): CSSProperties {
  return {
    fontSize: '13px',
    fontWeight: 600,
    padding: '6px 12px',
    border: '1px solid var(--error)',
    borderRadius: 'var(--radius)',
    background: '#fff',
    color: 'var(--error)',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.6 : 1,
  };
}

// CORRECTED/VOID badge in the history reveal — muted amber for CORRECTED
// (a routine fix), muted red for VOID (removed from the ledger).
function historyBadgeStyle(status: ExpenseStatus): CSSProperties {
  const isVoid = status === 'VOID';
  return {
    fontSize: '11px',
    fontWeight: 700,
    padding: '2px 8px',
    borderRadius: '99px',
    background: isVoid ? '#fef2f2' : '#fffbeb',
    color: isVoid ? 'var(--error)' : '#92400e',
    whiteSpace: 'nowrap',
  };
}

const amberHintStyle: CSSProperties = {
  fontSize: '12px',
  color: '#92400e',
  background: '#fffbeb',
  border: '1px solid #f59e0b',
  borderRadius: '4px',
  padding: '8px 10px',
  margin: 0,
};

const dropdownStyle: CSSProperties = {
  position: 'absolute',
  top: '100%',
  left: 0,
  right: 0,
  zIndex: 10,
  margin: 0,
  marginTop: '4px',
  padding: '4px',
  listStyle: 'none',
  background: '#fff',
  border: '1px solid var(--border)',
  borderRadius: 'var(--radius)',
  boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
  maxHeight: '220px',
  overflowY: 'auto',
};

const dropdownItemStyle: CSSProperties = { padding: '8px 10px', fontSize: '13px', color: 'var(--muted)' };

const dropdownButtonStyle: CSSProperties = {
  width: '100%',
  textAlign: 'left',
  padding: '8px 10px',
  border: 'none',
  background: 'transparent',
  fontSize: '14px',
  cursor: 'pointer',
  borderRadius: '6px',
};

function primaryButtonStyle(disabled: boolean): CSSProperties {
  return {
    fontSize: '13px',
    fontWeight: 600,
    padding: '8px 16px',
    border: 'none',
    borderRadius: 'var(--radius)',
    background: disabled ? 'var(--muted)' : '#111',
    color: '#fff',
    cursor: disabled ? 'not-allowed' : 'pointer',
  };
}
