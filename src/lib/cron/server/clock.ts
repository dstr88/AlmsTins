/**
 * One tick of the Render clock (/api/cron/tick, called every minute).
 *
 * For each job in CLOCK_JOBS (../clockSchedule.ts):
 *   - Never started by the clock: note the time and start nothing (the first tick after the switch
 *     never repeats what GitHub already ran today).
 *   - Due: take the job's lock in the `cache` table, record the start, and run the job in the
 *     background, so the tick answers in a second or two and Render bills for that, not for the job.
 *   - Not due, or its lock is held (the last run is still going): leave it.
 *
 * A run calls the job's own endpoint handler in this process, with the cron secret in the header,
 * exactly as the GitHub workflow's curl did, and is never retried: the next slot picks up, so an
 * email is never sent twice by a retry. Its log line carries only the HTTP status and the
 * response's numbers and true/false fields, as the workflows printed (some responses name wallets).
 *
 * The lock lasts the job's timeout plus a minute and is released when the run ends, so a run that
 * hangs holds the job for at most that long.
 */
import { CLOCK_JOBS, isDue, type ClockJob } from '../clockSchedule';

export interface ClockDeps {
  now: () => number;
  /** When the clock last started this job, or null when it never has. */
  readLastStart: (jobId: string) => Promise<number | null>;
  writeLastStart: (jobId: string, atMs: number) => Promise<void>;
  /** A release function when the lock was taken, null when another run holds it. */
  acquire: (jobId: string, ttlSeconds: number) => Promise<(() => Promise<void>) | null>;
  /** Runs the job's endpoint and answers its HTTP status and parsed JSON (null when not JSON). */
  call: (job: ClockJob) => Promise<{ status: number; body: unknown }>;
  log: (line: string) => void;
}

export interface TickResult {
  started: string[];
  noted: string[];
  busy: string[];
  /** The background runs, for tests to await. The endpoint does not wait for them. */
  runs: Promise<void>[];
}

/** Only the numbers and true/false fields of a job's answer. */
export function countsOnly(body: unknown): Record<string, number | boolean> {
  const out: Record<string, number | boolean> = {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) return out;
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    if (typeof v === 'number' || typeof v === 'boolean') out[k] = v;
  }
  return out;
}

async function runJob(job: ClockJob, release: () => Promise<void>, deps: ClockDeps): Promise<void> {
  try {
    const { status, body } = await deps.call(job);
    const json = body === null ? '(response was not JSON)' : JSON.stringify(countsOnly(body));
    deps.log(`[clock] ${job.id} HTTP ${status} ${json}`);
  } catch (err) {
    deps.log(`[clock] ${job.id} failed: ${err instanceof Error ? err.name : 'error'}`);
  } finally {
    await release().catch(() => undefined);
  }
}

export async function runClockTick(deps: ClockDeps, jobs: readonly ClockJob[] = CLOCK_JOBS): Promise<TickResult> {
  const result: TickResult = { started: [], noted: [], busy: [], runs: [] };
  const now = deps.now();
  for (const job of jobs) {
    try {
      const last = await deps.readLastStart(job.id);
      if (last === null) {
        await deps.writeLastStart(job.id, now);
        result.noted.push(job.id);
        continue;
      }
      if (!isDue(job.schedule, last, now)) continue;
      const release = await deps.acquire(job.id, job.timeoutSeconds + 60);
      if (!release) {
        result.busy.push(job.id);
        continue;
      }
      await deps.writeLastStart(job.id, now);
      result.started.push(job.id);
      result.runs.push(runJob(job, release, deps));
    } catch (err) {
      deps.log(`[clock] ${job.id} could not be started: ${err instanceof Error ? err.name : 'error'}`);
    }
  }
  return result;
}
