/**
 * Telling someone about a problem once, and surely: it counts as told only when a mail server took
 * the email. Until then it is tried again, soon at first and hourly once the problem is two hours
 * old, so a long mail outage doesn't write hundreds of failed messages.
 *
 * Used by the alerts whose sender remembers what it has told (watched pages, look-alike addresses).
 * Pure, but for the two callbacks of tell().
 */
const MINUTE = 60_000;
export const RETRY_SOON_MINUTES = 5;
export const RETRY_LATER_MINUTES = 60;

/** How long to wait before trying an email again, from how long ago it first came due. */
export const retryDelayMs = (ageMs: number): number => (ageMs > 2 * RETRY_LATER_MINUTES * MINUTE ? RETRY_LATER_MINUTES : RETRY_SOON_MINUTES) * MINUTE;

/** Send, then record what happened: `told` only if the mail server took it. Answers whether it did. */
export async function tell(send: () => Promise<boolean>, record: { told: () => Promise<unknown>; tryAgain: () => Promise<unknown> }): Promise<boolean> {
	const taken = await send().catch(() => false);
	await (taken ? record.told() : record.tryAgain());
	return taken;
}
