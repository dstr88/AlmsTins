import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { decodeQrFromImageData, decodeQrFromImageFile } from '../../lib/qrScan';
import { hasAnchor, hasPassedTest, listedNow, staleCutoffUtc, walletStanding, type WalletStanding } from '../../lib/verifyAnchor';
import type { VerifyLabel } from '../../lib/verifyLabels';
import { VerifyLabelBadge } from './labels/VerifyLabelBadge';
import { VerifyLabelKey } from './labels/VerifyLabelKey';
import { WalletDates } from './labels/WalletDates';
import type { VerifyDashboardLocale } from '../../i18n/dashboard/verify';
import { screenSignValue } from '../../lib/verifySignScreen';
import PoweredByGoPlus from '../PoweredByGoPlus';
import './VerifyDashboard.css';
import { VERIFY_ADDRESS_RAILS, VERIFY_EVM_RAILS, VERIFY_RECEIVER_RAILS } from '@/lib/chains';
import { formatDateTime, formatTime } from '@/lib/format';
import { CopyButton } from '@/components/ui/CopyButton';
import { QrImage } from '@/components/ui/QrImage';
import { DestinationLabelEditor } from './DestinationLabelEditor';
import { ListedPill } from './ListedPill';
import { listedPillFor } from './listedPillRule';
import { ConflictList } from './ConflictList';
import type { EntityConflictView } from './conflictWords';
import type { Lang } from '@/lib/i18n/locale';
import { isVerifyFirstRun, proveGuideFor } from '@/lib/verifyFirstRun';
import { DESTINATION_LABEL_MAX } from '@/lib/verifyDestinationLabel';
import { registerDestination } from '@/lib/verifyRegister';
import { takeCarriedDestination } from '@/lib/carriedDestination';
import { VerifyFirstRun } from './FirstRunCard';
import { AddressFormatWarning } from '../poisoning/AddressFormatWarning';
import { FirstRunSteps } from './FirstRunSteps';
import { ProveGuide, type ProveMethod } from './ProveGuide';
import { PlanNotice, KeepRow, type PlanNoticeView } from './PlanNotice';
import { PlanBilling, type VerifyBillingView } from './PlanBilling';
import { nextVerifyPlan, VERIFY_PLAN_ORDER, type VerifyPlanId } from '@/lib/verifyPlans';
import { PLAN_PAGES } from '@/lib/billing/planPages';

type ProofStatus = 'unproven' | 'proven' | 'lapsed' | 'revoked';
interface Destination {
  id: string;
  kind: 'address' | 'qr';
  rail: string;
  value: string;
  label: string | null;
  displayHint: string | null;
  proofStatus: ProofStatus;
  proofMethod: string;
  proofDomain: string | null;
  domainAnchoredAt: string | null;
  lastConfirmedAt: string | null;
  provenAt: string | null;
  /** The newest satoshi test this row passed, or null (verifyAnchor.ts hasPassedTest). */
  lastTestedAt: string | null;
  /** The whole wallet's label and dates, over every row the account holds for it
   *  (verifyRegistry.ts listDestinationsForOwner). */
  wallet?: WalletStanding;
  registeredAt: string;
  monitorUrl: string | null;
  monitorStatus: string | null;
  monitorCheckedAt: string | null;
  /** A platform's published list also carries this proven address (guard PR B, spec 3e). */
  platformListedAt?: string | null;
  /** The claim was made under the old self-send check: the satoshi test must be taken again
   *  (on this row) before a domain can verify it. The account's own view only. */
  needsReproof?: boolean;
  /** Paused because the account's plan ended (src/lib/verifyPlanEnd.ts): not shown as verified. */
  pausedAt?: string | null;
  /** Picked by the merchant to stay through a plan's end. */
  keepAt?: string | null;
}

/** What a row needs to offer the Keep box while a plan-end notice runs. */
interface KeepProps {
  notice: PlanNoticeView;
  all: Destination[];
  limits: PlanLimits;
  busy: boolean;
  onKeep: (ids: string[]) => void;
}

const ADDRESS_RAILS: readonly string[] = VERIFY_ADDRESS_RAILS;
/** The Free plan's caps, the fallback until the destinations API answers with the account's own
 *  (verifyEntitlements.ts; null is no limit). The write enforces them; this only words them. */
const LIMITS: PlanLimits = { address: 2, qr: 1, total: null };
/** `total` is a paid plan's cap on both kinds together; the Free plan counts each kind on its own. */
type PlanLimits = { address: number | null; qr: number | null; total: number | null };
// Chain names are proper nouns (kept across languages); only the URL rail is localized.
const CHAIN_LABEL: Record<string, string> = {
  ethereum: 'Ethereum', polygon: 'Polygon', avalanche: 'Avalanche',
  bitcoin: 'Bitcoin', solana: 'Solana', litecoin: 'Litecoin', tron: 'Tron',
  pix: 'PIX', emv: 'EMV QR', upi: 'UPI',
};
function railLabel(rail: string, t: VerifyDashboardLocale): string {
  return rail === 'url' ? t.railUrl : (CHAIN_LABEL[rail] ?? rail);
}

/**
 * A row's own status, in the dashboard's words, when it has no label a payer could see: an address
 * nobody has proven (Registered), one whose proof is gone (Lapsed, Revoked), and every payment link
 * or QR, which keep the words they always had. A proven address has a label instead (rowLabel).
 */
export function statusLabel(s: ProofStatus, t: VerifyDashboardLocale): string {
  if (s === 'lapsed') return t.statusLapsed;
  if (s === 'revoked') return t.statusRevoked;
  if (s === 'proven') return t.statusClaimed; // a payment link: registered to the account
  return t.statusRegistered; // unproven = asserted, no proof yet
}

/**
 * What a payer's check says about this row's wallet today, by the one rule the public lookup uses
 * (verifyAnchor.ts walletStanding): the label and the dates, over every row the account holds for
 * the wallet. The server works it out with the list; a row without it (one just registered in this
 * visit) is rated on its own. Null for a payment link and for an address that is not proven.
 */
export function walletOf(d: Destination): WalletStanding | null {
  if (d.kind !== 'address' || d.proofStatus !== 'proven') return null;
  return d.wallet ?? walletStanding([d], staleCutoffUtc());
}

/** The label on a proven address's row, or null when the row has only a status (statusLabel). It is
 *  the one a payer gets: Disputed while a platform's list also carries the address, and No record
 *  for an address whose listing could not be re-confirmed and whose wallet was never tested. */
export function rowLabel(d: Destination): VerifyLabel | null {
  if (listedPillFor(d)) return 'disputed';
  const wallet = walletOf(d);
  return wallet ? wallet.level ?? 'none' : null;
}

/** "3h ago" / "2d ago" / "just now" for a stored 'YYYY-MM-DD HH:MM:SS' UTC stamp. */
function timeAgo(stamp: string | null, t: VerifyDashboardLocale): string | null {
  if (!stamp) return null;
  const ms = Date.now() - Date.parse(stamp.replace(' ', 'T') + 'Z');
  if (!Number.isFinite(ms) || ms < 0) return null;
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return t.timeAgoJustNow;
  if (mins < 60) return t.timeAgoMinutes.replace('{n}', String(mins));
  const hours = Math.floor(mins / 60);
  if (hours < 24) return t.timeAgoHours.replace('{n}', String(hours));
  return t.timeAgoDays.replace('{n}', String(Math.floor(hours / 24)));
}

/** A press of one of the guide's buttons: open this row's proof on that method. `n` tells two presses apart. */
interface ProveRequest { id: string; method: ProveMethod; n: number }

