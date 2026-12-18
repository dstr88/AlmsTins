/**
 * When a scheduled job counts as overdue, and the email that says so.
 *
 * A job's last success is in `cron_heartbeat` (../cronHeartbeat.ts). It is overdue once that is
 * older than its allowance: one missed or failed run of an hourly job is not worth an email, a
 * missed day of a daily job is. The Render clock itself is watched too. While it is stopped, the
 * GitHub backup (.github/workflows/job-clock-backup.yml) still starts the jobs, so without this
 * nobody would learn that the jobs meant to run every minute run hourly at best.
 *
 * Pure: no imports that read anything, no clock of its own. Times are UTC.
 */
import type { ClockJob } from './clockSchedule';

/** The heartbeat name of the Render clock's own calls. Not a job id. */
export const RENDER_CLOCK = 'render-clock';
const RENDER_CLOCK_MINUTES = 30;

/** At most one email about the same job in this long, also when it recovered in between. */
export const ALERT_AGAIN_HOURS = 24;

export interface Watched {
  name: string;
  /** How often it should run, and how old its last success may get. */
  everyMinutes: number;
  allowedMinutes: number;
}

export interface Heartbeat {
  /** The last success, or null when none was ever recorded. */
  lastSuccessMs: number | null;
  /** The last success, or when the job was first watched. Overdue is counted from here. */
  sinceMs: number;
  lastAlertedMs: number | null;
}

export interface Overdue {
  name: string;
  everyMinutes: number;
  lastSuccessMs: number | null;
  ageMinutes: number;
}

const DAY = 1440;

export function allowedMinutes(job: ClockJob): number {
  const { everyMinutes } = job.schedule;
  const run = Math.ceil(job.timeoutSeconds / 60);
  return everyMinutes >= DAY ? everyMinutes + run + 120 : 2 * everyMinutes + run + 60;
}

export function watchedJobs(jobs: readonly ClockJob[]): Watched[] {
  return [
    { name: RENDER_CLOCK, everyMinutes: 1, allowedMinutes: RENDER_CLOCK_MINUTES },
    ...jobs.map((j) => ({ name: j.id, everyMinutes: j.schedule.everyMinutes, allowedMinutes: allowedMinutes(j) })),
  ];
}

/** The overdue jobs to write about now. A job with no heartbeat at all is left out: it has only just begun to be watched. */
export function overdueToReport(watched: readonly Watched[], beats: ReadonlyMap<string, Heartbeat>, nowMs: number): Overdue[] {
  const out: Overdue[] = [];
  for (const w of watched) {
    const b = beats.get(w.name);
    if (!b) continue;
    const ageMinutes = Math.floor((nowMs - b.sinceMs) / 60_000);
    if (ageMinutes <= w.allowedMinutes) continue;
    if (b.lastAlertedMs !== null && nowMs - b.lastAlertedMs < ALERT_AGAIN_HOURS * 3_600_000) continue;
    out.push({ name: w.name, everyMinutes: w.everyMinutes, lastSuccessMs: b.lastSuccessMs, ageMinutes });
  }
  return out;
}

const every = (minutes: number): string =>
  minutes === 1 ? 'every minute'
  : minutes < 60 ? `every ${minutes} minutes`
  : minutes === 60 ? 'every hour'
  : minutes < DAY ? `every ${minutes / 60} hours`
  : 'every day';

const ago = (minutes: number): string => {
  if (minutes < 120) return `${minutes} minutes`;
  if (minutes < 2 * DAY) return `${Math.floor(minutes / 60)} hours`;
  return `${Math.floor(minutes / DAY)} days`;
};

const utc = (ms: number): string => `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

function line(o: Overdue): string {
  const clock = o.name === RENDER_CLOCK;
  const last = o.lastSuccessMs === null
    ? `no success recorded in the ${ago(o.ageMinutes)} it has been watched`
    : `last ${clock ? 'call' : 'success'} ${utc(o.lastSuccessMs)}, ${ago(o.ageMinutes)} ago`;
  return `- ${clock ? 'The Render clock' : o.name} (${every(o.everyMinutes)}): ${last}`;
}

export function overdueEmail(list: readonly Overdue[]): { subject: string; text: string } {
  const clock = list.some((o) => o.name === RENDER_CLOCK);
  const jobs = list.filter((o) => o.name !== RENDER_CLOCK).length;
  const count = jobs === 1 ? '1 scheduled job is overdue' : `${jobs} scheduled jobs are overdue`;
  const parts = [
    `Overdue on Almstins:\n\n${list.map(line).join('\n')}`,
  ];
  if (clock) {
    parts.push(
      'The Render clock (the cron job almstins-clock) starts the jobs every minute, and it has stopped calling. ' +
      'The hourly GitHub workflow "Job Clock Backup" starts them for now, so they run late. Open almstins-clock in Render and read its last runs.',
    );
  }
  if (jobs > 0) {
    parts.push(
      'In the web service log on Render, search for "[clock]" and the job\'s name: each run leaves one line with its result. ' +
      'No line means the job was not started. If every job is listed, the clock or the site was down, and the jobs start again as soon as it is back.',
    );
  }
  if (list.some((o) => o.name === 'verify-monitor')) {
    parts.push('While verify-monitor is down, Verified badges lapse by themselves, so none stays up unchecked.');
  }
  parts.push(`You get at most one email a day about the same job.`);
  return {
    subject: `Almstins: ${clock ? (jobs > 0 ? `the Render clock has stopped, ${count}` : 'the Render clock has stopped') : count}`,
    text: parts.join('\n\n'),
  };
}
