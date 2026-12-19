import { useState } from 'react';
import { fillCopy } from '@/i18n/verifyWebsite';
import { readDestinationInput } from '@/lib/verifyDestinationInput';
import { shortenAddress } from '@/lib/addressDisplay';
import type { TestView } from '@/lib/websiteGuard/server/views';
import { SatoshiTest, type SatoshiTestApi } from '../SatoshiTest';
import { chainName, errorText, type GuardProps } from './guardClient';

/**
 * Names one wallet and takes its satoshi test. Whether the wallet is the website's is only known
 * once the test is passed (`wrong`), so nobody can try addresses to find out.
 */
export function ControlWalletTest({ t, d, act, website, place, test, intro, wrong = null, onPassed }: GuardProps & {
  website: string;
  /** Where the test belongs: { website } or { changeId }, with the purpose and the slot. */
  place: Record<string, unknown>;
  test: TestView | undefined;
  intro: string;
  /** Set when the wallet passed but isn't good for this: why. */
  wrong?: string | null;
  onPassed?: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [address, setAddress] = useState('');
  const [rail, setRail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const read = readDestinationInput(address);
  const rails: string[] = read.kind === 'address' ? [...read.rails] : [];
  const chosen = rails.includes(rail) ? rail : rails[0] ?? '';

  async function name() {
    if (read.kind !== 'address') { setError(t.errors.invalid_address); return; }
    setBusy(true); setError(null);
    const reply = await act({ action: 'wallet', ...place, rail: chosen, address: read.value }).catch(() => null);
    setBusy(false);
    if (!reply?.ok) { setError(errorText(t, reply?.error, website)); return; }
    setEditing(false); setAddress('');
  }

  if (test && !editing && !wrong) {
    const api: SatoshiTestApi = {
      read: () => act({ action: 'testRead', testId: test.id }),
      issue: (receiver) => act({ action: 'testAmount', testId: test.id, receiver }),
      check: () => act({ action: 'testCheck', testId: test.id }),
    };
    return (
      <div className="vd-prove">
        <p className="vwg__wallet">{shortenAddress(test.value)} · {chainName(test.rail)}</p>
        <SatoshiTest key={`${test.id}:${test.value}`} testKey={test.id} rail={test.rail} value={test.value} chain={chainName(test.rail)}
          t={d} api={api} intro={intro} provenText={fillCopy(t.walletShown, { wallet: shortenAddress(test.value), chain: chainName(test.rail) })}
          extra={{ not_control_wallet: errorText(t, 'not_control_wallet', website), same_wallet: t.errors.same_wallet }}
          onProven={() => onPassed?.()} />
        <button type="button" className="vwg__link" onClick={() => setEditing(true)}>{t.otherWallet}</button>
      </div>
    );
  }
  return (
    <form className="vwg__form" onSubmit={(e) => { e.preventDefault(); void name(); }}>
      {wrong && <p className="vwg__failed" role="alert">{wrong}</p>}
      <label className="vwg__label">
        {t.addressLabel}
        <input className="vwg__input vwg__input--mono" value={address} onChange={(e) => { setAddress(e.target.value); setError(null); }} spellCheck={false} autoComplete="off" />
      </label>
      {rails.length > 1 && (
        <label className="vwg__label">
          {t.networkLabel}
          <select className="vwg__input" value={chosen} onChange={(e) => setRail(e.target.value)}>
            {rails.map((r) => <option key={r} value={r}>{chainName(r)}</option>)}
          </select>
        </label>
      )}
      <button type="submit" className="vwg__btn" disabled={busy || !address.trim()}>{busy ? t.working : t.next}</button>
      {error && <p className="vwg__failed" role="alert">{error}</p>}
    </form>
  );
}
