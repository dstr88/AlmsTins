/**
 * Blog article: The Website Was Real. The Wallet Address Wasn't.
 * Public at /blog/website-real-wallet-address-swapped. Tags: verify, checker.
 *
 * Generated from the draft and checked by hand; edit it here from now on. The attack facts come
 * from the two sources listed at the end. Product claims were checked against the live code on the
 * review date, and the checker's answers for the five published addresses are from that day.
 * When the LinkedIn version is up, add firstPublished. Rendered by BlogArticlePage.astro.
 */
import type { BlogArticle } from './types';

export const websiteRealAddressSwapped: BlogArticle = {
	slug: 'website-real-wallet-address-swapped',
	meta: {
		title: "The Website Was Real. The Wallet Address Wasn't.",
		description: 'How a scam check and an address proof work together before you pay in crypto, using the November 2026 Optimizely address swap as the example.',
	},
	h1: "The Website Was Real. The Wallet Address Wasn't.",
	author: 'Donnie Starkey',
	published: '2026-12-24',
	reviewed: '2026-12-24',
	tags: ['verify', 'checker'],
	intro: [
		{ kind: 'p', md: 'On November 16, 2026, someone copying a crypto address from a company\'s real website could have ended up paying a thief. The site was genuine, and it had a valid TLS certificate (often called an SSL certificate), the thing behind the "https" in the address bar. A script running on the page had replaced the address.' },
		{ kind: 'p', md: "The attack went through Optimizely, a service companies use to test changes to their own websites. The attacker exploited a flaw in its signup flow and added code to customers' projects, so the code arrived from Optimizely's own servers. Report URI, a website security firm, found it in scripts belonging to 178 organizations. The list included Ledger, the BBC, Zoom and HSBC." },
		{ kind: 'p', md: "When the script saw a wallet address on the page, it put the attacker's in its place. It also changed addresses as visitors copied them. For most sites the exposure lasted about 16 hours, according to the security company StepSecurity." },
		{ kind: 'p', md: 'The known losses were small. Report URI counted about $7,150 arriving in the attacker\'s wallets, and an analyst at Galaxy Digital thinks victims sent only about $2,300 of it. The method is the worrying part, because the usual advice, "make sure you\'re on the right website," would not have helped. Everyone was on the right website.' },
	],
	sections: [
		{
			id: 'two-questions-to-ask-about-an-address',
			h2: 'Two questions to ask about an address',
			blocks: [
				{ kind: 'p', md: 'I build Almstins, which has a free checker for wallet addresses and websites. When you paste in an address, it looks at two separate things:' },
				{
					kind: 'ul',
					items: [
						"**Has anyone reported this address?** That's the scam check. It compares the address with public scam data and the U.S. Treasury's sanctions list.",
						"**Has the business proven this address is its own?** That's Almstins Verify. It shows the proof the business set up before you arrived, if there is one.",
					],
				},
				{ kind: 'p', md: 'The scam check looks for a bad history. Verify shows whether a business has proven the address. An address can pass one and fail the other, which is why the page shows both.' },
			],
		},
		{
			id: 'what-the-checker-says-about-the-attackers-addresses',
			h2: "What the checker says about the attacker's addresses",
			blocks: [
				{ kind: 'p', md: 'StepSecurity published the wallet addresses hidden in the script. On December 24, more than five weeks after the attack, five of them went through the Almstins checker: Ethereum, Bitcoin, Litecoin, Tron and Solana.' },
				{ kind: 'p', md: 'The scam check flagged the Ethereum address as high risk, "blacklisted" and "stealing / drainer." It didn\'t flag the other four. The main scam database we use doesn\'t cover those networks in our checker, and we haven\'t found a suitable free public one to add, at least not yet. So the result reads "Limited check, not a clean bill."' },
				{ kind: 'p', md: 'Verify showed the same result for all five: "No record." Nobody had proven any of them.' },
				{ kind: 'p', md: "A scam list can only contain what someone has already reported and added. On the morning of an attack, a thief's address may not be on any list. Verify doesn't have to wait for a report, because it shows the real business's proof, and a swapped address has none to show." },
			],
		},
		{
			id: 'how-a-business-proves-its-address',
			h2: 'How a business proves its address',
			blocks: [
				{ kind: 'p', md: 'There are two steps, and an address needs both to read "Verified."' },
				{
					kind: 'ol',
					items: [
						"The business sends a tiny, exact amount from the address back to itself. That shows it controls the wallet. (Tron doesn't allow this, so there the payment goes to a second address the business owns.)",
						"It publishes a small file on its own website listing the address. That ties the wallet to the site. The file carries a code issued to the business's Almstins account, and the business can choose to encrypt the whole list.",
					],
				},
				{ kind: 'p', md: 'Almstins checks the website proof again every hour and emails the business if something changes. It never asks anyone to connect a wallet, and it never holds keys or money.' },
			],
		},
		{
			id: 'could-the-thief-change-the-proof-too',
			h2: 'Could the thief change the proof too?',
			blocks: [
				{ kind: 'p', md: "The Optimizely script couldn't. It ran in each visitor's browser and changed what that person saw. The proof file sits on the supplier's server, and Almstins reads it directly from there without running any of the page's scripts." },
				{ kind: 'p', md: 'Suppose a thief went further and broke into the server. Replacing the file still wouldn\'t make their wallet "Verified" under the supplier\'s name:' },
				{
					kind: 'ul',
					items: [
						"**The file needs the right code.** Almstins rejects a file that doesn't carry the code issued to the supplier's account. If the supplier encrypts its list, the code is sealed inside with the addresses. Opening it takes a private key that only Almstins has, so a thief can't read the code from the file, and any list they make without it is rejected.",
						"**A new address needs the supplier's approval.** Even with the code, putting a wallet in the file doesn't add it to the supplier's account. Someone signed in to that account has to add it.",
						'**The wallet still has to pass the test.** The tiny self-payment, which we call the satoshi test, starts inside the supplier\'s account. A thief could open their own account and pass the test with their own wallet, but the result would say "Claimed," with no business name.',
						"**A website belongs to one account.** The first account to prove a website keeps it. Moving it to another account takes 14 days and requires the owner's control wallet.",
					],
				},
				{ kind: 'p', md: 'A thief with that much access could still do damage. Deleting or breaking the file would cost the supplier\'s real address its "Verified" label. That\'s a real problem for the supplier, but it doesn\'t put the supplier\'s name on the thief\'s wallet.' },
			],
		},
		{
			id: 'the-same-attack-with-both-checks',
			h2: 'The same attack, with both checks',
			blocks: [
				{ kind: 'p', md: "Suppose a supplier on that list had proven its address with Verify and told its customers so. A customer copies the address from the supplier's page, and the script hands over the thief's address instead." },
				{ kind: 'p', md: 'Before paying, the customer pastes it into the checker. The scam check may find nothing, since the address is new to the lists. Verify shows "No record," when the customer was expecting "Verified" with the supplier\'s website beside it. That mismatch is the warning. The customer stops and contacts the supplier another way.' },
				{ kind: 'p', md: "The script was running on the supplier's page. It had no way to change the answer on ours." },
				{ kind: 'p', md: 'Now turn it around. Suppose a scammer builds a website, proves a wallet they really do control and earns a "Verified" label. Verify is telling the truth about who controls the address, but that says nothing about honesty. If the address has been reported, the scam check\'s warning appears first, and a note says the label doesn\'t cancel it.' },
			],
		},
		{
			id: 'how-to-read-the-two-answers-together',
			h2: 'How to read the two answers together',
			blocks: [
				{
					kind: 'ul',
					items: [
						'**Scam warning, any label:** don\'t pay. A "Verified" label doesn\'t cancel the warning.',
						'**No warning, "Verified":** read the website name on the card. Make sure it\'s the business you mean to pay, then check the amount.',
						'**No warning, "Claimed":** someone controls the wallet, but no website says who. Confirm it another way.',
						'**No warning, "Listed":** a website lists the address, but nobody has tested who controls the wallet. Check the website name, and confirm before a large payment.',
						'**No warning, "No record":** if the business told you it uses Verify, stop. If it didn\'t, this tells you nothing bad about the address, but you still need to confirm it another way.',
					],
				},
			],
		},
		{
			id: 'if-youve-paid-before-or-an-agent-pays',
			h2: "If you've paid this supplier before, or an agent pays for you",
			blocks: [
				{ kind: 'p', md: 'A free Almstins account on the main site includes an address book that lists every address you\'ve dealt with, and when you last used it. [almstins.com/agentics](/agentics) keeps its own list, the addresses you\'ve approved for your agent. You can label the addresses in both, and both flag look-alikes. When a supplier\'s address should be there but isn\'t, stop and ask why it changed.' },
				{ kind: 'p', md: 'If an AI agent makes the payment, it needs the same check. With Almstins Agentics, you list the addresses your agent may pay, and it asks about an address before it sends. It should also give the supplier\'s website, taken from your own records. The swapped address would come back "unknown." Almstins does not stop the payment; we just warn. When an agent is set up to ask and to follow the rules you set, we monitor its wallet and record every direct transfer, including whether it asked first, the answer it received and whether it paid.' },
			],
		},
		{
			id: 'what-these-checks-cant-do',
			h2: "What these checks can't do",
			blocks: [
				{ kind: 'p', md: 'These checks can\'t stop all bad actors, and they don\'t pretend to. Put an "r" and an "n" together in a URL, and "rn" will still look like an "m" to someone in a hurry. Type the URL yourself, and don\'t trust a link.' },
				{ kind: 'p', md: 'Almstins is just a tool that warns users. It can\'t stop a payment or bring one back, and somebody has to run the check before sending.' },
				{ kind: 'p', md: 'Verify only helps with businesses that have already proven their addresses, and most haven\'t. "Verified" ties a wallet to a website; it doesn\'t show who legally owns the business or whether they\'re honest. If an attacker damages the file on a business\'s website, that can go unnoticed until the next hourly check. And if someone gets into the business\'s Almstins account, the safeguards above no longer hold, so that login needs guarding. The scam check has gaps of its own, as those four unflagged addresses show.' },
				{ kind: 'p', md: 'The Optimizely script also stole card numbers typed into some of the affected sites. Neither check would have caught that.' },
			],
		},
		{
			id: 'before-your-next-payment',
			h2: 'Before your next payment',
			blocks: [
				{ kind: 'p', md: "If you're paying, paste the address into the scam checker after you copy it, and read both answers. For someone you pay often, save the address in the address book once you've confirmed it, label it, and use the saved copy. We've made it convenient with a QR code inside the address book." },
				{ kind: 'p', md: 'If you\'re getting paid, prove your address, list it on your website, and then educate your customers so they know to check it and what to expect. "No record" is only a clear warning to someone who was expecting "Verified."' },
				{ kind: 'p', md: 'The checker is free and needs no account: [almstins.com/wallet-checker](/wallet-checker). Businesses can prove an address at [almstins.com/verify/business](/verify/business). The free plan covers two wallet addresses and one payment link or QR code.' },
			],
		},
		{
			id: 'sources',
			h2: 'Sources',
			blocks: [
				{
					kind: 'ul',
					items: [
						'Decrypt, November 17, 2026: [Optimizely Hack Hijacked Ledger, BBC and 176 Other Sites to Swap Crypto Wallet Addresses](https://decrypt.co/383414/optimizely-hack-hijacked-ledger-bbc-and-176-other-sites-to-swap-crypto-wallet-addresses)',
						'StepSecurity, November 17, 2026, updated November 20: [OPTIMJACK: Optimizely-Hosted Scripts Loaded a Crypto Clipper and Card Skimmer on 178 Organizations](https://www.stepsecurity.io/blog/optimjack-optimizely-hosted-scripts-crypto-clipper-card-skimmer)',
						'Almstins checker results for the five published addresses, December 24, 2026',
					],
				},
			],
		},
	],
};