export default function VerifyDashboard({ t, isDemo = false, entitiesApproved = false, initialDestinationCount = null, platformAccount = false }: {
  t: VerifyDashboardLocale; isDemo?: boolean; entitiesApproved?: boolean;
  /** How many destinations the account held when the page was rendered (null: not read), so the
   *  first-run card is there from the first paint and not after the list loads. */
  initialDestinationCount?: number | null;
  /** Approved for platform lists, or already holding one: never first-run (verifyFirstRun.ts). */
  platformAccount?: boolean;
}) {
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [limits, setLimits] = useState<PlanLimits>(LIMITS);
  const [planName, setPlanName] = useState('');
  const [planId, setPlanId] = useState<string | null>(null);
  const [notice, setNotice] = useState<PlanNoticeView | null>(null);
  const [billing, setBilling] = useState<VerifyBillingView | null>(null);
  const [keepBusy, setKeepBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The destination registered from the first-run card in this visit: the guide is about it.
  const [firstId, setFirstId] = useState<string | null>(null);
  const [proveRequest, setProveRequest] = useState<ProveRequest | null>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch('/api/verify/destinations');
      const data = await res.json();
      if (data.ok) {
        setDestinations(data.destinations);
        setLoaded(true);
        if (data.limits) setLimits({ address: data.limits.address ?? null, qr: data.limits.qr ?? null, total: data.limits.total ?? null });
        if (data.plan?.name) setPlanName(String(data.plan.name));
        if (data.plan?.id) setPlanId(String(data.plan.id));
        setNotice(data.notice ?? null);
        setBilling(data.billing ?? null);
        setError(null);
      }
      else setError(t.loadError);
    } catch {
      setError(t.loadError);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void load(); }, []);

  // The merchant's pick of what stays through a plan's end (src/pages/api/verify/plan-keep.ts).
  async function keep(ids: string[]) {
    setKeepBusy(true);
    try {
      const res = await fetch('/api/verify/plan-keep', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }),
      });
      const data = await res.json().catch(() => ({}));
      // Reload first: a successful load clears the error line, which would hide a refusal.
      await load();
      if (!data.ok) setError(t.keepError);
    } catch {
      setError(t.keepError);
    } finally {
      setKeepBusy(false);
    }
  }

  // What the visitor checked on the public Verify page before signing in (Verify first run,
  // Part D; src/lib/carriedDestination.ts). Read once and removed from the browser in the same
  // step, whoever the account is. Only the first-run card uses it.
  const [carried, setCarried] = useState<string | null>(null);
  useEffect(() => {
    const checked = takeCarriedDestination();
    if (checked) setCarried(checked);
  }, []);

  // The one rule (src/lib/verifyFirstRun.ts), asked with the count the page was rendered with
  // until the list has loaded, then with the live one.
  const firstRun = isVerifyFirstRun({
    isDemo, platformAccount, destinationCount: loaded ? destinations.length : initialDestinationCount,
  });

  // The first destination is on the list at once (the server's own row), then the list reloads
  // for the plan and its limits.
  function registeredFirst(destination: Destination) {
    setDestinations([destination]);
    setLoaded(true);
    setFirstId(destination.id);
    void load();
  }

  return (
    <VerifyDashboardView
      t={t} isDemo={isDemo} entitiesApproved={entitiesApproved} firstRun={firstRun}
      destinations={destinations} limits={limits} planName={planName} planId={planId} loading={loading} error={error}
      notice={notice} keepBusy={keepBusy} onKeep={keep} billing={billing}
      firstId={firstId} proveRequest={proveRequest} carried={carried}
      onChange={load} onRegisteredFirst={registeredFirst}
      onStartProof={(method) => { if (firstId) setProveRequest({ id: firstId, method, n: Date.now() }); }}
    />
  );
}

/** True when a larger Verify plan can be bought. Before the plan loads the dashboard shows Free, which can grow. */
function planCanGrow(id: string | null): boolean {
  if (!id) return true;
  return (VERIFY_PLAN_ORDER as readonly string[]).includes(id) && nextVerifyPlan(id as VerifyPlanId) !== null;
}

/**
 * The dashboard for a given state: no fetching, no state of its own. First-run is the three steps
 * and the one card, and nothing else. Otherwise it is the dashboard as it was, with the proving
 * guide above it in the visit where the first destination was registered.
 */
export function VerifyDashboardView({
  t, isDemo = false, entitiesApproved = false, firstRun, destinations, limits, planName, planId = null, loading, error,
  notice = null, keepBusy = false, onKeep = () => {}, billing = null,
  firstId = null, proveRequest = null, carried = null, onChange, onRegisteredFirst, onStartProof,
}: {
  t: VerifyDashboardLocale; isDemo?: boolean; entitiesApproved?: boolean; firstRun: boolean;
  destinations: Destination[]; limits: PlanLimits; planName: string; loading: boolean; error: string | null;
  /** The plan's id from the destinations API (free, business, pro); null before it loads. */
  planId?: string | null;
  /** The plan-end notice, while one runs (src/lib/verifyPlanEnd.ts). */
  notice?: PlanNoticeView | null; keepBusy?: boolean; onKeep?: (ids: string[]) => void;
  /** What online billing offers this account (PlanBilling.tsx); null while loading or not offered. */
  billing?: VerifyBillingView | null;
  firstId?: string | null; proveRequest?: ProveRequest | null;
  /** What the visitor checked on the public Verify page before signing in; the first-run card starts with it. */
  carried?: string | null;
  onChange: () => void; onRegisteredFirst: (destination: Destination) => void; onStartProof: (method: ProveMethod) => void;
}) {
  const addresses = destinations.filter(d => d.kind === 'address');
  const qrs = destinations.filter(d => d.kind === 'qr');
  // A plan that counts both kinds together closes both sections once the account holds its total.
  const planFull = limits.total !== null && destinations.length >= limits.total;
  // What a section says at its limit: the plan's total on a paid plan, the kind's own number on Free.
  // Below the largest plan, a limit points to Verify's Billing & Plan page (owner decision, Dec 14,
  // 2026: limits link to the upgrade, not to an email address). The largest plan still says to ask.
  const upgradeHref = planCanGrow(planId) ? PLAN_PAGES.verify : null;
  const limitText = (kind: 'address' | 'qr') => limits.total !== null
    ? (upgradeHref ? t.planLimitReached : t.planLimitReachedTop).replace('{plan}', planName).replace('{n}', String(limits.total))
    : t.limitReached.replace('{n}', String(limits[kind] ?? LIMITS[kind]));

  if (firstRun) {
    return (
      <div className="vd">
        {error && <div className="vd__error">{error}</div>}
        <VerifyFirstRun t={t} limitText={limitText} carried={carried} onRegistered={(d) => onRegisteredFirst(d as Destination)} />
        {/* Below the card, only where online billing is offered (testers now): a merchant who came
            for a paid plan can buy it before registering anything. Everyone else keeps the one card. */}
        {!isDemo && !loading && billing?.action && (
          <PlanBilling t={t} planName={planName} held={destinations.length} limits={limits} billing={billing} />
        )}
      </div>
    );
  }

  const first = firstId ? destinations.find(d => d.id === firstId) ?? null : null;
  const keepProps: KeepProps | null = notice && !isDemo
    ? { notice, all: destinations, limits, busy: keepBusy, onKeep }
    : null;
  const guide = first
    ? proveGuideFor({ kind: first.kind, label: rowLabel(first) })
    : null;

  return (
    <div className="vd">
      {guide && first && (
        <>
          {guide.kind === 'address' && <FirstRunSteps t={t} current="prove" />}
          <ProveGuide t={t} guide={guide} rail={first.rail} onStart={onStartProof} />
        </>
      )}

      {isDemo
        ? <div className="vd__demo-banner"><span>{t.demoBanner}</span></div>
        : <div className="vd__notice">{t.notice}</div>}

      {error && <div className="vd__error">{error}</div>}

      {!isDemo && !loading && <PlanBilling t={t} planName={planName} held={destinations.length} limits={limits} billing={billing} />}

      {notice && !isDemo && <PlanNotice t={t} notice={notice} planName={planName} limits={limits} held={destinations.length} upgradeHref={upgradeHref} />}

      {!loading && destinations.length > 0 && !isDemo && <AlertEmailRow t={t} />}
      {!loading && destinations.length > 0 && <VerifySign t={t} />}

      <DestSection title={t.addressesTitle} kind="address" limit={limits.address}
        full={planFull} limitText={limitText('address')} upgradeHref={upgradeHref} keep={keepProps}
        items={addresses} loading={loading} onChange={onChange} t={t} isDemo={isDemo} proveRequest={proveRequest} />
      <DestSection title={t.qrTitle} kind="qr" limit={limits.qr}
        full={planFull} limitText={limitText('qr')} upgradeHref={upgradeHref} keep={keepProps}
        items={qrs} loading={loading} onChange={onChange} t={t} isDemo={isDemo} />

      {isDemo ? <HowToAdd t={t} /> : <EntitiesSection t={t} approved={entitiesApproved} />}
    </div>
  );
}

