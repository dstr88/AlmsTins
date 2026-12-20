/**
 * The form that puts a new address in the place of a registered one, in one step: the new address, how
 * the person confirmed it, and a short reason. The last two go in the record of list changes, so both
 * are asked for; "Not confirmed" is one of the answers. The row it belongs to sends the request
 * (RegistryPanel.tsx) and says what came of it.
 *
 * What is missing is said beside its own field, and focus goes to the first one. The fields stay
 * usable by keyboard while the request runs (read-only or aria-disabled, never disabled).
 */
import { useEffect, useRef, useState } from 'react';
import { CONFIRMATIONS, MAX_REASON_LENGTH } from '@/lib/agentVault/listRules';
import type { Destination } from '@/lib/agentVault/store';
import { copy } from './copy';
import { Status } from './ui';

const words = copy.registry.change;

export interface AddressChange {
  address: string;
  confirmedBy: string;
  reason: string;
}

type Field = keyof AddressChange;
const FIELDS: readonly Field[] = ['address', 'confirmedBy', 'reason'];

/** What each empty field says, or nothing when everything asked for is there. The server has the last word on all three. */
export function missingFrom(change: AddressChange): Partial<Record<Field, string>> {
  return {
    ...(change.address.trim() ? {} : { address: words.needAddress }),
    ...(change.confirmedBy ? {} : { confirmedBy: words.needConfirmed }),
    ...(/[\p{L}\p{N}]/u.test(change.reason) ? {} : { reason: words.needReason }),
  };
}

export interface ChangeAddressProps {
  destination: Pick<Destination, 'id' | 'address'>;
  /** The request is running. */
  working: boolean;
  /** Why the last try was refused, in plain words. */
  error: string | null;
  onSubmit: (change: AddressChange) => void;
  onCancel: () => void;
}

export default function ChangeAddress({ destination, working, error, onSubmit, onCancel }: ChangeAddressProps) {
  const [change, setChange] = useState<AddressChange>({ address: '', confirmedBy: '', reason: '' });
  const [missing, setMissing] = useState<Partial<Record<Field, string>>>({});
  const base = `ag-change-${destination.id}`;
  const form = useRef<HTMLFormElement | null>(null);
  const focusOn = (field: Field) => form.current?.querySelector<HTMLElement>(`[name="${field}"]`)?.focus();

  // The button that opened the form has been pressed: the person goes on from its first field.
  useEffect(() => focusOn('address'), []);

  const set = (field: Field, value: string) => {
    if (working) return;
    setChange((prev) => ({ ...prev, [field]: value }));
    setMissing((prev) => ({ ...prev, [field]: undefined }));
  };
  const field = (name: Field, help = false) => ({
    id: `${base}-${name}`,
    name,
    'aria-required': true,
    'aria-invalid': missing[name] ? true : undefined,
    'aria-describedby': [missing[name] ? `${base}-${name}-error` : '', help ? `${base}-${name}-help` : ''].filter(Boolean).join(' ') || undefined,
  });
  const problem = (name: Field) =>
    missing[name] ? (
      <p className="ag-change__error" id={`${base}-${name}-error`}>
        {missing[name]}
      </p>
    ) : null;

  return (
    <form
      ref={form}
      className="ag-change"
      aria-labelledby={`${base}-title`}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (working) return;
        const gaps = missingFrom(change);
        setMissing(gaps);
        const first = FIELDS.find((f) => gaps[f]);
        if (first) focusOn(first);
        else onSubmit(change);
      }}
    >
      <h3 className="ag-change__title" id={`${base}-title`}>
        {words.title}
      </h3>
      <p className="ag-hint">{words.lede}</p>
      <p className="ag-change__now">
        {words.current}
        <span className="ag-mono">{destination.address}</span>
      </p>

      <div className="ag-change__field">
        <label className="ag-field" htmlFor={`${base}-address`}>
          {words.address}
        </label>
        <input
          {...field('address')}
          className="ag-input ag-mono"
          type="text"
          value={change.address}
          maxLength={200}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          readOnly={working}
          onChange={(e) => set('address', e.target.value)}
        />
        {problem('address')}
      </div>

      <div className="ag-change__field">
        <label className="ag-field" htmlFor={`${base}-confirmedBy`}>
          {words.confirmed}
        </label>
        <select
          {...field('confirmedBy', true)}
          className="ag-select"
          value={change.confirmedBy}
          aria-disabled={working || undefined}
          onChange={(e) => set('confirmedBy', e.target.value)}
        >
          <option value="">{words.choose}</option>
          {CONFIRMATIONS.map((c) => (
            <option key={c} value={c}>
              {words.confirmedBy[c]}
            </option>
          ))}
        </select>
        {problem('confirmedBy')}
        <p className="ag-change__help" id={`${base}-confirmedBy-help`}>
          {words.confirmedHelp}
          {change.confirmedBy === 'not_confirmed' ? ` ${words.notConfirmed}` : ''}
        </p>
      </div>

      <div className="ag-change__field">
        <label className="ag-field" htmlFor={`${base}-reason`}>
          {words.reason}
        </label>
        <input
          {...field('reason', true)}
          className="ag-input"
          type="text"
          value={change.reason}
          placeholder={words.reasonPlaceholder}
          maxLength={MAX_REASON_LENGTH}
          autoComplete="off"
          readOnly={working}
          onChange={(e) => set('reason', e.target.value)}
        />
        {problem('reason')}
        <p className="ag-change__help" id={`${base}-reason-help`}>
          {words.reasonHelp(MAX_REASON_LENGTH)}
        </p>
      </div>

      <p className="ag-hint">{words.flagNote}</p>
      <div className="ag-form">
        <button className="ag-btn ag-btn--primary" type="submit" aria-disabled={working || undefined}>
          {working ? words.working : words.submit}
        </button>
        <button className="ag-btn" type="button" aria-disabled={working || undefined} onClick={() => { if (!working) onCancel(); }}>
          {words.cancel}
        </button>
      </div>
      <Status kind={error ? 'bad' : 'working'}>{error ?? (working ? words.working : null)}</Status>
    </form>
  );
}
