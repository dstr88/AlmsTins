/**
 * The Verify dashboard's one form for adding wallet addresses and payment links: one box, a list of
 * what was read from it with every address in full, and one button.
 *
 * src/lib/paymentAddressInput.ts reads the box and never changes an address. The select appears only
 * when an address fits more than one network. Each entry is registered by the dashboard's own call
 * (src/lib/verifyRegister.ts), one after the other, so the plan's limit is told entry by entry. What
 * could not be read or was refused stays in the box; what was added leaves it.
 */
import { useId, useState } from 'react';
import type { VerifyDashboardLocale } from '@/i18n/dashboard/verify';
import { getVerifyPaymentForm, type VerifyPaymentFormLocale } from '@/i18n/dashboard/verifyPaymentForm';
import { CHAINS } from '@/lib/chains';
import { shortenAddress } from '@/lib/addressDisplay';
import { readPaymentPaste, type PaymentEntry, type PaymentPaste, type PaymentProblem } from '@/lib/paymentAddressInput';
import { DESTINATION_LABEL_MAX } from '@/lib/verifyDestinationLabel';
import { registerDestination, type RegisterInput } from '@/lib/verifyRegister';
import './PaymentAddressForm.css';

/** What the owner set on one entry: the network they chose and the label as they edited it. */
export interface EntryChoice { rail?: string; label?: string }
export type Choices = Record<string, EntryChoice>;

/** The registration an entry stands for, or null while its network is still to be chosen. */
export function entryRegistration(entry: PaymentEntry, choice: EntryChoice | undefined): RegisterInput | null {
  const label = (choice?.label ?? entry.label ?? '').trim() || null;
  if (entry.kind === 'qr') return { kind: 'qr', rail: 'url', value: entry.value, label };
  const rail = entry.rails.length === 1 ? entry.rails[0] : entry.rails.find((r) => r === choice?.rail);
  return rail ? { kind: 'address', rail, value: entry.value, label } : null;
}

function problemText(p: PaymentProblem, t: VerifyPaymentFormLocale): string {
  return p.reason === 'network' ? t.problemNetwork((p.names ?? []).join(', ')) : t.problem[p.reason];
}

