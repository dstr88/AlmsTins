/**
 * Copy for the receivables plan (tier T1): the plan line on the desk, the one-sentence definition
 * of a contract, and the two refusals the claim and seal writes can answer (409 plan_limit, 409
 * free_plan_locked). Pure and import-free, like the other copy modules.
 *
 * Verbs: holds, records, releases, closes, moves. A limit is a door, not a sweep: nothing here
 * says blocked, banned, penalty or delinquent, and the lock names the dated facts on the record
 * (two claims not maintained past their promised dates), never a judgment of the banker.
 */

export const PLAN_FREE_LABEL = 'Free';
export const PLAN_STANDARD_LABEL = 'Standard';
export const PLAN_UNLIMITED_LABEL = 'Unlimited';

/** {used} of {limit} contracts on the {plan} plan. The owner's account has no limit. */
export const PLAN_LINE = '{used} of {limit} contracts on the {plan} plan';
export const PLAN_LINE_UNLIMITED = 'No contract limit on this account';

/** What a contract is, in one sentence. Same words on the desk and the landing page. */
export const CONTRACT_DEFINITION = 'A contract is one open record: a financing you have recorded and not yet released, or a project you have sealed and not yet closed.';

/** The landing page's price line. Standard is sold in blocks (owner decision, Dec 5, 2026): each
 *  block is $95 a month for ten contracts plus two free, any number of blocks. */
export const LANDING_PRICE = 'Free: one contract at a time. $95 a month for ten, plus two free with every ten.';

// 409 plan_limit
export const PLAN_LIMIT_FREE = 'This account holds one open contract. Release it, close it, or move to Standard to record another.';
// 409 contract_busy: another request on this account was opening a contract and did not finish in time.
export const CONTRACT_BUSY = 'Another contract on this account is being recorded right now. Try again in a moment.';
// {limit} is the account's own Standard limit: twelve for each block it holds.
export const PLAN_LIMIT_STANDARD = 'This account holds {limit} open contracts, its Standard limit. Release or close one, or add a block, to record another.';

// 409 free_plan_locked. {dates} is either empty or " (date, date)".
export const FREE_PLAN_LOCKED = 'Two claims on this account passed their promised dates and were not maintained for six months{dates}. The free plan records no new contracts until the account moves to Standard.';

// Online billing for Standard (plan file claudeReceivablesBilling-plan.html). The buttons on the
// plan line, shown only where billing is open to the account.
export const PLAN_BUY = 'Move to Standard, $95 a month';
export const PLAN_MANAGE = 'Change blocks or cancel';
export const PLAN_BILLING_BUSY = 'Opening Stripe…';
export const PLAN_BILLING_FAILED = 'Stripe could not be reached. Try again in a minute.';
/** After a paid checkout returns to the desk. Stripe confirms within a minute or so. */
export const PLAN_BILLING_DONE = 'Payment received. Your new limit shows here once Stripe confirms it; reload in a minute if it has not.';
/** The Billing & Plan page (src/pages/receivables/billing.astro): Stripe's return without a purchase, and the fine print. */
export const PLAN_BILLING_CANCELED = 'Checkout was closed. Nothing was charged.';
export const PLAN_PAGE_FINE = "At checkout you choose how many blocks. On Stripe's billing page you can add or remove blocks, update your card, see invoices or cancel. An added block is charged at once; a removed one stays until the end of the month already paid.";
