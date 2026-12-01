/**
 * Where an invitation link belongs when it is not an account invitation. Pure and import-free.
 *
 * A debtor's confirmation request is stored as an invite with role 'buyer' on one receivable.
 * It is answered on /verify/authenticate with no account, never accepted on /verify/invite
 * (acceptInvite refuses it), so the invitation page sends it on instead of offering to accept it.
 */
export function debtorRequestPath(
  invite: { ok: boolean; role?: string; receivableId?: string | null },
  token: string,
): string | null {
  if (!invite.ok || invite.role !== 'buyer' || !invite.receivableId || !token) return null;
  return `/verify/authenticate?token=${encodeURIComponent(token)}`;
}
