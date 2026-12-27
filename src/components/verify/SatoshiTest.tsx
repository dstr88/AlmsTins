import { useEffect, useRef, useState, type ReactNode } from 'react';
import { VERIFY_EVM_RAILS, VERIFY_RECEIVER_RAILS } from '@/lib/chains';
import { formatDateTime, formatTime } from '@/lib/format';
import { CopyButton } from '@/components/ui/CopyButton';
import { KeyVisibleNote } from './KeyVisibleNote';
import type { VerifyDashboardLocale } from '@/i18n/dashboard/verify';
import type { Lang } from '@/lib/i18n/locale';
import './VerifyDashboard.css';

// The satoshi test (rule bound_v1): the owner sends an EXACT amount FROM their
// registered address TO that same address, from their own wallet app. The amount is
// issued only when they tap "I'm ready to send" (never on panel open), and the panel
// never shows an address to send to: only the first 6 / last 4 of their own, to check
// against their wallet. Read-only: we never ask them to connect or sign, and never move funds.
interface SelfSendChallenge {
  amount: string;
  baseAmount: string;
  unit: string;
  baseUnit: string | null;
  /** Tron: the second address the owner named (Tron refuses a send to yourself). Null elsewhere. */
  receiver: string | null;
  issuedAt: string;
  expiresAt: string;
  /** End of the 2h after expiry in which a send made in time can still be found. */
  checkUntil: string;
  /** Past expiresAt but before checkUntil: we keep checking, and don't ask for a resend. */
  late: boolean;
  expired: boolean;
}

const SS_POLL_MS = 20_000;
const SS_POLL_FOR_MS = 15 * 60_000;
// Outcomes after which checking again can't help until the merchant acts. Not
// 'checking_late': a send made in time can still turn up until checkUntil.
const SS_FINAL = new Set(['proven', 'already_proven', 'expired', 'no_challenge', 'claimed_elsewhere', 'unsupported_rail', 'not_address']);
// "I'm ready to send" errors, as panel codes. 'unavailable' here means we couldn't set the
// test up, not that a test in progress couldn't be checked, so it gets its own code.
const SS_ISSUE_ERRORS: Record<string, string> = {
  unsupported_rail: 'unsupported_rail',
  rate_limited: 'rate_limited', unavailable: 'issue_unavailable', busy: 'busy',
  receiver_required: 'receiver_required', invalid_receiver: 'invalid_receiver', receiver_is_self: 'receiver_is_self',
};

/** Replace {tokens} in a copy string. */
function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
}

/** Replace {tokens} in a copy string, rendering the substituted values in bold. */
function fillBold(template: string, vars: Record<string, string>): ReactNode[] {
  return template.split(/(\{\w+\})/).map((part, i) => {
    const key = /^\{\w+\}$/.test(part) ? part.slice(1, -1) : '';
    return key && key in vars ? <strong key={i}>{vars[key]}</strong> : part;
  });
}

/** An ISO timestamp in the viewer's local time (date + time, or time only). */
function localTime(iso: string, lang: Lang, timeOnly = false): string {
  return timeOnly ? formatTime(iso, lang, { seconds: true }) : formatDateTime(iso, lang);
}

/** The three calls of one test. Each answers as the destination routes do; a throw means offline. */
export interface SatoshiTestApi {
  read: () => Promise<any>;
  /** `receiver`: the second address (Tron), or null where the test goes back to the wallet itself. */
  issue: (receiver: string | null) => Promise<any>;
  check: () => Promise<any>;
}

