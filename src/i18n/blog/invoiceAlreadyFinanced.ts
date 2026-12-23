/**
 * Blog article: How to Check Whether an Invoice Has Already Been Financed: 5 Ways Compared (2026).
 * Public at /blog/invoice-already-financed-checks-2026. Tags: receivables.
 *
 * First published on LinkedIn on November 6, 2026, under Donnie Starkey's byline. The text and the
 * Sources list match the LinkedIn version, compared on December 23, 2026, except two sentences under
 * method 5 corrected to match the product: what a recorded claim needs, and when an entry lapses.
 * The closing almstins.com/receivables is a link. meta.description is new, written for the site.
 *
 * Generated from the draft and checked by hand; edit it here from now on. Product claims are
 * re-checked against the live code on the review date. Rendered by BlogArticlePage.astro.
 */
import type { BlogArticle } from './types';

export const invoiceAlreadyFinanced: BlogArticle = {
	slug: 'invoice-already-financed-checks-2026',
	meta: {
		title: 'How to Check Whether an Invoice Has Already Been Financed: 5 Ways Compared (2026)',
		description:
			'Five ways a lender can check whether an invoice is already financed, what each one proves and misses, and how to combine them before an advance.',
	},
	h1: 'How to Check Whether an Invoice Has Already Been Financed: 5 Ways Compared (2026)',
	author: 'Donnie Starkey',
	published: '2026-11-06',
	reviewed: '2026-11-06',
	tags: ['receivables'],
	firstPublished: {
		on: 'LinkedIn',
		date: '2026-11-06',
		url: 'https://www.linkedin.com/pulse/how-check-whether-invoice-has-already-been-financed-5-donnie-starkey-gk47c',
	},
	intro: [
		{
			kind: 'p',
			md: 'In September 2025, the auto parts maker First Brands filed for bankruptcy. Its chief restructuring officer told the court that at least $2.3 billion in liabilities came through receivables finance, and that the same invoices had been presented to more than one financier, as reported by Global Trade Review and the Secured Finance Network. Those are allegations, and the case is still moving through the courts. The same month, the subprime auto lender Tricolor collapsed, and federal prosecutors now allege that it pledged the same collateral to several lenders, about $800 million of it.',
		},
		{
			kind: 'p',
			md: 'Neither story is new. In 2014, at the port of Qingdao, a metals trader was found to have pledged the same cargo to 13 banks through duplicate warehouse receipts.',
		},
		{
			kind: 'p',
			md: 'Every banker who finances invoices eventually asks the same question: how do I know this invoice is not already financed somewhere else? This article compares the five ways to answer it, what each one proves, what each one misses, and how to choose.',
		},
	],
	sections: [
		{
			id: 'a-worked-example',
			h2: 'A worked example',
			blocks: [
				{
					kind: 'p',
					md: 'Your client sells goods to a customer and sends an invoice for 100,000. The customer will pay in 60 days. Your client wants cash now, so you advance 80,000 against the invoice.',
				},
				{
					kind: 'p',
					md: 'A week later, the same client asks a second banker for 90,000 against the same invoice. Nothing on the invoice shows your 80,000. The invoice number, the customer, the amount and the due date all look exactly as they did when you lent. If the second banker says yes, two lenders have advanced 170,000 against an invoice worth 100,000, and at least one of them loses money when the customer pays.',
				},
				{
					kind: 'p',
					md: 'The second banker is not careless. The information simply is not on the page.',
				},
			],
		},
		{
			id: 'what-a-good-check-has-to-tell-you',
			h2: 'What a good check has to tell you',
			blocks: [
				{
					kind: 'p',
					md: 'Before comparing methods, it helps to say what you need from one:',
				},
				{
					kind: 'ol',
					items: [
						'**Whether another lender has claimed this invoice, and for how much.** The amount matters, because a partly financed invoice can still carry room for more.',
						'**When that claim was recorded, and whether anyone still maintains it.** An old claim nobody has updated reads differently from a fresh one.',
						'**Coverage.** Does the check see other lenders, other platforms and other countries, or only one of them?',
						'**Timing.** Does it answer before the money moves, or only after something goes wrong?',
						'**What it proves, and what it does not.** A record of a claim is evidence. It does not decide who gets paid first. The law does that.',
						'**Who has to take part.** Some checks work alone. Others only work if lenders join.',
					],
				},
			],
		},
		{
			id: 'the-five-ways-compared',
			h2: 'The five ways, compared',
			blocks: [
				{
					kind: 'h3',
					text: '1. Ask the client',
				},
				{
					kind: 'p',
					md: 'The loan agreement makes your client promise that the invoice is free of other claims. Most lenders do this, and they should.',
				},
				{
					kind: 'ul',
					items: [
						'**Proves:** that the client said so, in writing, which gives you a legal remedy if it was false.',
						'**Does not prove:** anything about the invoice. A client willing to finance the same invoice twice is also willing to sign the promise twice.',
						'**Best for:** every deal, as the floor, never as the whole check.',
					],
				},
				{
					kind: 'h3',
					text: "2. Confirm with the client's customer",
				},
				{
					kind: 'p',
					md: 'You contact the customer who owes the money and ask them to confirm the invoice: it exists, the amount is right, the goods arrived, and the money is due on that date. In many deals the customer also acknowledges that payment goes to you.',
				},
				{
					kind: 'ul',
					items: [
						'**Proves:** that the invoice is real and owed. This is the strongest single check against invented invoices, and First Brands, as alleged, involved forged ones.',
						'**Does not prove:** that no other lender has claimed it. The customer only knows about a second lender if that lender also contacted them.',
						'**Best for:** large invoices, new clients, and any customer you have not dealt with before. Some clients resist this step to protect the relationship, and that resistance is itself worth noting.',
					],
				},
				{
					kind: 'h3',
					text: '3. Search the public lien records',
				},
				{
					kind: 'p',
					md: "In the United States, a lender files a UCC-1 financing statement to give public notice of its interest in a business's assets, often its receivables. You search the filings in the client's state of organization. Australia's PPSR and Canada's provincial PPSA registries work in a similar way.",
				},
				{
					kind: 'ul',
					items: [
						"**Proves:** that another lender has filed notice against the client's assets, and when.",
						"**Does not prove:** which invoices that lender actually financed. Filings usually describe broad categories, such as all receivables, not individual invoices. A filing can also outlive the deal it covered, and a search depends on matching the client's exact legal name.",
						'**Best for:** onboarding a new client. It tells you whether someone else is already in the picture before you look at any single invoice.',
					],
				},
				{
					kind: 'h3',
					text: '4. Use a national or platform registry',
				},
				{
					kind: 'p',
					md: 'Some countries tie invoices to government systems. In India, the RBI-licensed TReDS platforms discount invoices for small suppliers, and several now pull invoice data directly from the government e-invoice portal and check it against other financings on the platform.',
				},
				{
					kind: 'ul',
					items: [
						'**Proves:** inside that system, quite a lot. The invoice is tied to a tax record, and a second financing on the same platform can be caught.',
						'**Does not prove:** anything outside the border or the platform. A lender in another country, or an invoice that never passed through the system, gets no answer. Cross-border trade is exactly where a client can finance the same receivable once in each jurisdiction.',
						'**Best for:** domestic deals in a country that has one. Where it exists, use it.',
					],
				},
				{
					kind: 'h3',
					text: '5. A shared, invoice-level check across lenders',
				},
				{
					kind: 'p',
					md: "This is the one I built. In the Almstins receivables registry, a banker records a claim against an invoice: the client, the customer, the invoice number, the amount and the currency, plus the customer's own reference if there is one. When a second banker enters the same invoice, the registry warns them that a matching record already exists, while they are still typing and before anything is saved. A banker holding a record's ID can also look up every claim standing against it, with amounts and dates, without signing in.",
				},
				{
					kind: 'p',
					md: "The client's customer can confirm the debt through a secure link sent to them, which puts the strongest evidence from method 2 into the same record. Every entry is signed with a published key, and its date can be anchored to the Bitcoin blockchain, so nobody can quietly rewrite who claimed what, or when. If the lender who made a claim stops maintaining it for 180 days, the entry lapses. If the record has a promised payment date, that date must also be 180 days past. A lapsed entry says only that the lender stopped maintaining it. It never says the claim was paid or released.",
				},
				{
					kind: 'ul',
					items: [
						'**Proves:** that a claim was recorded against this invoice, by a lender, for an amount, on a date, and whether the customer confirmed the debt.',
						'**Does not prove:** who has legal priority. The registry warns and records; the law decides who is paid first. It is only as complete as the lenders who use it, and a match on invoice fields can be a false alarm, for example when an invoice is reissued or partly assigned.',
						'**Best for:** every invoice you finance, as a check before the advance, alongside methods 1 to 3.',
					],
				},
			],
		},
		{
			id: 'how-to-choose',
			h2: 'How to choose',
			blocks: [
				{
					kind: 'p',
					md: 'No single method answers the question alone, so the practical choice is a combination that matches the deal.',
				},
				{
					kind: 'p',
					md: '**A first-time client, domestic.** Search the lien records before you start. Confirm the first few invoices with the customer. Run the shared check on every invoice, and record your own claim so the next lender sees it.',
				},
				{
					kind: 'p',
					md: '**A repeat client, small advances.** The shared check on every invoice, plus customer confirmation on anything large or unusual. A lien search once a year catches a new lender who arrived quietly.',
				},
				{
					kind: 'p',
					md: '**Cross-border invoices.** A national registry, where one exists, covers its own side. A portable, signed record covers the edges, where a client could finance the same receivable once in each country.',
				},
				{
					kind: 'p',
					md: '**Red flags, whatever the method:**',
				},
				{
					kind: 'ul',
					items: [
						'The client resists any contact with the customer.',
						'Invoice numbers repeat, skip or get reissued with new dates.',
						'The customer starts paying into a new account.',
						"The amounts financed against one customer grow faster than that customer's business with your client.",
					],
				},
			],
		},
		{
			id: 'frequently-asked-questions',
			h2: 'Frequently asked questions',
			blocks: [
				{
					kind: 'faq',
					items: [
						{
							q: 'Does a lapsed entry mean the invoice was paid?',
							a: 'No. It means the lender who recorded the claim stopped maintaining it. Ask that lender, or the customer, before you rely on it.',
						},
						{
							q: 'Does the registry decide which lender is paid first?',
							a: 'No. Priority between lenders is a legal question, decided by the law of the place and the documents. The registry gives both lenders a dated, signed record to bring to that question.',
						},
						{
							q: 'What happens when the warning is a false alarm?',
							a: 'The warning tells you a matching record exists. You look at it, ask your client, and decide. Nothing blocks you from going ahead, and the call stays yours.',
						},
						{
							q: 'Does Almstins hold or move any money?',
							a: 'No. It reads and records. It never holds, signs for or moves the invoice or the funds.',
						},
					],
				},
			],
		},
		{
			id: 'the-bottom-line',
			h2: 'The bottom line',
			blocks: [
				{
					kind: 'p',
					md: 'Invoice financing works because lenders can trust that an invoice is real and that they are the only one financing it. The first half is old work: ask the customer. The second half has always been the hard part, because no one lender can see what the others have done.',
				},
				{
					kind: 'p',
					md: 'Each of the first four methods covers part of that gap. A shared record that lenders write to before they advance covers more of it, and the more lenders use it, the less room a client has to sell the same invoice twice.',
				},
				{
					kind: 'p',
					md: 'The registry is live at [almstins.com/receivables](/receivables).',
				},
				{
					kind: 'p',
					md: 'If you finance invoices, which of these five checks do you run before every advance, and which one do you skip?',
				},
			],
		},
		{
			id: 'sources',
			h2: 'Sources',
			blocks: [
				{
					kind: 'ul',
					items: [
						'First Brands: Global Trade Review, "First Brands faces investigation into double financing of receivables, inventory" (gtreview.com)',
						'First Brands: American Bar Association, Business Law Today, "First Brands: How to Avoid Being Two-Timed by Your Collateral" (February 2026)',
						'Tricolor: American Banker, "Auto lender\'s bankruptcy sets off scramble after alleged fraud"',
						'Qingdao: Global Trade Review, "Qingdao fraud probe ends with jail term"',
						'TReDS: Reserve Bank of India, TReDS guidelines (rbi.org.in)',
					],
				},
			],
		},
	],
};
