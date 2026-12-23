/**
 * What the Account menu shows about the signed-in person (src/components/account/AccountMenu.astro).
 *
 * One menu renders on every kind of page: the dashboard layout, the Agentics bar and the
 * Receivables desks. This module reads what it needs from the database, so each page passes the
 * result through instead of repeating the queries. Every read is non-fatal: a missing value only
 * leaves its row out of the menu.
 */
import { db } from '@/lib/db';
import { serviceLabelForId } from '@/lib/signupService';
import { countryName } from '@/lib/countryName';

export interface AccountMenuFacts {
  /** The sign-in email, falling back to the one stored on the user row. */
  email: string | null;
  /** Where alerts go when it differs from the sign-in email. Null when not set. */
  alertEmail: string | null;
  lastLoginIso: string | null;
  /** "Product · Country" of the last sign-in, when both columns exist and hold something. */
  lastLoginPlace: string | null;
  /** The first membership's start, which is when the person joined. */
  memberSinceIso: string | null;
}

const text = (v: unknown): string | null => (v == null ? null : String(v) || null);

/** The menu's facts for a signed-in user. With no user id, everything is empty. */
export async function loadAccountMenuFacts(user: { id?: string | null; email?: string | null } | null): Promise<AccountMenuFacts> {
  const facts: AccountMenuFacts = { email: user?.email ?? null, alertEmail: null, lastLoginIso: null, lastLoginPlace: null, memberSinceIso: null };
  if (!user?.id) return facts;

  try {
    const [userRow, memberRow] = await Promise.all([
      db.execute({ sql: 'SELECT last_login, email, alert_email FROM auth_users WHERE id = ? LIMIT 1', args: [user.id] }),
      db.execute({ sql: 'SELECT created_at FROM tenant_memberships WHERE user_id = ? ORDER BY created_at ASC LIMIT 1', args: [user.id] }),
    ]);
    const u = userRow.rows[0] as Record<string, unknown> | undefined;
    facts.lastLoginIso = text(u?.last_login);
    facts.email = facts.email || text(u?.email);
    facts.alertEmail = text(u?.alert_email);
    facts.memberSinceIso = text((memberRow.rows[0] as Record<string, unknown> | undefined)?.created_at);
  } catch { /* non-fatal: the rows are left out */ }

  // Read on their own, so a database without the two columns yet still shows the rest.
  try {
    const r = await db.execute({ sql: 'SELECT last_login_service, last_login_country FROM auth_users WHERE id = ? LIMIT 1', args: [user.id] });
    const row = r.rows[0] as Record<string, unknown> | undefined;
    if (row && (row.last_login_service || row.last_login_country)) {
      facts.lastLoginPlace = `${serviceLabelForId(text(row.last_login_service))} · ${countryName(text(row.last_login_country))}`;
    }
  } catch { /* non-fatal */ }

  return facts;
}

/** A link in the menu, between the details and Delete account. `who` is a muted note after the label. */
export interface AccountMenuLink {
  href: string;
  label: string;
  who?: string;
}
