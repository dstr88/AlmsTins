/**
 * The field that adds, changes or removes the owner's own label on one destination, under its row
 * on the Verify dashboard. Saving an empty field removes the label. The rule for the text and the
 * request are src/lib/verifyDestinationLabel.ts; the words are the dashboard locale's; the look is
 * the row panel's (VerifyDashboard.css). Not the status a payer sees (labels/VerifyLabelBadge.tsx).
 *
 * The field takes the focus when it opens, Enter saves and Escape cancels. The row's button gets
 * the focus back when it closes (VerifyDashboard.tsx), after the list has reloaded on a save.
 */
import { useEffect, useId, useRef, useState } from 'react';
import type { VerifyDashboardLocale } from '@/i18n/dashboard/verify';
import { DESTINATION_LABEL_MAX, saveDestinationLabel } from '@/lib/verifyDestinationLabel';

export function DestinationLabelEditor({ id, label, t, onSaved, onClose }: {
  id: string; label: string | null; t: VerifyDashboardLocale;
  onSaved: () => void | Promise<void>; onClose: () => void;
}) {
  const [text, setText] = useState(label ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const field = useRef<HTMLInputElement | null>(null);
  const uid = useId();
  useEffect(() => { field.current?.select(); field.current?.focus(); }, []);

  async function save() {
    if (busy) return;
    setBusy(true); setErr(null);
    const res = await saveDestinationLabel(id, text, t);
    if (!res.ok) { setErr(res.text); setBusy(false); return; }
    await onSaved();
    onClose();
  }

  return (
    <form className="vd-prove" onSubmit={(e) => { e.preventDefault(); void save(); }}
      onKeyDown={(e) => { if (e.key === 'Escape' && !busy) onClose(); }}>
      <label className="vd-label__name" htmlFor={`${uid}-field`}>{t.labelFieldName}</label>
      <div className="vd-prove__row vd-label__row">
        <input ref={field} id={`${uid}-field`} className="vd-prove__input" value={text} maxLength={DESTINATION_LABEL_MAX}
          onChange={(e) => setText(e.target.value)} autoComplete="off"
          aria-describedby={`${uid}-note`} aria-invalid={err ? true : undefined} />
        <button className="vd-prove__verify" type="submit" disabled={busy}>{busy ? t.labelSavingBtn : t.labelSaveBtn}</button>
        <button className="vd-prove__copy" type="button" onClick={onClose} disabled={busy}>{t.labelCancelBtn}</button>
      </div>
      {err && <p className="vd-prove__outcome vd-prove__outcome--warn vd-label__err" role="alert">{err}</p>}
      <p className="vd-label__note" id={`${uid}-note`}>{label ? `${t.labelRemoveHint} ${t.labelNote}` : t.labelNote}</p>
    </form>
  );
}
