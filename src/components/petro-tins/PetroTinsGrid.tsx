import { useCallback } from 'react';
import { deleteThing } from './deletedStore';
import { reloadSheets, useSheets } from './sheetsStore';
import { reloadTins, useTins } from './tinsStore';
import DebtTin from './DebtTin';
import CreditCardChargesGrid from './CreditCardChargesGrid';
import SharedCCGrid from './SharedCCGrid';
import SlushTin from './SlushTin';
import QuickCalcTable from './QuickCalcTable';
import './PetroTinsGrid.css';
import { formatUsd } from '@/lib/format';

export default function PetroTinsGrid() {
  const { tins, status } = useTins();
  const { sheets } = useSheets();
  const loading = status === 'loading';
  // The session ended while the page was open: the API answers 401, or 404 while PetroTins is
  // owner-only (the middleware hides it from anyone signed out).
  const signedOut = status === 'signed-out';

  /** Reloads everything on the page: the tins every part of it shares, and the shared sheets. */
  const load = useCallback(async () => {
    await Promise.all([reloadTins(), reloadSheets()]);
  }, []);

  const handleEdit   = (id: string) => { (window as any).openEditTin?.(id); };
  /** The card or slush fund has already asked "Are you sure?" (DeletePrompt.tsx). */
  const handleDelete = async (id: string) => {
    const saved = await deleteThing(`/api/petro-tins/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!saved.ok) alert(saved.message);
    await load();
  };
  const handleAddEntry = (id: string) => {
    const tin = tins.find(t => t.id === id);
    if (tin) (window as any).openAddEntry?.(id, tin.type);
  };

  if (loading) return <p className="pt-grid__loading">Loading…</p>;
  if (signedOut) {
    return (
      <p className="pt-grid__loading">
        Your session has ended. <a href="/login?next=%2Fdashboard%2Fpetro-tins">Sign in again</a> to see your tins.
      </p>
    );
  }

  const debtTins     = tins.filter(t => t.type === 'debt');
  const businessTins = tins.filter(t => t.type === 'business');
  const slushTins    = tins.filter(t => t.isSlush);

  // Summary numbers
  const thisMonth = new Date().toISOString().slice(0, 7);
  let totalIncome = 0, totalExpense = 0, totalDebt = 0, monthlyInterest = 0;
  for (const tin of tins) {
    if (tin.type === 'debt') {
      totalDebt += tin.balance ?? 0;
      monthlyInterest += (tin.balance ?? 0) * ((tin.apr ?? 0) / 12);
    }
    for (const e of (tin.entries ?? [])) {
      if (!e.entryDate.startsWith(thisMonth)) continue;
      if (e.kind === 'income')  totalIncome  += e.amount;
      if (e.kind === 'expense') totalExpense += e.amount;
    }
  }
  const net = Math.round((totalIncome - totalExpense) * 100) / 100;

  return (
    <div className="pt-grid">
      {/* The month's totals, and a calculator beside them. Bills and the register are at the top of
          the page (BillsAndRegister.tsx); a second box with the same entries used to stand here. */}
      <div className="pt-grid__summary">
        <div>
          <div className="pt-summary__title">Cash Flow Summary</div>
          <div className="pt-summary__row">
            <span className="pt-summary__label">Total Income</span>
            <span className="pt-summary__val gain">{formatUsd(totalIncome)}</span>
          </div>
          <div className="pt-summary__row">
            <span className="pt-summary__label">Total Expenses</span>
            <span className="pt-summary__val loss">{formatUsd(totalExpense)}</span>
          </div>
          <div className="pt-summary__divider" />
          <div className="pt-summary__row pt-summary__row--net">
            <span className="pt-summary__label">Net Cash Flow</span>
            <span className={`pt-summary__val ${net >= 0 ? 'gain' : 'loss'}`}>{formatUsd(net)}</span>
          </div>
          <div className="pt-summary__divider" />
          <div className="pt-summary__row">
            <span className="pt-summary__label">Total Debt</span>
            <span className="pt-summary__val loss">{formatUsd(totalDebt)}</span>
          </div>
          <div className="pt-summary__row">
            <span className="pt-summary__label">Monthly Interest</span>
            <span className="pt-summary__val loss">{formatUsd(monthlyInterest)}</span>
          </div>
          <div className="pt-summary__row">
            <span className="pt-summary__label">Est. Annual Interest</span>
            <span className="pt-summary__val loss">{formatUsd(monthlyInterest * 12)}</span>
          </div>
        </div>
        <QuickCalcTable />
      </div>

      {/* Debt tins */}
      {debtTins.length > 0 && (
        <div className="pt-grid__zone pt-grid__zone--debt">
          <div className="pt-grid__zone-label">Debt</div>
          <CreditCardChargesGrid debtTins={debtTins} />
          <div className="pt-grid__debt-grid">
            {debtTins.map(tin => (
              <DebtTin
                key={tin.id}
                tin={tin}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onAddEntry={handleAddEntry}
                onRefresh={load}
              />
            ))}
          </div>
        </div>
      )}

      {/* Divider + business tins */}
      {businessTins.length > 0 && (
        <div className="pt-grid__zone pt-grid__zone--income">
          <div className="pt-grid__zone-divider" />
          <div className="pt-grid__zone-label">Income &amp; Business</div>
          <div className="pt-grid__income-grid">
            {businessTins.map(tin => (
              <div key={tin.id} className="pt-business-placeholder">
                {/* BusinessTin component goes here */}
                <p style={{ color: 'var(--text-muted)', padding: '1rem' }}>{tin.name}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Slush tin — simple balance card, not a register */}
      {slushTins.map(tin => (
        <div key={tin.id} className="pt-grid__zone pt-grid__zone--slush">
          <SlushTin
            tin={tin}
            onDelete={handleDelete}
            onRefresh={load}
          />
        </div>
      ))}

      {/* Card charges shared with the people on a sheet. The sheets themselves are under the
          register at the top of the page (SharedSheets.tsx). */}
      {sheets.length > 0 && (
        <div className="pt-grid__zone pt-grid__zone--splits">
          <div className="pt-grid__zone-label">Shared Expenses</div>
          <SharedCCGrid debtTins={debtTins} />
        </div>
      )}

      {tins.length === 0 && (
        <div className="pt-grid__empty">
          <p>No tins yet. Add a Debt Tin to start tracking what you owe.</p>
        </div>
      )}
    </div>
  );
}