// Demo-only "how to register your own" guide — wallet address, Stripe link, and the
// exchange path. Pure explainer (no writes); shown in place of the live tools in demo.
function HowToAdd({ t }: { t: VerifyDashboardLocale }) {
  const blocks = [
    { title: t.howToWalletTitle, steps: t.howToWalletSteps },
    { title: t.howToStripeTitle, steps: t.howToStripeSteps },
    { title: t.howToExchangeTitle, steps: t.howToExchangeSteps },
    { title: t.howToCustomerTitle, steps: t.howToCustomerSteps },
  ];
  return (
    <section className="vd-howto">
      <h2 className="vd-howto__heading">{t.howToHeading}</h2>
      {blocks.map((b, i) => (
        <details className="vd-howto__item" key={i} open={i === 0}>
          <summary className="vd-howto__summary">{b.title}</summary>
          <ol className="vd-howto__steps">
            {b.steps.map((s, j) => <li key={j}>{s}</li>)}
          </ol>
        </details>
      ))}
      <a className="vd-howto__cta" href="/verify/login?next=/dashboard/verify">{t.demoSignupCta}</a>
    </section>
  );
}

// SD1: a lapse or swap alert reaches this address (verify-monitor's getOwner falls back to
// the sign-in email when no alert_email is set — this shows what that resolves to today,
// so the merchant never has to guess). GET reads the effective address; POST/clear reuse
// the existing /api/account/alert-email endpoint.
function AlertEmailRow({ t }: { t: VerifyDashboardLocale }) {
  const [email, setEmail] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/account/alert-email').then(r => r.json()).then(data => {
      if (!cancelled && data.ok) setEmail(data.effective ?? null);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, []);

  async function save(value: string) {
    setSaving(true);
    setErr(null);
    try {
      const res = await fetch('/api/account/alert-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alertEmail: value }),
      });
      const data = await res.json();
      if (!data.ok) { setErr(t.alertsInvalid); return; }
      // The server may have stored an explicit address, or (value === '') cleared it back
      // to the sign-in default — re-read so the shown address always reflects the fallback.
      const check = await fetch('/api/account/alert-email').then(r => r.json());
      setEmail(check.ok ? check.effective ?? null : value || null);
      setEditing(false);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch {
      setErr(t.alertsInvalid);
    } finally {
      setSaving(false);
    }
  }

  if (email === null && !editing) return null; // still loading, or nothing to show yet
  return (
    <div className="vd__alertemail">
      {!editing ? (
        <>
          <span>{t.alertsGoTo.replace('{email}', email ?? '')}</span>
          <button type="button" className="vd__alertemail-link" onClick={() => { setDraft(email ?? ''); setEditing(true); setErr(null); }}>
            {t.alertsChange}
          </button>
          {saved && <span className="vd__alertemail-saved">{t.alertsSaved}</span>}
        </>
      ) : (
        <form className="vd__alertemail-form" onSubmit={e => { e.preventDefault(); void save(draft.trim()); }}>
          <input
            type="email" value={draft} onChange={e => setDraft(e.target.value)}
            placeholder={t.alertsPlaceholder} disabled={saving} autoFocus
          />
          <button type="submit" disabled={saving || !draft.trim()}>{t.alertsSave}</button>
          <button type="button" onClick={() => void save('')} disabled={saving}>{t.alertsUseSignIn}</button>
          <button type="button" onClick={() => { setEditing(false); setErr(null); }} disabled={saving}>{t.alertsCancel}</button>
          {err && <span className="vd__alertemail-err">{err}</span>}
        </form>
      )}
    </div>
  );
}

// ── Verified entities (hosted-API-endpoint variant: exchanges / large platforms) ──
interface VEntity {
  id: string;
  domain: string;
  proofStatus: 'unproven' | 'proven';
  challenge: string;
  hasEndpoint: boolean;
  hasKey: boolean;
  apiEndpoint: string | null;
  lastPullStatus: string | null;
  lastPullCount: number;
  /** Entries the last pull wrote as conflicts (guard PR B), and the entries themselves. */
  lastPullConflicts?: number;
  conflicts?: EntityConflictView[];
}

const ENTITY_WK_PATH = '/.well-known/almstins-verify.json';
// Mirrors buildProofFile(challenge, []) in verifyProof.ts — entity proof is
// domain-only, so the published file carries the challenge and an empty list.
function entityProofFile(challenge: string): string {
  return JSON.stringify({ almstins: { version: 1, challenge, addresses: [] } }, null, 2);
}

// A 403 { error: 'not_approved' } from an entity write (approval withdrawn mid-session).
function isNotApproved(res: Response, data: any): boolean {
  return res.status === 403 && data?.error === 'not_approved';
}

// "Platform lists are by approval…" with the {email} token rendered as a mailto link.
const SUPPORT_EMAIL = 'support@almstins.com';
function ApprovalNotice({ t }: { t: VerifyDashboardLocale }) {
  const [before, after = ''] = t.entApprovalNotice.split('{email}');
  return (
    <p className="ve__approval">
      {before}<a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>{after}
    </p>
  );
}

// Platform lists are by approval during early access. An account that is not approved
// sees the explainer and the approval notice instead of the add form, and any rows it
// already has show as "Not published" with Remove only (the API refuses prove/connect for
// it, and the public lookup ignores its rows).
function EntitiesSection({ t, approved }: { t: VerifyDashboardLocale; approved: boolean }) {
  const [entities, setEntities] = useState<VEntity[]>([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch('/api/verify/entities');
      const data = await res.json();
      if (data.ok) setEntities(data.entities);
    } catch { /* ignore */ } finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);

  return (
    <section className="vd-sec ve">
      <div className="vd-sec__head"><h2 className="vd-sec__title">{t.entHeading}</h2></div>
      <p className="ve__intro">{t.entIntro}</p>
      {!approved && <ApprovalNotice t={t} />}
      {(approved || entities.length > 0) && (
        <div className="vd-list">
          {entities.map(e => <EntityCard key={e.id} e={e} t={t} onChange={load} approved={approved} />)}
          {approved && !loading && entities.length === 0 && <p className="vd-sec__empty">{t.entEmpty}</p>}
          {approved && loading && entities.length === 0 && <p className="vd-sec__empty">{t.loading}</p>}
        </div>
      )}
      {approved && <EntityAddForm t={t} onChange={load} />}
    </section>
  );
}

function EntityAddForm({ t, onChange }: { t: VerifyDashboardLocale; onChange: () => void }) {
  const [domain, setDomain] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function submit() {
    const d = domain.trim();
    if (!d) return;
    setBusy(true); setErr(null);
    try {
      const res = await fetch('/api/verify/entities', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ domain: d }),
      });
      const data = await res.json();
      if (isNotApproved(res, data)) { setErr(t.entNotApproved); return; }
      if (data.outcome === 'invalid_domain') { setErr(t.proofInvalidDomain); return; }
      if (data.ok && data.entity) { setDomain(''); onChange(); }
      else setErr(t.entError);
    } catch { setErr(t.entError); } finally { setBusy(false); }
  }
  return (
    <form className="vd-add" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <input className="vd-add__value" value={domain} onChange={(e) => setDomain(e.target.value)}
        placeholder={t.entDomainPlaceholder} spellCheck={false} autoComplete="off" />
      <button className="vd-add__btn" type="submit" disabled={busy || !domain.trim()}>
        {busy ? t.entAddingBtn : t.entAddBtn}
      </button>
      {err && <span className="vd-add__err">{err}</span>}
    </form>
  );
}

