/**
 * verifyTerms.ts — the vocabulary, defined once.
 *
 * The pilot financier asked for plain-English terminology, and then told us something more
 * useful: they had not read the guide, and would not have read it even with time. So a
 * glossary that lives only in documentation is a glossary nobody reads. These definitions
 * are used by the guide AND by the desk, where the words actually appear next to money.
 *
 * Written in the financier's language, not the data model's, and ordered as they are met
 * in the work rather than alphabetically.
 */

export interface Term { key: string; term: string; def: string }

const RAW: Array<[string, string]> = [
  ['Receivable',
   'Money your client is owed for goods or services already delivered, payable on a date in the future. The invoice is the paper. The receivable is the debt behind it.'],
  ['Face value',
   'The full amount the debtor owes. Not what you advance: you decide that.'],
  ['Client',
   'The company you are financing. He is owed the money and wants it sooner.'],
  ['Debtor',
   'The buyer who owes the invoice: the company that owes the money and will pay it. Your client\u2019s customer, not yours.'],
  ['Debtor reference',
   'The debtor\u2019s own PO or contract number for the invoice, from the debtor\u2019s own records. Your client does not control it, so it is the strongest detail the duplicate check compares on. Optional, and worth asking for.'],
  ['Transport document',
   'The bill of lading (or eBL), air waybill or CMR road note for the goods on the invoice. Every new receivable answers this question: its number, “none” for services or goods that did not ship, or “not known yet”. With a number, the duplicate check can tell when another invoice cites the same shipment, at any amount. The record keeps the number only as a keyed hash: whoever recorded it sees what they typed, and another lender can check a number they hold against it, with a yes or no. On a record that said “not known yet”, whoever recorded it can add the number later, once; until then the record shows how many days it has been missing.'],
  ['Receivable ID',
   'The 64-character fingerprint of the record, which is also its address. Unguessable, so holding it is the permission to look. Hand it to another financier and they can check the receivable without an account and without asking you.'],
  ['Claim',
   'Your record that you advanced money against a receivable. It is a statement of something that happened, not a reservation or a request.'],
  ['Register a claim',
   'Writing that record. It is signed, timestamped, and visible to anyone holding the ID, and it consumes headroom so the next lender to check sees it.'],
  ['Headroom, or available',
   'Face value minus every claim still standing. What is left to finance without duplicating an advance somebody else has already made. A claim over the remaining headroom is warned about first; if you record it anyway, that choice is signed into your claim.'],
  ['Possible duplicate',
   'A warning, not a finding: another record at Almstins matches this invoice, on the buyer and the buyer’s own reference, or on the buyer, your client and the invoice number, at the same amount and currency. It may be the same invoice recorded twice, or another installment under one order. Ask the buyer who owes the invoice before you advance. A match on the transport document alone reads “Same shipment seen before”: one shipment can carry several genuine invoices, such as part deliveries or a provisional and a final invoice, so ask the buyer which invoices it has for that shipment, and whether it has been told to pay any of them to someone else. A verified account sees that wording while it enters the invoice, when it adds a transport document number later, in its book and before it registers a claim. An opened record and the public check never say which details matched, so they show every match, a shipment match included, as a possible duplicate with one general line; an account that is not verified sees that general line everywhere. If registering a claim asks you about the match and you go ahead, that choice is signed into your claim. For a verified account it asks when the match is recorded as financed, and on every same-shipment match.'],
  ['Debtor confirmation',
   'The paying company stating, in its own name, that the debt is real and the amount is right. This is the evidence that does not come from your client, which is what makes it worth the most.'],
  ['Receipt confirmation',
   'Your client stating that your money reached him. Registering a claim costs nothing and anyone with the ID can do it, so a claim is one firm\u2019s word until this exists.'],
  ['Attestation',
   'Any signed statement by a named party about a receivable. Both confirmations are attestations. So is a witness statement, or anything else you choose to record.'],
  ['Dispute',
   'An answer that contradicts the record: the invoice is not theirs, the amount is wrong, the money never arrived. Filed separately from acknowledgments so a disagreement can never be read as agreement.'],
  ['Discharge, or mark repaid',
   'Closing your claim once you have been repaid. The headroom returns, so no dead claim outlives the payment.'],
  ['Settle',
   'The debtor has paid and the receivable is closed. Nothing further can be financed against it.'],
  ['Contract',
   'One open record against your plan: a claim you have registered and not yet discharged, or a project you have sealed and not yet closed. Recording a deal is not a contract. The Free plan holds one at a time; Standard holds twelve for each block, ten paid for and two free.'],
  ['Lapse',
   'A claim its lender has not updated (an extension, an unpaid mark or a Verify now) for 180 days, once its invoice’s promised payment date, if it has one, is also 180 days past. It is recorded as a signed event on the claim, dated at the lapse, and the claim still holds its slot until you update it. Two lapses in a year close the Free plan to new contracts until the account moves to Standard.'],
  ['Fingerprint',
   'A SHA-256 hash of a document or a record. Two files with the same fingerprint are the same file. Change one character and it no longer matches, which is how a swapped document becomes provable rather than deniable.'],
  ['Timestamp, or anchor',
   'That fingerprint written into the Bitcoin blockchain. It fixes the date in a ledger nobody controls and nobody can rewind, so the record\u2019s age cannot be forged or backdated. It says the record existed by that block. It says nothing about whether the record is true.'],
];

export const TERMS: Term[] = RAW.map(([term, def]) => ({
  key: term.toLowerCase().split(',')[0].trim().replace(/\s+/g, '-'),
  term,
  def,
}));

/** One definition, by its key. Used by the desk to explain a word in place. */
export function defineTerm(key: string): Term | null {
  return TERMS.find((t) => t.key === key) ?? null;
}
