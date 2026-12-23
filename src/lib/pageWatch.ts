/**
 * Watching a page where an address or payment link is published (the swap monitor).
 *
 * Not open yet: the dashboard shows it as coming soon, and until this switch is on the API lets
 * only the deployment owner's account set a page. Clearing one is always allowed. The rules, the
 * check and the records are in src/lib/pageWatching/.
 */
import { isOwner } from './owner';

export const PAGE_WATCH_OPEN: boolean = false;

export const PAGE_WATCH_CLOSED_MESSAGE = 'Watching a published page is not open yet.';

/** May this account save a page to watch? */
export function maySetWatchedPage(tenantId: string | null | undefined, open: boolean = PAGE_WATCH_OPEN): boolean {
  return open || isOwner(tenantId);
}
