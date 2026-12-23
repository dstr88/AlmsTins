/**
 * What an account may see about its websites (GET /api/verify/website-guard, and the answer to every
 * action). Its own wallets and addresses come back shortened, and nothing here says who another
 * account is: a website somebody else has is only ever 'taken'.
 */
import { ensureVerifyTables } from '@/lib/verifyRegistry';
import { runWithoutDbContext } from '@/lib/dbContext';
import { shortenAddress } from '@/lib/addressDisplay';
import { leavesOwner, mainEmailOk, stampIso, websiteNames, type ChangeKind, type ChangeStep } from '../rules';
import { factsOf } from './changes';
import { shownPrints, testsOf, type ControlTest, type TestPurpose } from './controlTest';
import {
  codesOf, lockFor, locksOf, mainEmail, rows, setupReady, setupsOf, toChange, waitingOn, type ControlWallet, type WebsiteChange, type WebsiteLock,
} from './store';

export interface WalletView { slot: 1 | 2; rail: string | null; address: string | null }
export interface TestView { id: string; purpose: TestPurpose; slot: 1 | 2; rail: string; value: string; passed: boolean; /** Null until it is passed, then whether it is the website's wallet. */ matches: boolean | null }
export interface EmailView { email: string; state: 'asked' | 'accepted' | 'declined' }
export interface ChangeView {
  id: string; kind: ChangeKind; state: 'open' | 'waiting'; slot: 1 | 2;
  /** What is missing, in order. Empty while it waits. */
  missing: ChangeStep[];
  /** How many of the website's control wallets were shown, and how many there are once one was. */
  shown: number; needed: number | null;
  tests: TestView[];
  newEmail: EmailView | null;
  newWallet: WalletView | null;
  /** The website has addresses that can confirm (not once its account was deleted). */
  canEmail: boolean;
  emailedAt: string | null;
  confirmedBy: 'email' | 'website' | null;
  startedAt: string | null; endsAt: string | null;
}
/** A website this account has. `incoming`: another account asks for it. */
export interface OwnWebsiteView {
  website: string; since: string; wallets: WalletView[]; secondEmail: string | null; codeSeen: boolean;
  change: ChangeView | null;
  incoming: { id: string; endsAt: string | null; tests: TestView[]; shown: number; needed: number } | null;
}
/** A website this account is setting up, or asking for. */
export interface SetupView {
  website: string; taken: boolean; wallets: WalletView[]; tests: TestView[]; secondEmail: EmailView | null;
  mainEmailOk: boolean; ready: boolean; change: ChangeView | null;
  /** The account's own code for the website, once it has one. */
  code: string | null;
  /** Proven before a control wallet was needed, so it shows next to the wallets already. */
  shown: boolean;
}
export interface WebsiteGuardView { mainEmail: string | null; websites: OwnWebsiteView[]; setups: SetupView[] }

const iso = (s: string | null): string | null => (s ? stampIso(s) : null);
const walletView = (w: ControlWallet): WalletView => ({ slot: w.slot, rail: w.rail, address: w.address && shortenAddress(w.address) });
/** you@example.com as y…u@example.com: enough to recognize, not to copy. */
export const maskEmail = (email: string): string => {
  const at = email.lastIndexOf('@');
  const name = email.slice(0, at);
  return `${name.length < 3 ? `${name[0]}…` : `${name[0]}…${name[name.length - 1]}`}${email.slice(at)}`;
};

const testView = (t: ControlTest, prints: readonly string[]): TestView => ({
  id: t.id, purpose: t.purpose, slot: t.slot, rail: t.rail, value: t.address, passed: t.status === 'passed',
  matches: t.status !== 'passed' || t.purpose === 'setup' || t.purpose === 'new' ? null : prints.includes(t.print),
});

