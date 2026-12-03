/**
 * Whether a page gets the Messages chrome: the pill, its badge (and its unread fetch) and the two
 * dialogs that src/layouts/Layout.astro renders. One rule, so the layout and the test agree.
 *
 * Signed-in members and the demo get it. PetroTins pages do not, for now (Donnie, Dec 3, 2026:
 * nothing from this feature on PetroTins): neither the PetroTins paths under Layout.astro
 * (/dashboard/petro-tins, /dashboard/petro-tins/upgrade) nor anything served on the TradfiTins
 * domain, which is PetroTins' own front door. The pages under /petro-tins/* use their own layouts
 * and never render the chrome at all.
 */
import { isPetroTinsPath } from '@/lib/petroTinsAccess';

export interface MessagesChromeInput {
	/** A signed-in member. */
	hasUser: boolean;
	/** The demo cookie, with no signed-in member. */
	isDemo: boolean;
	/** The request path (Astro.url.pathname). */
	pathname: string;
	/** The request is for tradifitins.com. */
	isTradfiDomain?: boolean;
}

export function showMessagesChrome({ hasUser, isDemo, pathname, isTradfiDomain = false }: MessagesChromeInput): boolean {
	if (!hasUser && !isDemo) return false;
	if (isTradfiDomain) return false;
	if (isPetroTinsPath(pathname)) return false;
	return true;
}
