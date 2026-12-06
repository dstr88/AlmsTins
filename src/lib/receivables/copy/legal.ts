// Where the Receivables rules live, for the pages that point to them (Dec 5, 2026).
// The User Agreement's section B.10 holds the plans, the lapse rules and the limits; the
// Privacy Policy's Section 3 says what a Receivables record keeps, an answer given by link
// included. Addresses come from src/lib/legalLinks.ts.

/** The User Agreement section that covers Receivables. */
export const TERMS_SECTION = 'B.10';

/** For account holders (the FAQ, the guide): the agreement and the policy, both linked. */
export const LEGAL_ACCOUNT = {
	before: 'The plans, the lapse rules and what a record can and cannot show are set out in section B.10 of the ',
	terms: 'User Agreement',
	middle: '. What is kept, and for how long, is in the ',
	privacy: 'Privacy Policy',
	after: '.',
} as const;

/** For the pages answered by link, where the person answering has no account. */
export const LEGAL_ANSWER = {
	before: 'How Almstins keeps this record, your answer included, is set out in Section 3 of the ',
	privacy: 'Privacy Policy',
	after: '.',
} as const;

/** The guide's section on plans. The price sentence is LANDING_PRICE (copy/plan.ts). */
export const GUIDE_PLANS_HEADING = 'Plans, and the agreement';
export const GUIDE_PLANS_SUB = 'What counts against your plan, and where the rules are written down.';
export const GUIDE_PLANS_COUNT =
	'A contract is an active claim you registered on a real receivable and have not released. Recording a deal, attaching papers, sending links and anything recorded in Test never count. Standard is sold in blocks of twelve: ten paid for and two free, as many blocks as you need. Buy Standard on the financing desk: the button next to your plan line opens Stripe, where you choose how many blocks and can add or remove them later.';

/** The FAQ's link bar. */
export const FAQ_TERMS_LINK = 'User Agreement, section B.10';
