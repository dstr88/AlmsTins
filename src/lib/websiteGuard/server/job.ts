/** The website guard's part of the hourly Verify job. Returns counts only; nothing names a website. */
import { ensureVerifyTables } from '@/lib/verifyRegistry';
import { toStamp, plusDays } from '../rules';
import { advanceChanges, type ChangeCounts } from './changes';
import { purgeNotices, sendNotices } from './notices';
import { startEarlierSetups, write } from './store';

export interface GuardCounts extends ChangeCounts { emails_sent: number; emails_failed: number; setups_started: number }

/** A finished or unused test says which wallet an account showed: not kept longer than it is needed. */
const TEST_DAYS = 60;

export async function runWebsiteGuard(at: number = Date.now()): Promise<GuardCounts> {
  await ensureVerifyTables();
  const before = await sendNotices();
  const changes = await advanceChanges(at);
  const after = await sendNotices();
  await purgeNotices(at);
  await write(`DELETE FROM verify_control_tests WHERE created_at < ?`, [plusDays(toStamp(at), -TEST_DAYS)]);
  const setups_started = await startEarlierSetups();
  return { ...changes, setups_started, emails_sent: before.sent + after.sent, emails_failed: after.failed };
}