function EntityCard({ e, t, onChange, approved }: {
  e: VEntity; t: VerifyDashboardLocale; onChange: () => void; approved: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<{ text: string; ok: boolean } | null>(null);
  const [endpoint, setEndpoint] = useState(e.apiEndpoint ?? '');
  const [apiKey, setApiKey] = useState('');
  const proven = e.proofStatus === 'proven';

  async function del() {
    if (!window.confirm(t.confirmRemove)) return;
    setBusy(true);
    try { await fetch(`/api/verify/entities/${encodeURIComponent(e.id)}`, { method: 'DELETE' }); onChange(); }
    finally { setBusy(false); }
  }

  async function prove() {
    setBusy(true); setOutcome(null);
    try {
      const res = await fetch(`/api/verify/entities/${encodeURIComponent(e.id)}/prove`, { method: 'POST' });
      const data = await res.json();
      if (isNotApproved(res, data)) { setOutcome({ text: t.entNotApproved, ok: false }); return; }
      const ok = data.outcome === 'proven';
      const map: Record<string, string> = {
        proven: t.proofProven, challenge_mismatch: t.proofChallengeMismatch,
        unreachable: t.proofUnreachable, malformed: t.proofMalformed, invalid_domain: t.proofInvalidDomain,
      };
      setOutcome({ text: data.ok ? (map[data.outcome] ?? t.entError) : t.entError, ok });
      if (ok) setTimeout(onChange, 1200);
    } catch { setOutcome({ text: t.entError, ok: false }); } finally { setBusy(false); }
  }

  async function connect() {
    if (!endpoint.trim() || !apiKey.trim()) return;
    setBusy(true); setOutcome(null);
    try {
      const res = await fetch(`/api/verify/entities/${encodeURIComponent(e.id)}/connect`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: endpoint.trim(), apiKey: apiKey.trim() }),
      });
      const data = await res.json();
      if (isNotApproved(res, data)) { setOutcome({ text: t.entNotApproved, ok: false }); return; }
      const ok = data.outcome === 'pulled';
      const map: Record<string, string> = {
        invalid_endpoint: t.entInvalidEndpoint, no_endpoint: t.entInvalidEndpoint, invalid_domain: t.entInvalidEndpoint,
        not_proven: t.entNotProven, encryption_unavailable: t.entEncUnavailable,
        unauthorized: t.entUnauthorized, unreachable: t.entUnreachable, malformed: t.entMalformed,
      };
      const text = ok ? t.entPulled.replace('{n}', String(data.count ?? 0)) : (map[data.outcome] ?? t.entError);
      setOutcome({ text, ok });
      if (ok) { setApiKey(''); setTimeout(onChange, 1400); }
    } catch { setOutcome({ text: t.entError, ok: false }); } finally { setBusy(false); }
  }

  const file = entityProofFile(e.challenge);
  const wkUrl = `https://${e.domain}${ENTITY_WK_PATH}`;

  return (
    <div className="ve-card">
      <div className="ve-card__head">
        <span className="ve-card__domain">{e.domain}</span>
        {/* Not approved: the public lookup ignores this list, so never show it as Verified or synced. */}
        {approved
          ? <span className={`vd-badge vd-badge--${e.proofStatus}`}>{proven ? t.statusProven : t.statusUnproven}</span>
          : <span className="vd-badge vd-badge--unproven">{t.entNotPublished}</span>}
        {approved && proven && e.hasEndpoint && e.lastPullStatus === 'ok' && (
          <span className="ve-card__synced">{t.entSynced.replace('{n}', String(e.lastPullCount))}</span>
        )}
        <button className="vd-row__del" onClick={del} disabled={busy} aria-label={t.removeAria}>✕</button>
      </div>

      {approved && proven && (
        <ConflictList count={e.lastPullConflicts ?? 0} conflicts={e.conflicts ?? []} t={t} />
      )}

      {approved && !proven && (
        <div className="vd-prove">
          <p className="vd-prove__steps">{t.proveStep1.replace('{url}', wkUrl)}</p>
          <pre className="vd-prove__pre">{file}</pre>
          <div className="vd-prove__row">
            <CopyButton value={file} kind="value" className="vd-prove__copy" lang={t.lang} words={{ idle: t.proveCopyBtn, copied: t.copied }} />
            <button className="vd-prove__verify" onClick={prove} disabled={busy}>{busy ? t.proveVerifyingBtn : t.proveVerifyBtn}</button>
          </div>
        </div>
      )}

      {approved && proven && (
        <div className="vd-prove">
          <p className="vd-prove__hint">{t.entConnectPrompt}</p>
          <input className="vd-prove__input" value={endpoint} onChange={(ev) => setEndpoint(ev.target.value)}
            placeholder={t.entEndpointPlaceholder} spellCheck={false} autoComplete="off" />
          <input className="vd-prove__input" type="password" value={apiKey} onChange={(ev) => setApiKey(ev.target.value)}
            placeholder={t.entKeyPlaceholder} autoComplete="off" style={{ marginTop: '0.5rem' }} />
          <div className="vd-prove__row" style={{ marginTop: '0.5rem' }}>
            <button className="vd-prove__verify" onClick={connect} disabled={busy || !endpoint.trim() || !apiKey.trim()}>
              {busy ? t.entConnectingBtn : t.entConnectBtn}
            </button>
          </div>
        </div>
      )}

      {outcome && (
        <div className={`vd-prove__outcome ${outcome.ok ? 'vd-prove__outcome--ok' : 'vd-prove__outcome--warn'}`}>{outcome.text}</div>
      )}
    </div>
  );
}

function DestSection({ title, kind, limit, full, limitText, upgradeHref = null, keep = null, items, loading, onChange, t, isDemo, proveRequest = null }: {
  title: string; kind: 'address' | 'qr'; limit: number | null; full: boolean; limitText: string;
  /** Verify's Billing & Plan page when a larger plan can be bought; null on the largest plan. */
  upgradeHref?: string | null;
  /** While a plan-end notice runs: each row gets the Keep box (PlanNotice.tsx). */
  keep?: KeepProps | null;
  items: Destination[]; loading: boolean; onChange: () => void; t: VerifyDashboardLocale; isDemo?: boolean;
  proveRequest?: ProveRequest | null;
}) {
  // A null limit is a plan with no cap on this kind: the count stands alone, and the add form
  // closes only when the plan's total over both kinds is reached (`full`).
  const atLimit = full || (limit !== null && items.length >= limit);
  return (
    <section className="vd-sec">
      <div className="vd-sec__head">
        <h2 className="vd-sec__title">{title}</h2>
        <span className="vd-sec__count">{limit === null ? items.length : `${items.length} / ${limit}`}</span>
      </div>
      <div className="vd-list">
        {items.map(d => {
          const row = (
            <DestRow key={d.id} d={d} onChange={onChange} t={t} isDemo={isDemo}
              proveRequest={proveRequest?.id === d.id ? proveRequest : null} />
          );
          return keep
            ? <KeepRow key={d.id} t={t} item={d} all={keep.all} limits={keep.limits} busy={keep.busy} onKeep={keep.onKeep}>{row}</KeepRow>
            : row;
        })}
        {!loading && items.length === 0 && (
          <div className="vd-empty">
            <div className="vd-empty__icon" aria-hidden="true">
              {kind === 'address' ? (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="6" width="20" height="13" rx="2.5" /><path d="M2 10h13a2 2 0 0 1 2 2v0a2 2 0 0 1-2 2h-2" />
                </svg>
              ) : (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 14h3v3M21 14v.01M14 21h.01M21 18v3" />
                </svg>
              )}
            </div>
            <h3 className="vd-empty__title">{t.emptyNone}</h3>
            <p className="vd-empty__body">{kind === 'address' ? t.emptyAddrBody : t.emptyQrBody}</p>
            <p className="vd-empty__hint">{t.emptyHint}</p>
          </div>
        )}
        {loading && items.length === 0 && <p className="vd-sec__empty">{t.loading}</p>}
      </div>
      {kind === 'address' && items.length > 0 && <VerifyLabelKey lang={t.lang} owner />}
      {/* Live add-form is hidden in the demo — registering is a real-account action. */}
      {!isDemo && (atLimit
        ? <p className="vd-sec__limit">{limitText}{upgradeHref && <> <a className="vd-sec__upgrade" href={upgradeHref}>{t.upgradeLink}</a></>}</p>
        : <AddForm kind={kind} limitText={limitText} onChange={onChange} t={t} />)}
    </section>
  );
}

