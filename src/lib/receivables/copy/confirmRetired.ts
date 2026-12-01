/**
 * Copy for /verify/confirm after its form was retired (Dec 2026), and for the Client Portal note
 * that used to point debtors there. Pure and import-free, like every module under
 * src/lib/receivables/copy/. Each string is held to the bright-line rules by
 * tests/receivables/copy.test.ts.
 *
 * Why the form went: a debtor's acknowledgment is recorded only through the single-use emailed
 * link (/verify/authenticate), which the financier sends from the desk. The attest endpoint has
 * refused role 'buyer' since Oct 12, 2026, so the old one-click form failed on every press.
 * Copied /verify/confirm?id=… links have no expiry, so the URL stays and explains what to do.
 */

export const CONFIRM_RETIRED = {
  description: 'How a debtor confirms a debt recorded at Almstins: by a single-use link sent to them by email.',
  eyebrow: 'Almstins Verify',
  heading: 'Confirmation comes by a link sent to you',
  lede: 'If someone sent you here to confirm a debt, this page no longer takes confirmations.',
  steps: [
    'Ask the company that sent you this link, or their lender, to send you a confirmation request.',
    'It arrives by email from Almstins, works once, and needs no account.',
    'It shows you the invoice and the papers on file, and asks for your own reference number from your records before you answer.',
  ],
  wrong: 'If a debt recorded against your company is wrong, say so on that same page when the request arrives, or tell the company that sent you this link.',
  foot: 'Almstins records and proves. It never holds money, never moves it, and never says who anyone is.',
} as const;

/** The Client Portal's evidence row while the debtor has not confirmed. */
export const CLIENT_DEBTOR_PENDING_TITLE = 'Your buyer has not confirmed yet';
export const CLIENT_DEBTOR_PENDING_BODY =
  'Until they confirm it, a financier is relying on your paperwork alone. Your financier sends them a confirmation request from the financing desk. It reaches them by email and needs no account.';
