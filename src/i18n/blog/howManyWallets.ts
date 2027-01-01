/**
 * Blog article: How Many Bitcoin Wallets Do You Have? How to Keep Track of Them All.
 * Public at /blog/how-to-keep-track-of-crypto-wallets. Tag: wallet-watcher.
 *
 * Donnie's own article, first published on Medium on December 31, 2026. This version adds the
 * short answer, the questions and the sources, and changes one heading and the sign-up line; the
 * rest is his text. Product claims describe what was live on the review date. Edit it here from
 * now on. Rendered by BlogArticlePage.astro.
 */
import type { BlogArticle } from './types';

export const howManyWallets: BlogArticle = {
	slug: 'how-to-keep-track-of-crypto-wallets',
	meta: {
		title: 'How Many Bitcoin Wallets Do You Have? How to Keep Track of Them All',
		description: 'How to keep track of several crypto wallets on one page: what to write down for each, what to leave off, and what the IRS expects you to keep.',
	},
	h1: 'How Many Bitcoin Wallets Do You Have? How to Keep Track of Them All',
	author: 'Donnie Starkey',
	published: '2026-12-31',
	reviewed: '2026-12-31',
	tags: ['wallet-watcher'],
	firstPublished: {
		on: 'Medium',
		date: '2026-12-31',
		url: 'https://medium.com/@donnie.starkey/how-many-bitcoin-wallets-do-you-have-617d8f3c3abb',
	},
	intro: [
		{ kind: 'p', md: '**Short answer:** to keep track of several crypto wallets, list them all on one page. For each one, write a name you\'ll recognize, what it is, when you used it, where its coins came from and when you last checked the backup. Keep empty wallets on the list, and never write a recovery phrase on it.' },
		{ kind: 'p', md: '*AI helped me write this blog, do the research and check my code for accuracy.*' },
		{ kind: 'p', md: 'Guess first. Then go and count them.' },
		{ kind: 'p', md: 'It\'s New Year\'s Eve, so here\'s a small job for the last day of the year. How many crypto wallets do you have? Don\'t look anything up. Just write a number on a piece of scrap paper. Are they all in one easy-to-find place? What about the old phone, computer, or the one that you started 10 years ago that stays hidden in the drawer? Can you find them all?' },
	],
	sections: [
		{
			id: 'what-a-forgotten-wallet-costs-you',
			h2: 'What a forgotten wallet costs you',
			blocks: [
				{ kind: 'p', md: 'It may cost you the coins. For its 2026 report, Security.org surveyed 992 American adults, 293 of whom owned crypto. Sixteen percent of the owners said they\'d had trouble getting to their holdings, for reasons that included forgotten passwords and lost keys. The report doesn\'t say how many wallets those people had, but it\'s hard to look after one you don\'t remember.' },
				{ kind: 'p', md: 'More often, I think, what you lose is the story. Suppose you bought Ethereum on Poloniex, an exchange that has been exiled from America, in 2017, moved it to a wallet on your phone, and later moved half of that to a hardware wallet. The hardware wallet knows when the coins arrived. It has no idea what you paid for them, and it can\'t tell you they passed through your phone on the way. Depending on the exchange, there may be no way to connect the coins you have today to their purchase price no matter what wallet they are in. You won\'t know if you\'re ahead, or by how much.' },
				{ kind: 'p', md: 'Then there\'s your family. If something happened to you, would anyone know that you have crypto? Would they know if they found all your wallets and any contracts that the wallet may be a part of?' },
			],
		},
		{
			id: 'one-page-is-enough',
			h2: 'One page is enough',
			blocks: [
				{ kind: 'p', md: 'Give each wallet a few lines on a single page:' },
				{
					kind: 'ul',
					items: [
						'A name you\'ll recognize in five years, like "phone replaced in 2024" or "blue hardware wallet."',
						'What it is: an app, a device, paper, or an exchange account.',
						'When you started using it, and whether you still do.',
						'Where its coins came from, and what you paid if you know.',
						'The date you last checked that you could still find the backup.',
					],
				},
				{ kind: 'p', md: 'Don\'t cross off the empty ones. A wallet with nothing in it may still be the link between a purchase and the coins you hold now.' },
				{ kind: 'p', md: 'Your recovery phrase does not go on this page. Still, treat the page like a bank statement and keep it private, because there are people who would take advantage of you if they knew what you have.' },
				{ kind: 'p', md: 'Recovery phrases, also called seed phrases, need even more care. Don\'t put one in a photo, an email or a notes app, because anyone who has those words can take everything in the wallet. Store different phrases in different places, so that if one is found, you don\'t lose everything. Tell one or two people you trust how to find them if something happens to you.' },
			],
		},
		{
			id: 'a-word-about-taxes',
			h2: 'A word about taxes',
			blocks: [
				{ kind: 'p', md: 'In the United States, moving crypto between your own wallets generally isn\'t taxable, although paying the transfer fee in crypto can be. The IRS says to keep records that link the coins you moved to what you originally paid and when you bought them. Since January 1, 2025, it also expects that cost to be tracked wallet by wallet. You can\'t do that with a wallet you\'ve forgotten. I\'m not a tax professional, so take the hard questions to someone who is.' },
			],
		},
		{
			id: 'you-dont-need-software-for-this-but',
			h2: 'You don\'t need software for this, but…',
			blocks: [
				{ kind: 'p', md: 'The convenience of software can enrich our lives in so many ways. The list that you have now will not always be up to date. The minute you make a sale, earn interest or get liquidated, the balance, along with your tax obligation, will change whether you planned for it or know that there has been a change. I build tracking software called Almstins to provide this convenience. If you have one wallet and buy a few times a year, a page and a spreadsheet may be all you need.' },
			],
		},
		{
			id: 'how-almstins-can-help',
			h2: 'How Almstins can help',
			blocks: [
				{ kind: 'p', md: 'Almstins has a lot of features to help you spot trouble before you send, and it\'s free for anyone with three wallets or fewer. For example, say you need to send a thousand dollars in crypto to a business or a friend. You\'re careful, so you send a small amount first to make sure it arrives. Ten minutes later, you go to send the rest and grab the last address in your history. You don\'t realize that someone saw the small send and sent you some fake coins from an address with the same first and last four or five characters. This is called address poisoning, and it happens all the time.' },
				{ kind: 'p', md: 'Almstins keeps the address you really paid in an address book. Before you send the rest, press **Sync addresses now** at the top of the Addresses page. If a look-alike has shown up in your history, Almstins shows it to you with a warning. Click on the correct address and you get a QR code to scan if you need it.' },
				{ kind: 'p', md: 'Almstins also pulls your transaction history, including Aave loans on Ethereum, Polygon and Avalanche, and puts it all in one place. You can see where your coins came from and which address they went to. You can add files from eight exchanges and apps, including Coinbase, Kraken and Crypto.com. You can also set email alerts for a price, the health of an Aave loan, or a liquidation.' },
				{ kind: 'p', md: 'Almstins warns you about approvals, too. When you use certain platforms, you sign a permission that lets their contract take tokens out of your wallet. Some approvals have a limit, and some don\'t. Legitimate businesses use them, including OpenSea and lending apps like Aave, and you may need one while you\'re doing business there. Others could be scams. Not all of them are visible, but Almstins looks for the ones that are on Ethereum, Polygon, Avalanche and Arbitrum, and shows you which to cancel first. Because you don\'t connect your wallet to Almstins, you cancel them at revoke.cash or etherscan.io. You sign in your own wallet and pay a small network fee.' },
				{ kind: 'p', md: 'You can sign up with only an email address and password, or use Google or GitHub. Then you add your public wallet addresses and CSV files. It never asks for your recovery phrase or private keys.' },
			],
		},
		{
			id: 'limitations',
			h2: 'Limitations',
			blocks: [
				{
					kind: 'ul',
					items: [
						'Almstins cannot move your coins or make trades. Without your keys, it would be impossible.',
						'Almstins cannot stop a payment. It only warns.',
						'Almstins cannot connect to MetaMask or any other wallet. It only needs the public address.',
						'Almstins cannot work out your cost separately for each wallet yet.',
						'Almstins cannot leak data that it doesn\'t collect. Nobody is immune to a data leak or a hack, so I chose not to ask for your name, your keys or your exchange passwords. It does store your email address and the wallet addresses you add, and the [privacy policy](/privacy) lists the rest. Give us only what you want us to track.',
					],
				},
				{ kind: 'p', md: 'Want to know more about what Almstins offers? Go to [almstins.com/learn](/learn). Check out our prices at [almstins.com/prices](/prices).' },
			],
		},
		{
			id: 'common-questions',
			h2: 'Common questions',
			blocks: [
				{
					kind: 'faq',
					items: [
						{ q: 'Should I list a wallet that\'s empty?', a: 'Yes. It may be the link between a purchase and the coins you hold now.' },
						{ q: 'Is moving crypto between my own wallets taxable?', a: 'In the United States, generally no, although paying the transfer fee in crypto can be. Keep records that link the coins to what you paid and when you bought them.' },
						{ q: 'Should my recovery phrase go on the list?', a: 'No. Anyone who has those words can take everything in the wallet.' },
						{ q: 'Do I need software to do this?', a: 'Not always. If you have one wallet and buy a few times a year, a page and a spreadsheet may be enough.' },
					],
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
						'Security.org: [2026 cryptocurrency report](https://www.security.org/digital-security/cryptocurrency-annual-consumer-report/)',
						'IRS: [Frequently asked questions on digital asset transactions](https://www.irs.gov/individuals/international-taxpayers/frequently-asked-questions-on-digital-asset-transactions) and [Revenue Procedure 2024-28](https://www.irs.gov/pub/irs-drop/rp-24-28.pdf)',
						'Circle, on Poloniex closing to U.S. customers in 2019: [Trading for US Poloniex customers has ended](https://www.circle.com/blog/trading-for-us-poloniex-customers-has-ended)',
					],
				},
			],
		},
	],
};