// A proven address gets a shareable QR badge. It encodes the public scan URL, so a
// customer scanning it lands on /verify/scan and sees "✓ Verified". Generated in the
// browser (<QrImage>, src/lib/qrMake.ts) and downloadable as a PNG to print or display.
function QrBadge({ d, t }: { d: Destination; t: VerifyDashboardLocale }) {
  const scanUrl = `https://almstins.com/verify/scan?address=${encodeURIComponent(d.value)}`;
  return (
    <div className="vd-qr">
      <QrImage
        text={scanUrl}
        size={220}
        margin={1}
        alt="Verification QR"
        className="vd-qr__img"
        placeholder={() => <div className="vd-qr__img vd-qr__img--loading" />}
        download={{ filename: `almstins-verified-${d.rail}.png`, label: t.qrBadgeDownload, className: 'vd-qr__dl' }}
      >
        <p className="vd-qr__hint">{t.qrBadgeHint}</p>
      </QrImage>
    </div>
  );
}

// What a downloadable PAYMENT QR encodes: the bare receiving address (a wallet can pay
// it; the Almstins checker extracts + verifies it) or a payment-link URL. PIX/UPI store
// only a hash (the raw key is never kept), so no QR can be regenerated for them.
function qrPayload(d: Destination): string | null {
  if (d.kind === 'address') return d.value;
  if (d.kind === 'qr' && d.rail === 'url' && /^https?:\/\//i.test(d.value)) return d.value;
  return null;
}

// A printable QR of the vendor's receiving destination — available the moment it's
// registered (no proof needed; it's just their own address/link). Same in-browser PNG
// generation as QrBadge, but it encodes the destination itself, not the verify URL.
function PaymentQr({ d, t }: { d: Destination; t: VerifyDashboardLocale }) {
  const payload = qrPayload(d);
  if (!payload) return null; // DestRow shows it only when there is one (canPayQr)
  return (
    <div className="vd-qr">
      <QrImage
        text={payload}
        size={220}
        margin={1}
        alt="Payment QR"
        className="vd-qr__img"
        placeholder={() => <div className="vd-qr__img vd-qr__img--loading" />}
        download={{ filename: `almstins-payment-${d.rail}.png`, label: t.qrBadgeDownload, className: 'vd-qr__dl' }}
      >
        <p className="vd-qr__hint">{t.paymentQrHint}</p>
      </QrImage>
    </div>
  );
}

function DestRow({ d, onChange, t, isDemo, proveRequest = null }: {
  d: Destination; onChange: () => void; t: VerifyDashboardLocale; isDemo?: boolean;
  /** The proving guide asked for this row's proof (Verify first run, Part C); null otherwise. */
  proveRequest?: ProveRequest | null;
}) {
  const [busy, setBusy] = useState(false);
  const [proving, setProving] = useState(false);
  const [testing, setTesting] = useState(false);
  const wrap = useRef<HTMLDivElement | null>(null);
  // A press in the proving guide opens this row's proof and brings it into view. On a proven
  // address the satoshi test has a panel of its own.
  useEffect(() => {
    if (!proveRequest) return;
    if (proveRequest.method === 'selfsend' && d.proofStatus === 'proven' && !d.needsReproof) setTesting(true);
    else setProving(true);
    wrap.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [proveRequest?.n]);
  const [showBadge, setShowBadge] = useState(false);
  const [showPay, setShowPay] = useState(false);
  const [monitoring, setMonitoring] = useState(false);
  const [labeling, setLabeling] = useState(false);
  const labelButton = useRef<HTMLButtonElement | null>(null);
  // Domain attestation proves a domain vouches for an address — only meaningful for
  // address destinations, until one is proven AND anchored to a domain. A wallet proven by
  // self-send (Claimed) can still be listed in the domain file to become Verified, unless its
  // claim was made under the old self-send check: then it takes the satoshi test again first,
  // on this same row (it stays Claimed meanwhile).
  const anchored = hasAnchor(d);
  const fresh = listedNow(d, staleCutoffUtc());
  const wallet = walletOf(d);
  const label = rowLabel(d);
  const reprove = d.kind === 'address' && d.proofStatus === 'proven' && !!d.needsReproof;
  const proven = d.kind === 'address' && d.proofStatus === 'proven';
  const canAnchor = proven && !anchored && !reprove;
  // The satoshi test on a proven row: the first one, for an address only a website's list stands
  // behind (Listed becomes Verified), or another one, whenever the owner likes ("Test again").
  const tested = proven && (hasPassedTest(d) || !!wallet?.lastTestedAt);
  const canTest = proven && !reprove;
  const canProve = d.kind === 'address' && (!proven || reprove || canAnchor);
  const proveMode: ProveMode = reprove ? 'reprove' : canAnchor ? 'anchor' : 'prove';
  // A proven address can show its shareable QR badge.
  const canBadge = d.kind === 'address' && d.proofStatus === 'proven';
  // Any proven destination can be watched on its published page for a swap.
  const canMonitor = d.proofStatus === 'proven';
  // A printable payment QR is available the moment a destination is registered
  // (no proof needed — it's the vendor's own address/link). Not for PIX/UPI (hashed).
  const canPayQr = qrPayload(d) !== null;
  async function del() {
    if (!window.confirm(t.confirmRemove)) return;
    setBusy(true);
    try {
      await fetch(`/api/verify/destinations/${encodeURIComponent(d.id)}`, { method: 'DELETE' });
      onChange();
    } finally { setBusy(false); }
  }
  return (
    <div className="vd-rowwrap" ref={wrap}>
      <div className="vd-row">
        <span className="vd-row__rail">{railLabel(d.rail, t)}</span>
        {/* A receiving address, shown whole (D4): someone may send money to it. */}
        <span className="vd-row__value" title={d.value}>{d.displayHint ?? d.value}</span>
        {d.label && <span className="vd-row__label">{d.label}</span>}
        <CopyButton
          value={d.value}
          variant="icon"
          className="vd-row__copy"
          lang={t.lang}
          label={`${t.copyAria} ${d.label ?? d.value}`}
          title={(state) => (state === 'copied' ? t.copied : t.copyAria)}
          words={{ copied: t.copied }}
          icon={
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
          }
        />
        {label
          ? <VerifyLabelBadge label={label} lang={t.lang} className="vd-row__badge" />
          : <span className={`vd-badge vd-badge--${d.proofStatus}`}>{statusLabel(d.proofStatus, t)}</span>}
        <ListedPill d={d} t={t} />
        {anchored && (
          <span className="vd-row__confirmed">
            {fresh
              ? t.lastConfirmed.replace('{time}', timeAgo(d.lastConfirmedAt ?? d.domainAnchoredAt, t) ?? t.timeAgoJustNow)
              : t.confirmationLapsed}
          </span>
        )}
        {canProve && (
          <button className="vd-row__prove" onClick={() => setProving(p => !p)} aria-expanded={proving}>
            {proveMode === 'reprove' ? t.reproveBtn : proveMode === 'anchor' ? t.anchorBtn : t.proveBtn}
          </button>
        )}
        {canTest && (
          <button className="vd-row__prove" onClick={() => setTesting(p => !p)} aria-expanded={testing}>
            {tested ? t.testAgainBtn : t.testFirstBtn}
          </button>
        )}
        {canPayQr && (
          <button className="vd-row__prove" onClick={() => setShowPay(s => !s)} aria-expanded={showPay}>
            {t.paymentQrBtn}
          </button>
        )}
        {canBadge && (
          <button className="vd-row__prove" onClick={() => setShowBadge(s => !s)} aria-expanded={showBadge}>
            {t.qrBadgeBtn}
          </button>
        )}
        {canMonitor && (
          // Watching a pay-to page is not open to owners yet: disabled + "coming soon" (the docs say
          // the same, Dec 14, 2026). The panel and the backend stay built behind it; the API refuses
          // a page from anyone but the deployment owner (src/lib/pageWatch.ts).
          <button className="vd-row__prove" disabled title={t.monitorSoonTitle}
            style={{ opacity: 0.55, cursor: 'not-allowed' }}>
            {t.monitorSoonBtn}
          </button>
        )}
        {!isDemo && (
          <button ref={labelButton} className="vd-row__prove" onClick={() => setLabeling(l => !l)} aria-expanded={labeling}
            aria-label={`${d.label ? t.labelEditBtn : t.labelAddBtn}: ${d.label ?? d.displayHint ?? d.value}`}>
            {d.label ? t.labelEditBtn : t.labelAddBtn}
          </button>
        )}
        {!isDemo && (
          <button className="vd-row__del" onClick={del} disabled={busy} aria-label={t.removeAria}>✕</button>
        )}
        {wallet && label && (
          <WalletDates
            label={label} claimedSince={wallet.claimedSince} lastTestedAt={wallet.lastTestedAt} lang={t.lang} className="vd-row__dates"
            website={wallet.domain ? { domain: wallet.domain, since: wallet.listedSince } : null}
          />
        )}
      </div>
      {labeling && !isDemo && (
        <DestinationLabelEditor id={d.id} label={d.label} t={t} onSaved={onChange}
          onClose={() => { setLabeling(false); labelButton.current?.focus(); }} />
      )}
      {proving && canProve && (
        isDemo
          ? <div className="vd-prove"><p className="vd-prove__hint">{t.demoProveNote}</p></div>
          : <ProvePanel d={d} t={t} mode={proveMode} requested={proveRequest} onProven={() => { setProving(false); onChange(); }} />
      )}
      {testing && canTest && (
        isDemo
          ? <div className="vd-prove"><p className="vd-prove__hint">{t.demoProveNote}</p></div>
          : (
            <div className="vd-prove">
              <p className="vd-prove__hint">{tested ? t.testAgainHint : t.testFirstHint}</p>
              <SelfSendProof d={d} t={t} again={tested} onProven={() => { setTesting(false); onChange(); }} />
            </div>
          )
      )}
      {showPay && canPayQr && <PaymentQr d={d} t={t} />}
      {showBadge && canBadge && <QrBadge d={d} t={t} />}
      {monitoring && canMonitor && (
        isDemo
          ? <div className="vd-prove"><p className="vd-prove__hint">{t.monitorDemoNote}</p></div>
          : <MonitorPanel d={d} t={t} onSaved={onChange} />
      )}
    </div>
  );
}

// Published-source swap monitor — the merchant gives the public page where this
// destination appears; the watchman cron re-fetches it and alerts on a swap.
function MonitorPanel({ d, t, onSaved }: { d: Destination; t: VerifyDashboardLocale; onSaved: () => void }) {
  const [url, setUrl] = useState(d.monitorUrl ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save(next: string | null) {
    setBusy(true); setErr(null);
    try {
      const res = await fetch(`/api/verify/destinations/${encodeURIComponent(d.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ monitorUrl: next }),
      });
      const data = await res.json();
      if (data.ok) onSaved();
      else setErr(data.message ?? t.monitorError);
    } catch {
      setErr(t.monitorError);
    } finally { setBusy(false); }
  }

  // Last-check readout: 'swapped' is the only alarm state; the rest are informational.
  const status = d.monitorStatus;
  const statusText =
    status === 'swapped' ? t.monitorStatusSwapped
    : status === 'present' ? t.monitorStatusPresent
    : status === 'missing' ? t.monitorStatusMissing
    : status === 'unreachable' || status === 'invalid_url' ? t.monitorStatusUnreachable
    : null;

  return (
    <div className="vd-prove">
      <p className="vd-prove__hint">{t.monitorHint}</p>
      <div className="vd-prove__row">
        <input
          className="vd-prove__input"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={t.monitorPlaceholder}
          spellCheck={false}
          autoComplete="off"
        />
        <button className="vd-prove__verify" onClick={() => save(url.trim() || null)} disabled={busy || !url.trim()}>
          {busy ? t.monitorSavingBtn : t.monitorSaveBtn}
        </button>
        {d.monitorUrl && (
          <button className="vd-prove__copy" onClick={() => { setUrl(''); void save(null); }} disabled={busy}>
            {t.monitorStopBtn}
          </button>
        )}
      </div>
      {statusText && <p className="vd-prove__hint" data-monitor={status ?? ''}>{statusText}</p>}
      {err && <span className="vd-add__err">{err}</span>}
    </div>
  );
}

// The satoshi test (rule bound_v1): the merchant sends an EXACT amount FROM their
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

const EVM_RAILS = VERIFY_EVM_RAILS;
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

function SelfSendProof({ d, t, again = false, onProven }: {
  d: Destination; t: VerifyDashboardLocale; onProven: () => void;
  /** The wallet has passed the test before: the same test, and only "Last tested" moves. */
  again?: boolean;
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
  const toReceiver = VERIFY_RECEIVER_RAILS.has(d.rail);
  const [receiverInput, setReceiverInput] = useState('');
  const inFlight = useRef(false);
  const done = useRef(false);
  const pollUntil = useRef(0);
  const base = `/api/verify/destinations/${encodeURIComponent(d.id)}`;

  // Resume a test already under way (a reload, another tab). Reading never issues one.
  useEffect(() => {
    let live = true;
    void fetch(`${base}/deposit-challenge`)
      .then((r) => r.json())
      .then((data) => { if (live && data?.ok && data.challenge) setChallenge(data.challenge); })
      .catch(() => {});
    return () => { live = false; };
  }, [d.id]);

  async function ready() {
    setIssuing(true); setOutcome(null); setStopped(false);
    try {
      const res = await fetch(`${base}/deposit-challenge`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(toReceiver ? { ready: true, receiver: receiverInput.trim() } : { ready: true }),
      });
      const data = await res.json().catch(() => null);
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
      let res: Response;
      try { res = await fetch(`${base}/deposit-verify`, { method: 'POST' }); }
      catch { setOutcome('offline'); return; } // the browser couldn't reach us: keep checking
      const data = await res.json().catch(() => null);
      setLastChecked(new Date());
      const code = data?.ok ? String(data.outcome) : 'error';
      setOutcome(code);
      if (SS_FINAL.has(code)) { setArmed(false); setPolling(false); }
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

  const chain = railLabel(d.rail, t);
  const last = d.value.slice(-4);
  const rLast = challenge?.receiver ? challenge.receiver.slice(-4) : '';
  const ok = outcome === 'proven' || outcome === 'already_proven';
  const message = ((): string | null => {
    switch (outcome) {
      case null: case 'no_challenge': case 'checking_late': return null; // the late panel says it
      case 'proven': case 'already_proven': return again ? t.ssProvenAgain : rowLabel(d) === 'listed' ? t.ssProvenListed : t.ssProven;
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
      default: return t.proveError;
    }
  })();
  const outcomeBox = message && (
    <div className={`vd-prove__outcome ${ok ? 'vd-prove__outcome--ok' : 'vd-prove__outcome--warn'}`} role="status">{message}</div>
  );

  // No test yet: explain it, and issue the amount only on "I'm ready to send".
  if (!challenge) {
    return (
      <>
        <p className="vd-prove__hint">{toReceiver ? (again ? t.ssTronIntroAgain : t.ssTronIntro) : (again ? t.ssIntroAgain : t.ssIntro)}</p>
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
          : fillBold(t.ssAddressStep, { first: d.value.slice(0, 6), last })}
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
      {EVM_RAILS.has(d.rail) && <p className="vd-prove__hint">{fill(t.ssEvmNote, { chain })}</p>}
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

// "Prove ownership" — two methods. The satoshi test (no website): the merchant sends an
// exact amount from the address back to itself. Domain: the owner publishes a
// /.well-known file we fetch and match. Proof is per-address (self-send) or per-domain
// (the file covers every address it lists). Modes:
//  - 'prove':   an unproven address, both methods.
//  - 'anchor':  the Claimed → Verified step for an address already proven by self-send: only
//               the file can anchor it, so there is no self-send tab and no DNS alternative
//               (DNS carries no address list).
//  - 'reprove': a claim made under the old self-send check. Only the satoshi test, taken again
//               on this row (it keeps its claim and stays Claimed meanwhile); then 'anchor'.
type ProveMode = 'prove' | 'anchor' | 'reprove';
function ProvePanel({ d, t, onProven, mode = 'prove', requested = null }: {
  d: Destination; t: VerifyDashboardLocale; onProven: () => void; mode?: ProveMode;
  /** The method the proving guide asked for (Verify first run, Part C); null otherwise. */
  requested?: ProveRequest | null;
}) {
  const domainOnly = mode === 'anchor';
  const [method, setMethod] = useState<ProveMethod>(domainOnly ? 'domain' : (requested?.method ?? 'selfsend'));
  // A later press in the guide switches the open panel to that method.
  useEffect(() => {
    if (requested && !domainOnly) setMethod(requested.method);
  }, [requested?.n]);
  const [domain, setDomain] = useState('');
  const [file, setFile] = useState<{ path: string; file: string } | null>(null);
  const [challenge, setChallenge] = useState('');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<{ text: string; ok: boolean } | null>(null);

  // Map a prove-endpoint outcome code → localized copy.
  const proofString = (code: string): string => ({
    proven: domainOnly ? t.proofAnchored : t.proofProven,
    name_attached: t.proofNameAttached,
    anchored_other_domain: t.proofOtherDomain,
    claimed_elsewhere: t.ssClaimedElsewhere,
    reprove_required: t.proofReproveRequired,
    challenge_mismatch: t.proofChallengeMismatch,
    address_not_listed: t.proofAddressNotListed,
    unreachable: t.proofUnreachable,
    malformed: t.proofMalformed,
    invalid_domain: t.proofInvalidDomain,
  } as Record<string, string>)[code] ?? t.proveError;

  async function getFile() {
    const dom = domain.trim();
    if (!dom) return;
    setBusy(true); setOutcome(null);
    try {
      const res = await fetch(`/api/verify/destinations/${encodeURIComponent(d.id)}/challenge`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ domain: dom }),
      });
      const data = await res.json();
      if (data.outcome === 'invalid_domain') { setFile(null); setOutcome({ text: t.proofInvalidDomain, ok: false }); return; }
      if (!data.ok) { setOutcome({ text: t.proveError, ok: false }); return; }
      setFile({ path: data.path, file: data.file });
      setChallenge(data.challenge ?? '');
    } catch {
      setOutcome({ text: t.proveError, ok: false });
    } finally { setBusy(false); }
  }

  async function prove() {
    setBusy(true); setOutcome(null);
    try {
      const res = await fetch(`/api/verify/destinations/${encodeURIComponent(d.id)}/prove`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(domainOnly ? { domain: domain.trim(), method: 'file' } : { domain: domain.trim() }),
      });
      const data = await res.json();
      const ok = data.outcome === 'proven' || (!domainOnly && data.outcome === 'name_attached');
      setOutcome({ text: data.ok ? proofString(data.outcome) : t.proveError, ok });
      if (ok) setTimeout(onProven, 1400); // let the success show, then refresh the list
    } catch {
      setOutcome({ text: t.proveError, ok: false });
    } finally { setBusy(false); }
  }

  const url = `https://${domain.trim() || 'yourdomain.com'}${file?.path ?? ''}`;

  if (mode === 'reprove') {
    return (
      <div className="vd-prove">
        <p className="vd-prove__hint">{t.reproveHint}</p>
        <SelfSendProof d={d} t={t} onProven={onProven} />
      </div>
    );
  }

  return (
    <div className="vd-prove">
      {!domainOnly && (
        <div className="vd-prove__methods">
          <button type="button" className={`vd-prove__method${method === 'selfsend' ? ' vd-prove__method--on' : ''}`}
            onClick={() => setMethod('selfsend')}>{t.proveMethodSelfSend}</button>
          <button type="button" className={`vd-prove__method${method === 'domain' ? ' vd-prove__method--on' : ''}`}
            onClick={() => setMethod('domain')}>{t.proveMethodDomain}</button>
        </div>
      )}
      {method === 'selfsend' ? (
        <SelfSendProof d={d} t={t} onProven={onProven} />
      ) : (
        <>
          <p className="vd-prove__hint">{domainOnly ? t.anchorHint : t.proveHint}</p>
          <div className="vd-prove__row">
            <input className="vd-prove__input" value={domain} onChange={(e) => setDomain(e.target.value)}
              placeholder={t.proveDomainPlaceholder} spellCheck={false} autoComplete="off" />
            <button className="vd-prove__get" onClick={getFile} disabled={busy || !domain.trim()}>{t.proveGetFileBtn}</button>
          </div>
          <a className="vd-prove__roster-link" href={`/dashboard/verify/roster${domain.trim() ? `?domain=${encodeURIComponent(domain.trim())}` : ''}`}>
            {t.proveRosterLink}
          </a>
          {file && (
            <div className="vd-prove__file">
              <p className="vd-prove__steps">{t.proveStep1.replace('{url}', url)}</p>
              <pre className="vd-prove__pre">{file.file}</pre>
              <div className="vd-prove__row">
                <CopyButton value={file.file} kind="value" className="vd-prove__copy" lang={t.lang} words={{ idle: t.proveCopyBtn, copied: t.copied }} />
              </div>
              {challenge && !domainOnly && (
                <>
                  <p className="vd-prove__steps">{t.proveDnsOr}</p>
                  <p className="vd-prove__hint">{t.proveDnsStep}</p>
                  <pre className="vd-prove__pre">{challenge}</pre>
                  <CopyButton value={challenge} kind="value" className="vd-prove__copy" lang={t.lang} words={{ idle: t.proveCopyBtn, copied: t.copied }} />
                </>
              )}
              <div className="vd-prove__row" style={{ marginTop: '0.5rem' }}>
                <button className="vd-prove__verify" onClick={prove} disabled={busy}>{busy ? t.proveVerifyingBtn : t.proveVerifyBtn}</button>
              </div>
            </div>
          )}
          {outcome && (
            <div className={`vd-prove__outcome ${outcome.ok ? 'vd-prove__outcome--ok' : 'vd-prove__outcome--warn'}`}>{outcome.text}</div>
          )}
        </>
      )}
    </div>
  );
}

function AddForm({ kind, limitText, onChange, t }: { kind: 'address' | 'qr'; limitText: string; onChange: () => void; t: VerifyDashboardLocale }) {
  const [rail, setRail] = useState(kind === 'qr' ? 'url' : 'ethereum');
  const [value, setValue] = useState('');
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // The one registration call and its refusals (src/lib/verifyRegister.ts), shared with the first-run card.
  async function submit() {
    if (!value.trim()) return;
    setBusy(true); setErr(null);
    const res = await registerDestination({ kind, rail, value: value.trim(), label: label.trim() || null }, t, limitText);
    if (res.ok) { setValue(''); setLabel(''); onChange(); }
    else setErr(res.text);
    setBusy(false);
  }

  return (
    <form className="vd-add" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      {kind === 'address' && (
        <select className="vd-add__rail" value={rail} onChange={e => setRail(e.target.value)} aria-label={t.chainAria}>
          {ADDRESS_RAILS.map(r => <option key={r} value={r}>{railLabel(r, t)}</option>)}
        </select>
      )}
      <input className="vd-add__value" value={value} onChange={e => setValue(e.target.value)}
        placeholder={kind === 'qr' ? t.qrPlaceholder : t.addrPlaceholder}
        spellCheck={false} autoComplete="off" />
      <input className="vd-add__label" value={label} onChange={e => setLabel(e.target.value)}
        placeholder={t.labelPlaceholder} maxLength={DESTINATION_LABEL_MAX} />
      <button className="vd-add__btn" type="submit" disabled={busy || !value.trim()}>
        {busy ? t.addingBtn : t.registerBtn}
      </button>
      {err && <span className="vd-add__err">{err}</span>}
      {/* A bc1…/ltc1… typo or broken address, said while pasting; the server refuses it too. */}
      {kind === 'address' && <AddressFormatWarning address={value} lang={t.lang} compact />}
    </form>
  );
}

type CheckState =
  | { status: 'idle' }
  | { status: 'checking' }
  | { status: 'match'; label: string | null; rail: string }
  | { status: 'nomatch'; value: string }
  | { status: 'error'; message: string };

// Independent scam screen on the scanned value, run in parallel with the match
// check. 'unclear' = a yellow/partial-coverage result that can't be cleared.
type SafetyState =
  | { s: 'idle' } | { s: 'checking' } | { s: 'clean' } | { s: 'caution' }
  | { s: 'unclear' } | { s: 'danger' } | { s: 'error' };

// Scan or paste a payment QR/address and check it against the tenant's OWN
// registered destinations — "✓ still yours" vs "⚠ swapped". The QR is decoded
// on-device (qrScan.ts); only the decoded string is sent.
function VerifySign({ t }: { t: VerifyDashboardLocale }) {
  const [value, setValue] = useState('');
  const [state, setState] = useState<CheckState>({ status: 'idle' });
  const [safety, setSafety] = useState<SafetyState>({ s: 'idle' });
  // True when GoPlus answered for the safety check (credited under it; see lib/goplusCredit.ts).
  const [goplus, setGoplus] = useState(false);
  // The address that was screened, so its own format (a bc1 typo, say) is shown as on the scanner.
  const [signAddress, setSignAddress] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  // Live camera QR scan — opens the webcam on desktop (and the camera on mobile), unlike
  // a file <input capture> which falls back to the file picker on desktop.
  useEffect(() => {
    if (!cameraOn) return;
    let cancelled = false;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const tick = () => {
      if (cancelled) return;
      const video = videoRef.current;
      if (video && ctx && video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        try {
          const payload = decodeQrFromImageData(ctx.getImageData(0, 0, canvas.width, canvas.height));
          if (payload) {
            cancelled = true;
            setValue(payload);
            setCameraOn(false);
            void check(payload);
            return;
          }
        } catch { /* getImageData can throw mid-teardown; ignore */ }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCameraOn(false); };
    window.addEventListener('keydown', onKey);
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setState({ status: 'error', message: t.cameraError }); setCameraOn(false); return; }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) { video.srcObject = stream; await video.play().catch(() => {}); rafRef.current = requestAnimationFrame(tick); }
      } catch { setState({ status: 'error', message: t.cameraError }); setCameraOn(false); }
    })();
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKey);
      if (rafRef.current) { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      const video = videoRef.current;
      if (video) video.srcObject = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraOn]);

  async function check(override?: string) {
    const q = (override ?? value).trim();
    if (!q) return;
    setState({ status: 'checking' });
    setSafety({ s: 'checking' });
    setGoplus(false);
    setSignAddress(null);
    void runSafety(q); // independent scam screen, in parallel with the match check
    try {
      const res = await fetch('/api/verify/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value: q }),
      });
      const data = await res.json();
      if (!data.ok) { setState({ status: 'error', message: data.message ?? t.checkFailed }); return; }
      if (data.matched) setState({ status: 'match', label: data.destination?.label ?? null, rail: data.destination?.rail ?? '' });
      else setState({ status: 'nomatch', value: q });
    } catch {
      setState({ status: 'error', message: t.verifyNetworkError });
    }
  }

  // Screen the scanned value for scam signals with the public checkers (lib/verifySignScreen.ts).
  // Independent of the match: a "still yours" address is reassuringly clean; a swapped one is
  // most useful to screen because it's brand-new and a registry match alone can't flag it.
  async function runSafety(q: string) {
    const screen = await screenSignValue(q);
    setSafety({ s: screen.safety });
    setGoplus(screen.goplus);
    setSignAddress(screen.address);
  }

  // Upload a photo/screenshot of the QR (explicit file path; the camera path is separate).
  function uploadFile() {
    setCameraOn(false);
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return; // cancelled — stay silent
      setScanning(true);
      setState({ status: 'idle' });
      try {
        const payload = await decodeQrFromImageFile(file);
        if (!payload) { setState({ status: 'error', message: t.noQrFound }); return; }
        setValue(payload);
        await check(payload);
      } catch {
        setState({ status: 'error', message: t.scanReadError });
      } finally {
        setScanning(false);
      }
    };
    input.click();
  }

  const matchDetail =
    state.status === 'match'
      ? (state.label ? `“${state.label}”` : state.rail ? railLabel(state.rail, t) : '')
      : '';

  return (
    <section className="vd-verify">
      <h2 className="vd-verify__title">{t.verifyTitle}</h2>
      <p className="vd-verify__hint">{t.verifyHint}</p>
      <form className="vd-verify__row" onSubmit={(e) => { e.preventDefault(); void check(); }}>
        <input
          className="vd-verify__input"
          value={value}
          onChange={(e) => { setValue(e.target.value); if (state.status !== 'idle' && state.status !== 'checking') { setState({ status: 'idle' }); setSafety({ s: 'idle' }); setSignAddress(null); } }}
          placeholder={t.verifyPlaceholder}
          spellCheck={false}
          autoComplete="off"
        />
        <button type="button" className="vd-verify__scan" onClick={() => setCameraOn((o) => !o)}>
          {cameraOn ? t.cameraStopBtn : t.cameraBtn}
        </button>
        <button type="button" className="vd-verify__scan" onClick={uploadFile} disabled={scanning}>
          {scanning ? t.scanningBtn : t.uploadBtn}
        </button>
        <button type="submit" className="vd-verify__btn" disabled={state.status === 'checking' || !value.trim()}>
          {state.status === 'checking' ? t.checkingBtn : t.checkBtn}
        </button>
      </form>

      {cameraOn && (
        <div style={{ marginTop: '0.75rem', textAlign: 'center' }}>
          <video ref={videoRef} playsInline muted
            style={{ width: '100%', maxWidth: '360px', borderRadius: '12px', background: '#000' }} />
          <p className="vd-verify__hint" style={{ marginTop: '0.4rem' }}>{t.cameraHint}</p>
        </div>
      )}

      {/* What the address's own format says leads, as on the scanner: no match makes a typo payable. */}
      {signAddress && <AddressFormatWarning address={signAddress} lang={t.lang} />}
      {state.status === 'match' && (
        <div className="vd-verify__result vd-verify__result--ok">
          {matchDetail ? t.matchWith.replace('{what}', matchDetail) : t.match}
        </div>
      )}
      {state.status === 'nomatch' && (
        <div className="vd-verify__result vd-verify__result--warn">{t.noMatch}</div>
      )}
      {state.status === 'error' && (
        <div className="vd-verify__result vd-verify__result--err">{state.message}</div>
      )}

      {safety.s !== 'idle' && (
        <div className={
          'vd-verify__result'
          + (safety.s === 'clean' ? ' vd-verify__result--ok'
            : safety.s === 'danger' ? ' vd-verify__result--err'
            : (safety.s === 'caution' || safety.s === 'unclear' || safety.s === 'error') ? ' vd-verify__result--warn'
            : '')
        }>
          {t.safetyLabel} {
            safety.s === 'checking' ? t.safetyChecking
            : safety.s === 'clean' ? t.safetyClean
            : safety.s === 'caution' ? t.safetyCaution
            : safety.s === 'unclear' ? t.safetyUnclear
            : safety.s === 'danger' ? t.safetyDanger
            : t.safetyError
          }
        </div>
      )}
      {goplus && safety.s !== 'idle' && safety.s !== 'checking' && <PoweredByGoPlus label={t.poweredByGoPlus} />}
    </section>
  );
}
