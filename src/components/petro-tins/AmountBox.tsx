import { useState } from 'react';
import { formatUsd } from '@/lib/format';
import { readAmount } from '@/lib/petro-tins/register';
import type { WriteOutcome } from './saveResult';
import { reloadTins } from './tinsStore';

interface Props {
  /** What is saved, or null when nothing is. */
  value: number | null;
  /** Shown faded while nothing is saved. */
  placeholder: string;
  label: string;
  /** Null when the box was emptied, which only happens with `clears`. */
  save: (amount: number | null) => Promise<WriteOutcome>;
  onError: (message: string | null) => void;
  clears?: boolean;
  autoFocus?: boolean;
}

/** A dollar box that saves on Enter or on leaving it. Leaving it untouched saves nothing. */
export default function AmountBox({ value, placeholder, label, save, onError, clears = false, autoFocus }: Props) {
  const [typed, setTyped] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function commit() {
    if (typed === null || saving) return;
    const amount = typed.trim() ? readAmount(typed) : null;
    if (typed.trim() && amount === null) return onError('Enter the amount as a number, for example 84.50.');
    onError(null);
    if (amount === value || (amount === null && !clears)) return setTyped(null);
    setSaving(true);
    const saved = await save(amount);
    if (saved.ok) {
      await reloadTins();
      setTyped(null);
    } else {
      onError(saved.message); // what was typed stays in the box
    }
    setSaving(false);
  }

  return (
    <input
      className="pt-pair__input pt-pair__input--amount pt-amount" inputMode="decimal" autoComplete="off" autoFocus={autoFocus}
      aria-label={label} placeholder={placeholder} readOnly={saving}
      value={typed ?? (value === null ? '' : formatUsd(value))}
      onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value)} onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') void commit();
        if (e.key === 'Escape') { setTyped(null); onError(null); }
      }}
    />
  );
}