/** The form for a given state: no requests and no state of its own. */
export function PaymentAddressFormView({ t, words, text, paste, choices, refusals, addedCount, busy, onText, onChoice, onSubmit }: {
  t: VerifyPaymentFormLocale;
  words: Pick<VerifyDashboardLocale, 'lang'>;
  text: string; paste: PaymentPaste; choices: Choices;
  /** Why the server refused an entry, by its key. */
  refusals: Record<string, string>;
  addedCount: number; busy: boolean;
  onText: (text: string) => void; onChoice: (key: string, choice: EntryChoice) => void; onSubmit: () => void;
}) {
  const id = useId();
  const { entries, problems } = paste;
  const toChoose = entries.filter((e) => !entryRegistration(e, choices[e.key])).length;
  return (
    <form className="vpf" lang={words.lang} onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
      <h2 className="vpf__title">{t.title}</h2>
      <p className="vpf__hint" id={`${id}-hint`}>{t.hint}</p>
      <textarea
        className="vpf__box" value={text} onChange={(e) => onText(e.target.value)}
        aria-label={t.boxLabel} aria-describedby={`${id}-hint`} placeholder={t.boxPlaceholder}
        rows={Math.min(10, Math.max(3, text.split('\n').length + 1))} disabled={busy}
        spellCheck={false} autoComplete="off" autoCapitalize="off" autoCorrect="off"
      />

      {entries.length > 0 && (
        <div className="vpf__read">
          <h3 className="vpf__subtitle">{t.readTitle}</h3>
          <ul className="vpf__list">
            {entries.map((e) => {
              const choice = choices[e.key] ?? {};
              const short = e.kind === 'address' ? shortenAddress(e.value) : e.value.slice(0, 40);
              return (
                <li key={e.key} className="vpf__item">
                  <span className="vpf__value">{e.value}</span>
                  <div className="vpf__row">
                    {e.rails.length > 1 ? (
                      <select className="vpf__network" value={choice.rail ?? ''} disabled={busy} aria-label={t.networkLabel(short)}
                        onChange={(ev) => onChoice(e.key, { ...choice, rail: ev.target.value })}>
                        <option value="" disabled>{t.chooseNetwork}</option>
                        {e.rails.map((r) => <option key={r} value={r}>{CHAINS[r].name}</option>)}
                      </select>
                    ) : (
                      <span className="vpf__kind">{e.kind === 'address' ? CHAINS[e.rails[0]].name : e.what === 'code' ? t.kindCode : t.kindLink}</span>
                    )}
                    <input className="vpf__name" value={choice.label ?? e.label ?? ''} maxLength={DESTINATION_LABEL_MAX} disabled={busy}
                      onChange={(ev) => onChoice(e.key, { ...choice, label: ev.target.value })}
                      aria-label={t.nameLabel(short)} placeholder={t.namePlaceholder} />
                  </div>
                  {!e.checked && <p className="vpf__note">{t.compare}</p>}
                  {refusals[e.key] && <p className="vpf__refused" role="alert">{refusals[e.key]}</p>}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {problems.length > 0 && (
        <div className="vpf__problems">
          <h3 className="vpf__subtitle">{t.problemsTitle}</h3>
          <ul className="vpf__list">
            {problems.map((p, i) => (
              <li key={i} className="vpf__problem">
                <span className="vpf__value">{p.source.length > 160 ? `${p.source.slice(0, 160)}…` : p.source}</span>
                <p className="vpf__why">{problemText(p, t)}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="vpf__actions">
        <button className="vd-add__btn" type="submit" disabled={busy || entries.length === 0 || toChoose > 0}>
          {busy ? t.adding : t.add(Math.max(1, entries.length))}
        </button>
        {toChoose > 0 && !busy && <span className="vpf__waiting">{t.stillToChoose(toChoose)}</span>}
        <span className="vpf__added" role="status">{addedCount > 0 && !busy ? `${t.added(addedCount)} ${t.addedNext}` : ''}</span>
      </div>
    </form>
  );
}

export function PaymentAddressForm({ t: words, limitText, full, onChange }: {
  t: VerifyDashboardLocale;
  /** The plan-limit sentence for a kind, as the dashboard words it for the account's plan. */
  limitText: (kind: 'address' | 'qr') => string;
  /** The plan has no room for either kind. The form goes, but never with text still in its box. */
  full: boolean;
  onChange: () => void;
}) {
  const t = getVerifyPaymentForm(words.lang);
  const [text, setText] = useState('');
  const [choices, setChoices] = useState<Choices>({});
  const [refusals, setRefusals] = useState<Record<string, string>>({});
  const [addedCount, setAddedCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const paste = readPaymentPaste(text);

  async function submit() {
    if (busy) return;
    const ready = paste.entries.map((entry) => ({ entry, input: entryRegistration(entry, choices[entry.key]) }));
    if (!ready.length || ready.some((r) => !r.input)) return;
    setBusy(true);
    setAddedCount(0);
    const refused: Record<string, string> = {};
    const left: string[] = [];
    let added = 0;
    for (const { entry, input } of ready) {
      const res = await registerDestination(input!, words, limitText(input!.kind));
      if (res.ok) added++;
      else { refused[entry.key] = res.text; left.push(entry.source); }
    }
    // What was added leaves the box; a repeat of something already handled goes with it.
    left.push(...paste.problems.filter((p) => p.reason !== 'twice').map((p) => p.source));
    setText(left.join('\n'));
    setRefusals(refused);
    setAddedCount(added);
    setBusy(false);
    if (added) onChange();
  }

  if (full && !busy && !text.trim() && !addedCount) return null;
  return (
    <PaymentAddressFormView
      t={t} words={words} text={text} paste={paste} choices={choices} refusals={refusals} addedCount={addedCount} busy={busy}
      onText={(next) => { setText(next); setRefusals({}); setAddedCount(0); }}
      onChoice={(key, choice) => setChoices((all) => ({ ...all, [key]: choice }))}
      onSubmit={() => void submit()}
    />
  );
}