/** A dashboard destination (VerifyDashboard.tsx) or a website's control wallet (website/) takes the same test. */
export function SatoshiTest({ testKey, rail, value, chain, t, api, again = false, intro, provenText, extra, onProven }: {
  /** A different test resets nothing by itself: the caller gives each one its own key. */
  testKey: string;
  rail: string; value: string; chain: string; t: VerifyDashboardLocale; api: SatoshiTestApi;
  again?: boolean;
  /** Says what the test is for, in place of the destination's own words. */
  intro?: string;
  provenText: string;
  /** More outcomes, with their words. Each one ends the checking. */
  extra?: Record<string, string>;
  onProven: () => void;
}) {
  const [challenge, setChallenge] = useState<SelfSendChallenge | null>(null);
  const [issuing, setIssuing] = useState(false);
  const [checking, setChecking] = useState(false);
  const [armed, setArmed] = useState(false); // "I've sent it" tapped: also check on tab focus
  const [polling, setPolling] = useState(false); // the every-20-s window (15 minutes)
  const [stopped, setStopped] = useState(false);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [retryAt, setRetryAt] = useState<string | null>(null); // when a new amount can be drawn
  // Tron: the second address the test goes to, typed by the owner before the amount is drawn.
  const toReceiver = VERIFY_RECEIVER_RAILS.has(rail);
  const [receiverInput, setReceiverInput] = useState('');
  const inFlight = useRef(false);
  const done = useRef(false);
  const pollUntil = useRef(0);

  // Resume a test already under way (a reload, another tab). Reading never issues one.
  useEffect(() => {
    let live = true;
    void api.read()
      .then((data) => { if (live && data?.ok && data.challenge) setChallenge(data.challenge); })
      .catch(() => {});
    return () => { live = false; };
  }, [testKey]);

  async function ready() {
    setIssuing(true); setOutcome(null); setStopped(false);
    try {
      const data = await api.issue(toReceiver ? receiverInput.trim() : null);
      if (data?.ok && data.challenge) {
        setChallenge(data.challenge); setArmed(false); setPolling(false); setLastChecked(null);
      } else {
        const err = String(data?.error ?? '');
        setRetryAt(err === 'rate_limited' && typeof data?.retryAt === 'string' ? data.retryAt : null);
        setOutcome(SS_ISSUE_ERRORS[err] ?? 'error');
      }
    } catch {
      setOutcome('offline');
    } finally { setIssuing(false); }
  }

  async function check() {
    if (inFlight.current || done.current) return;
    inFlight.current = true; setChecking(true);
    try {
      let data: any;
      try { data = await api.check(); }
      catch { setOutcome('offline'); return; } // the browser couldn't reach us: keep checking
      setLastChecked(new Date());
      const code = data?.ok ? String(data.outcome) : 'error';
      setOutcome(code);
      if (SS_FINAL.has(code) || (extra && code in extra)) { setArmed(false); setPolling(false); }
      if (code === 'expired') setChallenge((c) => (c ? { ...c, expired: true } : c));
      if (code === 'checking_late') setChallenge((c) => (c && !c.late ? { ...c, late: true } : c));
      if (code === 'no_challenge') setChallenge(null);
      if (code === 'proven' || code === 'already_proven') { done.current = true; setTimeout(onProven, 1400); }
    } finally { inFlight.current = false; setChecking(false); }
  }

  function sent() {
    pollUntil.current = Date.now() + SS_POLL_FOR_MS;
    setArmed(true); setPolling(true); setStopped(false);
    void check();
  }

  // Check every 20 s for 15 minutes after "I've sent it".
  useEffect(() => {
    if (!polling) return;
    const id = window.setInterval(() => {
      if (Date.now() > pollUntil.current) { setPolling(false); setStopped(true); return; }
      void check();
    }, SS_POLL_MS);
    return () => window.clearInterval(id);
  }, [polling]);

  // And whenever the tab regains focus (back from the wallet app), even after the 15 minutes.
  useEffect(() => {
    if (!armed) return;
    const onVisible = () => { if (document.visibilityState === 'visible') void check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [armed]);

  const last = value.slice(-4);
  const rLast = challenge?.receiver ? challenge.receiver.slice(-4) : '';
  const ok = outcome === 'proven' || outcome === 'already_proven';
  const message = ((): string | null => {
    switch (outcome) {
      case null: case 'no_challenge': case 'checking_late': return null; // the late panel says it
      case 'proven': case 'already_proven': return provenText;
      case 'not_yet': return fill(t.ssNotYet, { chain, last });
      case 'expired': return t.ssExpired;
      case 'wrong_amount':
        if (!challenge) return t.proveError;
        return toReceiver ? fill(t.ssTronWrongAmount, { amount: challenge.amount })
          : fill(t.ssWrongAmount, { amount: challenge.amount, unit: challenge.unit });
      case 'wrong_recipient': return toReceiver ? fill(t.ssTronWrongRecipient, { rLast }) : t.ssWrongRecipient;
      case 'sent_to_not_from': return t.ssSentToNotFrom;
      case 'claimed_elsewhere': return t.ssClaimedElsewhere;
      case 'unsupported_rail': return t.ssUnsupported;
      case 'unavailable': return fill(t.ssUnavailable, { chain });
      case 'offline': return t.ssOffline;
      case 'rate_limited': return retryAt ? fill(t.ssRateLimited, { time: localTime(retryAt, t.lang) }) : t.proveError;
      case 'issue_unavailable': return fill(t.ssIssueUnavailable, { chain });
      case 'busy': return t.ssBusy;
      case 'receiver_required': return t.ssTronReceiverRequired;
      case 'invalid_receiver': return t.ssTronInvalidReceiver;
      case 'receiver_is_self': return t.ssTronReceiverIsSelf;
      default: return extra?.[outcome] ?? t.proveError;
    }
  })();
  const outcomeBox = message && (
    <div className={`vd-prove__outcome ${ok ? 'vd-prove__outcome--ok' : 'vd-prove__outcome--warn'}`} role="status">{message}</div>
  );

  // No test yet: explain it, and issue the amount only on "I'm ready to send".
  if (!challenge) {
    return (
      <>
        {intro && <p className="vd-prove__hint">{intro}</p>}
        {(!intro || toReceiver) && <p className="vd-prove__hint">{toReceiver ? (again ? t.ssTronIntroAgain : t.ssTronIntro) : (again ? t.ssIntroAgain : t.ssIntro)}</p>}
        {toReceiver && (
          <label className="vd-ss__receiver">
            <span className="vd-ss__amount-label">{t.ssTronReceiverLabel}</span>
            <input className="vd-prove__input" value={receiverInput} onChange={(e) => setReceiverInput(e.target.value)}
              placeholder="T…" spellCheck={false} autoComplete="off" />
            <span className="vd-ss__note">{t.ssTronReceiverHint}</span>
          </label>
        )}
        <p className="vd-ss__note">{t.ssNeverNote}</p>
        <div className="vd-prove__row">
          <button className="vd-prove__verify" onClick={ready} disabled={issuing || (toReceiver && !receiverInput.trim())}>
            {issuing ? t.ssIssuingBtn : t.ssReadyBtn}
          </button>
        </div>
        {outcomeBox}
      </>
    );
  }

  // Expired: a new tap draws a NEW amount.
  if (challenge.expired) {
    return (
      <>
        <div className="vd-prove__outcome vd-prove__outcome--warn" role="status">{t.ssExpired}</div>
        <div className="vd-prove__row" style={{ marginTop: '0.6rem' }}>
          <button className="vd-prove__verify" onClick={ready} disabled={issuing}>
            {issuing ? t.ssIssuingBtn : t.ssNewAmountBtn}
          </button>
        </div>
        {outcome !== 'expired' && outcomeBox}
      </>
    );
  }

  // Past the amount's 24 hours but inside the 2h grace: a send made in time may still be
  // indexed or confirmed, so keep checking (button, polling, tab focus) and don't ask for a
  // resend. A merchant who never sent can take a new amount instead.
  if (challenge.late) {
    return (
      <>
        <div className="vd-prove__outcome vd-prove__outcome--warn" role="status">
          {fill(t.ssLate, { time: localTime(challenge.checkUntil, t.lang) })}
        </div>
        <div className="vd-prove__row" style={{ marginTop: '0.6rem' }}>
          <button className="vd-prove__verify" onClick={sent} disabled={checking}>
            {checking ? t.ssCheckingBtn : t.ssCheckAgainBtn}
          </button>
          <button className="vd-prove__get" onClick={ready} disabled={issuing}>
            {issuing ? t.ssIssuingBtn : t.ssNewAmountBtn}
          </button>
        </div>
        {armed && polling && lastChecked && (
          <p className="vd-ss__note vd-ss__note--status">
            {fill(t.ssWaiting, { chain, time: localTime(lastChecked.toISOString(), t.lang, true) })}
          </p>
        )}
        {outcomeBox}
      </>
    );
  }

  const validUntil = localTime(challenge.expiresAt, t.lang);
  return (
    <>
      <p className="vd-ss__heading">{t.ssHeading}</p>
      <p className="vd-prove__hint">
        {toReceiver && challenge.receiver
          ? fillBold(t.ssTronAddressStep, { last, rFirst: challenge.receiver.slice(0, 6), rLast })
          : fillBold(t.ssAddressStep, { first: value.slice(0, 6), last })}
      </p>
      <div className="vd-ss__amount">
        <span className="vd-ss__amount-label">{t.ssAmountLabel}</span>
        <span className="vd-ss__amount-value">{challenge.amount} {challenge.unit}</span>
        <CopyButton value={challenge.amount} kind="value" className="vd-prove__copy" lang={t.lang} words={{ idle: t.ssCopyAmountBtn, copied: t.copied }} />
      </div>
      {challenge.baseUnit && (
        <p className="vd-ss__note">
          {fill(t.ssBaseUnits, { n: Number(challenge.baseAmount).toLocaleString(t.lang), unit: challenge.baseUnit })}
        </p>
      )}
      <p className="vd-ss__note">{t.ssCommaNote}</p>
      <p className="vd-prove__hint">{toReceiver ? t.ssTronFeeNote : fill(t.ssFeeNote, { coin: challenge.unit })}</p>
      <KeyVisibleNote rail={rail} t={t} />
      {VERIFY_EVM_RAILS.has(rail) && <p className="vd-prove__hint">{fill(t.ssEvmNote, { chain })}</p>}
      <p className="vd-ss__note">{t.ssNeverNote}</p>
      <p className="vd-prove__hint">{fillBold(t.ssValidUntil, { time: validUntil })}</p>
      <div className="vd-prove__row">
        <button className="vd-prove__verify" onClick={sent} disabled={checking}>
          {checking ? t.ssCheckingBtn : armed ? t.ssCheckAgainBtn : t.ssSentBtn}
        </button>
      </div>
      {armed && polling && lastChecked && (
        <p className="vd-ss__note vd-ss__note--status">
          {fill(t.ssWaiting, { chain, time: localTime(lastChecked.toISOString(), t.lang, true) })}
        </p>
      )}
      {armed && <p className="vd-ss__note">{t.ssDontResend}</p>}
      {stopped && <p className="vd-ss__note">{fill(t.ssStopped, { time: validUntil })}</p>}
      {outcomeBox}
    </>
  );
}