async function changeView(c: WebsiteChange, tests: ControlTest[]): Promise<ChangeView | null> {
  if (c.state !== 'open' && c.state !== 'waiting') return null;
  const facts = await factsOf(c);
  if (!facts) return null;
  const prints = facts.lock.wallets.map((w) => w.print);
  return {
    id: c.id, kind: c.kind, state: c.state, slot: c.slot, missing: c.state === 'waiting' ? [] : facts.missing,
    shown: facts.shown.length, needed: facts.shown.length ? prints.length : null,
    tests: tests.filter((t) => t.changeId === c.id && t.purpose !== 'cancel').map((t) => testView(t, prints)),
    newEmail: c.newEmail && { email: c.newEmail.email, state: c.newEmail.state },
    newWallet: c.newWallet && { slot: c.slot, rail: c.newWallet.rail, address: shortenAddress(c.newWallet.address) },
    canEmail: leavesOwner(c.kind) && facts.lock.tenantId !== null,
    emailedAt: iso(c.confirmSentAt), confirmedBy: c.confirmedBy, startedAt: iso(c.startedAt), endsAt: iso(c.endsAt),
  };
}

async function ownView(tenantId: string, lock: WebsiteLock, mine: WebsiteChange | undefined, tests: ControlTest[], seen: boolean): Promise<OwnWebsiteView> {
  const waiting = await waitingOn(lock.website);
  const incoming = waiting && waiting.askedBy !== tenantId ? waiting : null;
  const stopping = waiting?.id ?? '';
  const prints = lock.wallets.map((w) => w.print);
  const cancelTests = tests.filter((t) => t.changeId === stopping && t.purpose === 'cancel').map((t) => testView(t, prints));
  const own = mine ? await changeView(mine, tests) : null;
  return {
    website: lock.website, since: stampIso(lock.provenAt), wallets: lock.wallets.map(walletView), secondEmail: lock.second && maskEmail(lock.second.email), codeSeen: seen,
    // The owner's own waiting request is stopped the same way, so its tests for that come along.
    change: own && { ...own, tests: [...own.tests, ...(own.state === 'waiting' ? cancelTests : [])] },
    incoming: incoming && {
      id: incoming.id, endsAt: iso(incoming.endsAt), tests: cancelTests, needed: prints.length,
      shown: (await shownPrints(tenantId, incoming.id, 'cancel')).filter((p) => prints.includes(p)).length,
    },
  };
}

export async function websiteGuardView(tenantId: string): Promise<WebsiteGuardView> {
  await ensureVerifyTables();
  return runWithoutDbContext(async () => {
    const [main, locks, setups, tests, changeRows, seenRows] = await Promise.all([
      mainEmail(tenantId), locksOf(tenantId), setupsOf(tenantId), testsOf(tenantId),
      rows(`SELECT * FROM verify_website_changes WHERE asked_by = ? AND state IN ('open', 'waiting') ORDER BY (state = 'waiting') DESC`, [tenantId]),
      rows(`SELECT domain FROM verify_domain_proofs WHERE tenant_id = ? AND status = 'proven' AND proven_at IS NOT NULL AND missing_told_at IS NULL`, [tenantId]),
    ]);
    const changes = changeRows.map(toChange);
    const seen = (website: string) => seenRows.some((r) => websiteNames(website).includes(String(r.domain)));
    const websites: OwnWebsiteView[] = [];
    for (const lock of locks) {
      websites.push(await ownView(tenantId, lock, changes.find((c) => c.website === lock.website && c.kind !== 'move'), tests, seen(lock.website)));
    }
    const setupViews: SetupView[] = [];
    for (const s of setups) {
      const lock = await lockFor(s.website);
      const change = changes.find((c) => c.website === s.website && c.kind === 'move');
      setupViews.push({
        website: s.website, taken: !!lock && lock.tenantId !== tenantId, wallets: s.wallets.map(walletView),
        tests: tests.filter((t) => t.website === s.website && t.purpose === 'setup').map((t) => testView(t, [])),
        secondEmail: s.second && { email: s.second.email, state: s.second.state },
        mainEmailOk: mainEmailOk(main?.email ?? null, s.website), ready: setupReady(s, main?.email ?? null),
        change: change ? await changeView(change, tests) : null, code: (await codesOf(tenantId, s.website))[0]?.code ?? null,
        shown: !lock && seen(s.website),
      });
    }
    return { mainEmail: main?.email ?? null, websites, setups: setupViews };
  });
}

/** The websites an account still has, for the delete-account screen. */
export async function websitesToRelease(tenantId: string): Promise<string[]> {
  await ensureVerifyTables();
  return runWithoutDbContext(async () => (await locksOf(tenantId)).map((l) => l.website));
}
