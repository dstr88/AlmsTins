/**
 * Blog article: How to Verify a Crypto Payment Address Before You Send: 5 Ways Compared.
 * Public at /blog/verify-crypto-payment-address-before-you-send. Tag: verify.
 *
 * First published on LinkedIn on December 13, 2026, under Donnie Starkey's byline. This version
 * adds the short answer at the top and the first question, drops a line the cited page didn't
 * support, and describes Verify's three labels as they read on the review date.
 * Edit it here from now on. Rendered by BlogArticlePage.astro.
 */
import type { BlogArticle } from './types';

export const verifyPaymentAddress: BlogArticle = {
	slug: 'verify-crypto-payment-address-before-you-send',
	meta: {
		title: 'How to Verify a Crypto Payment Address Before You Send: 5 Ways Compared',
		description: 'Five ways to check that a crypto address belongs to the business you mean to pay, what each one proves, what it misses, and which to use when.',
	},
	h1: 'How to Verify a Crypto Payment Address Before You Send: 5 Ways Compared',
	author: 'Donnie Starkey',
	published: '2026-12-13',
	reviewed: '2026-12-31',
	tags: ['verify'],
	firstPublished: { on: 'LinkedIn', date: '2026-12-13' },
	intro: [
		{ kind: 'p', md: '**Short answer:** confirm the full address with someone you already know at the business, using a phone number or email you had before the request arrived. Before a large first payment, also ask them to prove they control the address, with a signed message or a small transfer sent from it. If the business publishes proof of its addresses, check that too. A test payment on its own only shows that the address can receive money.' },
		{ kind: 'p', md: 'In its 2025 Internet Crime Report, published in April 2026, the FBI counted about $3 billion lost to business email compromise. That\'s the scam where someone slips new payment details into a real conversation and the payer sends money to them. In crypto the same trick is harder to undo: a payment that confirms on chain doesn\'t come back because you call the bank.' },
		{ kind: 'p', md: 'Address poisoning shows how cheap it has become. Researchers at Carnegie Mellon\'s CyLab counted about 270 million poisoning attempts on Ethereum and BNB Smart Chain over two years, aimed at 17 million victims, with at least $83.8 million lost. The attacker sends a tiny transfer from an address that starts and ends like one you use, so it sits in your history waiting to be copied. In December 2025 a trader sent a 50 USDT test first, then copied the wrong address from their history and sent almost $50 million to the attacker.' },
		{ kind: 'p', md: 'The checks below are for the people who pay crypto addresses at work (treasury, accounts payable, operations) and for the businesses that publish an address and want their customers to pay the right one. They aren\'t equal. Some prove the other side says the address is theirs; some prove they actually control it.' },
	],
	sections: [
		{
			id: 'what-to-compare',
			h2: 'What to compare',
			blocks: [
				{ kind: 'p', md: 'Four questions sort the methods:' },
				{
					kind: 'ol',
					items: [
						'**What does it prove?** That the other side says the address is theirs, that the address can receive, or that they control its key.',
						'**Which attack does it catch?** A swapped address in an email or invoice, or a look-alike copied from your history.',
						'**Who does the work?** You, the other side, or both.',
						'**Does it leave a record?** Something dated that your auditor, or you a year from now, can check without asking anyone.',
					],
				},
			],
		},
		{
			id: 'the-5-ways-side-by-side',
			h2: 'The 5 ways, side by side',
			blocks: [
				{
					kind: 'table',
					head: ['Method', 'Proves control of the address', 'Who does the work', 'Leaves a record you can check'],
					rows: [
						['1. Second-channel confirmation', 'No', 'You and the other side', 'Only your notes'],
						['2. Test payment', 'No', 'You', 'Yes, on chain'],
						['3. Signed message', 'Yes', 'They sign, you check', 'Yes'],
						['4. Small transfer from the address', 'Yes', 'The other side', 'Yes, on chain'],
						['5. The business\'s published proof', 'Depends on the proof', 'The business once, then each payer checks', 'Yes, if you save it'],
					],
				},
			],
		},
		{
			id: 'the-5-ways',
			h2: 'How each one works',
			blocks: [
				{ kind: 'h3', text: '1. Confirm the address on a second channel' },
				{ kind: 'p', md: 'Before the first payment, and whenever payment details change, confirm the full address with someone you already know at the business. Use a channel you didn\'t get from the request itself: a phone number from your vendor file, not the one in the email.' },
				{
					kind: 'ul',
					items: [
						'**Proves:** the business says this address is theirs.',
						'**Catches:** addresses swapped in emails, invoices and chat messages.',
						'**Weakness:** it proves nothing about control, and it fails if the person you call is the one who\'s been compromised. Reading 42 characters over the phone invites mistakes, so send the address back in writing on that second channel and have them confirm every character. Poisoners match the first and last few on purpose.',
						'**Record:** whatever note you keep of the call.',
					],
				},
				{ kind: 'h3', text: '2. Send a test payment' },
				{ kind: 'p', md: 'Send a small amount first and wait until the business confirms, on that second channel, that it arrived.' },
				{
					kind: 'ul',
					items: [
						'**Proves:** the address can receive, and someone at the business can see it.',
						'**Catches:** typos and addresses on the wrong network.',
						'**Weakness:** it adds a fee and a delay, and it can make poisoning worse. Attackers watch for transfers and answer quickly with a look-alike, so when you come back to send the real amount, the wrong address may be the newest one in your history. Copy the address from your saved vendor record, never from recent transactions.',
						'**Record:** the test transaction on chain.',
					],
				},
				{ kind: 'h3', text: '3. Ask for a signed message' },
				{ kind: 'p', md: 'Write a short message that includes your company\'s name and today\'s date, and ask the other side to sign it with the key behind the address. A wallet tool that supports message signing can check the result against the address.' },
				{
					kind: 'ul',
					items: [
						'**Proves:** whoever signed controls the key. The date in the message shows the signature isn\'t an old one.',
						'**Catches:** an address that belongs to someone else, including a look-alike.',
						'**Weakness:** the method differs by chain, and some businesses will find it unfamiliar. Exchange deposit addresses can\'t sign at all, because the customer doesn\'t hold the key. Treat those as method 1.',
						'**Record:** the message and signature, which anyone can check later.',
					],
				},
				{ kind: 'h3', text: '4. Ask for a small transfer from the address' },
				{ kind: 'p', md: 'Ask the business to send a specific small amount, an odd figure you choose, from the address they want to be paid at.' },
				{
					kind: 'ul',
					items: [
						'**Proves:** the business controls the address, on the date of the transfer.',
						'**Catches:** the same as a signed message, with no special software on either side.',
						'**Weakness:** it costs the business a network fee, and like a signed message it doesn\'t work for exchange deposit addresses.',
						'**Record:** the transfer on chain, dated and public.',
					],
				},
				{ kind: 'p', md: 'Methods 3 and 4 aren\'t just good practice in some markets. The Central Bank of Nigeria\'s 2026 regulations for virtual-asset operators require a licensed firm sending US$1,000 or more to a customer\'s own wallet to verify that the customer controls it, "such as a message-signing or micro-transfer test" (section 26.15.2).' },
				{ kind: 'h3', text: '5. Check the business\'s own published proof' },
				{ kind: 'p', md: 'The first four methods work one payment relationship at a time. A business that receives from many payers can turn that around: prove control of its addresses once, tie them to its website, and let every payer check before sending. That can be as simple as a page on the business\'s own website listing its addresses. Stronger versions also show who proved what, and when.' },
				{
					kind: 'ul',
					items: [
						'**Proves:** the address appears in the business\'s own published proof, as of the last check. A plain list doesn\'t show that anyone tested who controls it.',
						'**Catches:** swapped addresses on invoices, websites and printed QR codes, before you send.',
						'**Weakness:** it only covers businesses that have published, and it\'s only as safe as the website behind it. Someone who can change a plain web page can change the address on it.',
						'**Record:** the published proof, which you can save at the time of payment.',
					],
				},
			],
		},
		{
			id: 'which-one-to-use',
			h2: 'Which one to use',
			blocks: [
				{
					kind: 'ul',
					items: [
						'**A new vendor or customer:** method 1 always, plus method 3 or 4 before the first large payment.',
						'**Changed payment details:** treat them as a new vendor. Changed details are a classic sign of business email compromise.',
						'**An exchange deposit address:** methods 3 and 4 won\'t work. Use method 1 and a test payment, and copy the address from your saved record each time.',
						'**A business with many payers:** method 5, so your customers can check you without calling.',
						'**Large or unusual amounts:** check the destination on the hardware wallet\'s own screen, not only in the browser. In February 2025 attackers took about $1.5 billion from Bybit after tampering with the Safe{Wallet} interface its signers used. The signers saw a routine transaction and approved something else. None of the five methods helps if the screen you sign on is lying to you.',
					],
				},
				{ kind: 'p', md: 'Sanctions and scam screening answers a different question: whether an address is known to be bad, not whether it belongs to the business you\'re paying. Run it as well.' },
			],
		},
		{
			id: 'where-almstins-fits',
			h2: 'Where Almstins fits',
			blocks: [
				{ kind: 'p', md: 'I build [Almstins Verify](/verify), which is method 5. A business passes a test by sending a tiny, exact amount from the address back to itself (on Tron, to a second address it owns), and lists the address in a file on its website. You can then [check an address or QR code](/wallet-checker) before paying, free and without an account. The result shows one of these labels:' },
				{
					kind: 'ul',
					items: [
						'**Verified:** someone passed the test, and the website named in the result lists the address. Make sure it\'s the website of the business you mean to pay.',
						'**Claimed:** someone passed the test, but no website says who.',
						'**Listed:** a website lists the address, but nobody has tested who controls it.',
						'**No record:** nobody has proven the address with Almstins. Most businesses haven\'t, so on its own this isn\'t a warning. If the business told you to expect "Verified," stop and contact them another way.',
					],
				},
				{ kind: 'p', md: 'Verify doesn\'t vouch for a business\'s honesty. It warns and records; it can\'t stop a payment or bring one back, and it never holds funds. Two wallet addresses and one payment link or QR code are free. Businesses can start at [almstins.com/verify/business](/verify/business).' },
				{ kind: 'p', md: 'For a real case of a swapped address on a genuine website, read [The Website Was Real. The Wallet Address Wasn\'t.](/blog/website-real-wallet-address-swapped)' },
			],
		},
		{
			id: 'common-questions',
			h2: 'Common questions',
			blocks: [
				{
					kind: 'faq',
					items: [
						{ q: 'How do I check that a crypto address belongs to the business I\'m paying?', a: 'Confirm the full address with someone you already know there, on a channel you had before the request. Before a large payment, ask them to sign a message or send a small amount from the address. If the business publishes proof of its addresses, check that the address is there and that the website named is really theirs.' },
						{ q: 'Is a test payment enough on its own?', a: 'No. It shows the address can receive, not who controls it, and attackers can use it as the cue to put a look-alike in your history. Pair it with a second-channel confirmation.' },
						{ q: 'Which proves more, a signed message or a small transfer from the address?', a: 'They prove the same thing: control of the address. A transfer needs no special software. A signed message usually costs nothing.' },
						{ q: 'How often should I check a known address again?', a: 'Whenever the payment details change, and on a schedule for large recurring payments. A proof is only as fresh as its date.' },
						{ q: 'Does any of this work for exchange deposit addresses?', a: 'Methods 1 and 2 do, and a business can list a deposit address on its own website. Methods 3 and 4 don\'t, because the exchange holds the key.' },
					],
				},
			],
		},
		{
			id: 'before-you-send',
			h2: 'Before you send',
			blocks: [
				{ kind: 'p', md: 'Every method above costs less than one wrong payment, and most of them leave a record your auditor can check. Pick the ones that match what you pay and how often, and write down which you used and when.' },
			],
		},
		{
			id: 'sources',
			h2: 'Sources',
			blocks: [
				{
					kind: 'ul',
					items: [
						'FBI Internet Crime Complaint Center, [2025 Internet Crime Report](https://www.ic3.gov/AnnualReport/Reports/2025_IC3Report.pdf), and ABA Banking Journal, April 2026: [FBI: Cybercrime losses increased 26% in 2025](https://bankingjournal.aba.com/2026/04/fbi-cybercrime-losses-increased-26-in-2025/)',
						'Carnegie Mellon University CyLab, January 7, 2026: [CyLab study uncovers 270 million crypto phishing attempts](https://cylab.cmu.edu/news/2026/01/07-blockchain-address-poisoning.html)',
						'The Block, December 20, 2025: [Crypto trader loses $50 million in address poisoning attack](https://www.theblock.co/news/ecosystems/2025-12-20-crypto-trader-loses-50-million-in-address-poisoning-attack-offers-1-million-bounty-for-return-383423)',
						'NCC Group, March 10, 2025: [In-Depth Technical Analysis of the Bybit Hack](https://www.nccgroup.com/research-blog/in-depth-technical-analysis-of-the-bybit-hack/), and the FBI\'s February 26, 2025 notice: [the amount stolen](https://www.ic3.gov/PSA/2025/PSA250226)',
						'Central Bank of Nigeria, Regulations for the Operations of Non-Security Virtual Assets in Nigeria (2026), section 26.15.2',
					],
				},
			],
		},
	],
};
