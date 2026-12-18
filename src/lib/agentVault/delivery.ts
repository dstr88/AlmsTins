/**
 * An account's report delivery settings, as the owner reads and sets them: how often to be sent a
 * digest (off, daily, weekly, or only when something needs a look) and whether to be emailed at once
 * when a check comes back established. Validation and rules here; SQL in ./deliveryStore.ts.
 *
 * Per ACCOUNT, not per agent: one operator has one inbox, so there is one digest for all of an
 * account's agents, and one place to turn it on or off. The digest and the Established email are off
 * until the owner turns them on. The email about look-alike addresses that turn up in an agent's wallet
 * is on until it is turned off; it and its record are the shared ones (src/lib/lookalikeAlerts/). The alert for a check that is neither proven nor established has no
 * setting here: it is always sent (./alerts.ts). Every operation takes the tenant first and never
 * reads one from a request.
 */
import { resolveAlertRecipient } from '@/lib/verifyAlertRecipient';
import { areaOf, readSwitch, saveSwitch } from '@/lib/lookalikeAlerts/server/store';
import { emailChange } from '@/lib/settingChanges/server/mail';
import { readChanges, type Actor, type LogLine } from '@/lib/settingChanges/server/store';
import { CADENCES, readSettings, writeSettings, type Cadence } from './deliveryStore';
import { fail, type Failure } from './errors';
import { nowUtc } from './store';

export interface ReportSettings {
  cadence: Cadence;
  /** Email at once when a check comes back established. */
  establishedAlerts: boolean;
  /** Email when a look-alike address turns up in an agent's wallet. On unless turned off; null when it could not be read. */
  lookalikeAlerts: boolean | null;
}

export interface SettingsView {
  settings: ReportSettings;
  /** Whether the account has an email address to send to. The address itself is never returned. */
  recipientAvailable: boolean;
  /** Who turned the look-alike email on or off, and when, newest first. */
  lookalikeChanges: LogLine[];
}

const CHANGES_SHOWN = 20;

/** The look-alike switch and its record. They live in newer tables, so a failure there must not take the reports with it. */
async function readLookalike(tenantId: string): Promise<{ on: boolean | null; changes: LogLine[] }> {
  try {
    const [on, changes] = await Promise.all([readSwitch(tenantId, 'agents'), readChanges(tenantId, areaOf('agents'), CHANGES_SHOWN)]);
    return { on, changes };
  } catch (err) {
    console.error('[agent-vault] the look-alike switch could not be read', err instanceof Error ? err.name : 'error');
    return { on: null, changes: [] };
  }
}

/** The account's settings (everything off when it has set none), and whether anything could be sent to it. */
export async function getReportSettings(tenantId: string): Promise<SettingsView> {
  const [stored, lookalike, recipient] = await Promise.all([readSettings(tenantId), readLookalike(tenantId), resolveAlertRecipient(tenantId)]);
  return { settings: { cadence: stored.cadence, establishedAlerts: stored.establishedAlerts, lookalikeAlerts: lookalike.on }, recipientAvailable: recipient.email !== null, lookalikeChanges: lookalike.changes };
}

/**
 * Sets the account's cadence, Established switch and/or look-alike switch. A change of the last one is
 * recorded and emailed (src/lib/settingChanges/), since it can quiet an alert. A field left out is left as it is; one that
 * is not a known cadence or not a real true/false is refused, and so is a request that sets nothing.
 */
export async function saveReportSettings(
  tenantId: string,
  input: { cadence?: unknown; establishedAlerts?: unknown; lookalikeAlerts?: unknown },
  actor: Actor,
): Promise<({ ok: true } & SettingsView) | Failure> {
  const hasCadence = input.cadence !== undefined;
  const hasEstablished = input.establishedAlerts !== undefined;
  const hasLookalike = input.lookalikeAlerts !== undefined;
  if (!hasCadence && !hasEstablished && !hasLookalike) return fail('invalid_settings');
  if (hasCadence && !(typeof input.cadence === 'string' && (CADENCES as readonly string[]).includes(input.cadence))) return fail('invalid_settings');
  if (hasEstablished && typeof input.establishedAlerts !== 'boolean') return fail('invalid_settings');
  if (hasLookalike && typeof input.lookalikeAlerts !== 'boolean') return fail('invalid_settings');

  if (hasCadence || hasEstablished) {
    const current = await readSettings(tenantId);
    await writeSettings(tenantId, {
      cadence: hasCadence ? (input.cadence as Cadence) : current.cadence,
      establishedAlerts: hasEstablished ? (input.establishedAlerts as boolean) : current.establishedAlerts,
    }, nowUtc());
  }
  if (hasLookalike) {
    const now = Date.now();
    await emailChange(tenantId, await saveSwitch(tenantId, 'agents', input.lookalikeAlerts as boolean, actor, now), now);
  }
  return { ok: true, ...(await getReportSettings(tenantId)) };
}
