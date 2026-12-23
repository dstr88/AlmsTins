import type { VerifyRosterLocale } from '@/i18n/dashboard/verifyRoster';

export interface ListAddress { address: string; label: string | null }

/**
 * Addresses a published list carries that the account doesn't have. They are added only on the
 * owner's yes, because whoever can change the website could put a wallet of their own on it.
 */
export function NewListAddresses({ t, fresh, notAdded, busy, onAdd }: {
  t: VerifyRosterLocale; fresh: ListAddress[]; notAdded: string[]; busy: boolean; onAdd: (addresses: string[]) => void;
}) {
  if (!fresh.length && !notAdded.length) return null;
  return (
    <div className="rt-dns">
      {fresh.length > 0 && (
        <>
          <h3 className="rt-section-title rt-section-title--sm">{t.newTitle.replace('{n}', String(fresh.length))}</h3>
          <p className="rt-hint">{t.newBody}</p>
          <ul className="rt-new">
            {fresh.map((a) => <li key={a.address}><code className="rt-code">{a.address}</code>{a.label && <span className="rt-new__label">{a.label}</span>}</li>)}
          </ul>
          <button type="button" className="rt-btn rt-btn--primary" disabled={busy} onClick={() => onAdd(fresh.map((a) => a.address))}>
            {busy ? t.checkingBtn : t.newAddBtn}
          </button>
        </>
      )}
      {notAdded.length > 0 && <p className="rt-hint" role="alert">{t.newNotAdded.replace('{n}', String(notAdded.length))}</p>}
    </div>
  );
}
