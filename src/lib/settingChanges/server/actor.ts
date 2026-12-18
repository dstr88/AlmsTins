/** The sign-in behind a request, as the record of changed settings names it. */
import { getAuthSession } from '@/lib/authSession';
import type { Actor } from './store';

export async function actorOf(request: Request): Promise<Actor> {
	const user = (await getAuthSession(request).catch(() => null))?.user;
	return { userId: user?.id ? String(user.id) : null, email: user?.email ? String(user.email) : null };
}
