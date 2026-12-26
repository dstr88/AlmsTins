/**
 * Blog article: Is That Call Really From Coinbase? How to Check (2026).
 * Public at /blog/is-that-call-really-from-coinbase-2026. Tag: checker.
 *
 * Generated from the draft and checked by hand; edit it here from now on. The news facts come from
 * the sources listed at the end. What Coinbase says it never does, and the lock and support steps,
 * are its help assistant's answers from the review date. Published here only, not on LinkedIn.
 * Rendered by BlogArticlePage.astro.
 */
import type { BlogArticle } from './types';

export const isThatCallFromCoinbase: BlogArticle = {
	slug: 'is-that-call-really-from-coinbase-2026',
	meta: {
		title: 'Is That Call Really From Coinbase? How to Check (2026)',
		description: 'How to tell a fake Coinbase support call from a real one, what Coinbase says it will never ask for, and what to do if you already gave a caller something.',
	},
	h1: 'Is That Call Really From Coinbase? How to Check (2026)',
	author: 'Donnie Starkey',
	published: '2026-12-26',
	reviewed: '2026-12-26',
	tags: ['checker'],
	intro: [
		{ kind: 'p', md: 'If someone calls, texts or emails you out of the blue and says they\'re from Coinbase, assume it isn\'t Coinbase until you\'ve checked for yourself. Hang up. Open the Coinbase app, or type coinbase.com into your browser, and look at your account there. If the caller asked for a password, a code or a recovery phrase, or told you to move your crypto, it was a scam.' },
		{ kind: 'p', md: 'Coinbase is in the news this week, which gives scammers a believable reason to call. Here\'s what happened, how the scam works, and what to do if you\'ve already answered.' },
	],
	sections: [
		{
			id: 'what-happened-at-coinbase-in-december-2026',
			h2: 'What happened at Coinbase in December 2026',
			blocks: [
				{ kind: 'p', md: 'There are two separate stories, and it\'s easy to mix them up.' },
				{ kind: 'p', md: '**The Christmas Day bug.** On December 25, Coinbase said someone had used a bug in how it processes deposits to take "a small amount" of the company\'s own cash. It said the bug was patched and customer funds weren\'t affected. Coinbase hasn\'t given a dollar figure. People who track the blockchain have estimated $80 million to $86 million.' },
				{ kind: 'p', md: '**The ID breach.** AU10TIX, a company that checked customers\' IDs for Coinbase, found on November 25 that someone had gotten into its systems. The records included names, dates of birth, government ID numbers, and links to images of IDs and verification photos. Coinbase says a small group of its customers was affected. It found no evidence that passwords, Social Security numbers, or card and bank details were taken, and it knew of no misuse so far.' },
				{ kind: 'p', md: 'Coinbase warned those customers that the data could be used to impersonate them. It could also help a caller sound convincing. Someone who already knows your full name, birthday and ID number is much easier to believe.' },
				{ kind: 'p', md: 'As of December 26, I haven\'t found a report of a scam that uses either story. The method is already well known, though.' },
			],
		},
		{
			id: 'how-the-fake-support-call-works',
			h2: 'How the fake support call works',
			blocks: [
				{ kind: 'p', md: 'On December 3, federal prosecutors in New York announced charges against a man they say led a scheme that stole at least $6 million in crypto from more than 50 Coinbase customers. He\'s presumed innocent, and what follows is what the indictment alleges.' },
				{
					kind: 'ol',
					items: [
						'**The alarm.** Customers got an email, a text or an automated call saying their account had been compromised or was being targeted.',
						'**The helper.** Someone posing as Coinbase support got in touch and said they had to act right away to protect their money.',
						'**The "fix."** Some were told to transfer their crypto to a secure wallet, which the group controlled. Others were sent to a fake Coinbase website and told to enter their recovery phrase, Coinbase login or other personal information.',
					],
				},
				{ kind: 'p', md: 'Either way, the crypto was gone. According to the Federal Trade Commission, crypto payments typically can\'t be reversed.' },
			],
		},
		{
			id: 'what-the-caller-says-and-what-it-tells-you',
			h2: 'What the caller says, and what it tells you',
			blocks: [
				{
					kind: 'table',
					head: ['What you hear', 'What to know'],
					rows: [
						['"Your account is under attack."', 'It might even be true. Check it in the app, without the caller\'s help.'],
						['"I can confirm your birthday and ID number."', 'That proves they have your data. It doesn\'t prove who they are.'],
						['"Look at your caller ID. It\'s our number."', 'Coinbase warns that scammers can fake a real phone number.'],
						['"Read me the code we just sent you."', 'Coinbase says it never asks for your two-factor code. The caller may be trying to sign in as you.'],
						['"Move your crypto to this safe wallet."', 'Coinbase says it never asks you to move assets to a new address, account, vault or wallet.'],
						['"Install this so I can help you."', 'Coinbase says its agents never ask you to install software and never control your device remotely.'],
					],
				},
			],
		},
		{
			id: 'how-to-check-step-by-step',
			h2: 'How to check, step by step',
			blocks: [
				{
					kind: 'ol',
					items: [
						'**End the call.** You don\'t need a reason, and you don\'t owe the caller politeness. A real problem will still be there in five minutes.',
						'**Go to Coinbase yourself.** Open the app you already have, or type coinbase.com. Don\'t use a link, phone number or QR code from the message, and don\'t search for a support number, because scammers buy ads and put up fake pages.',
						'**Look at your account.** Check the recent activity and the devices that are signed in.',
						'**If something looks wrong, lock the account.** In the app, go to Menu, then Account & settings, then Security, then Lock Account. In a browser, sign in at coinbase.com, choose Security, then Lock Account. That signs you out everywhere and pauses trading, transfers and account changes until you unlock it.',
						'**If you want to talk to someone, start the call from Coinbase.** In the app, tap your profile icon and look for Get Support or Help, then the phone option. Now you know who you\'re talking to, because you started the conversation.',
					],
				},
			],
		},
		{
			id: 'if-the-message-has-a-link-or-a-wallet-address-in-it',
			h2: 'If the message has a link or a wallet address in it',
			blocks: [
				{ kind: 'p', md: 'Don\'t open it. Copy it and compare it with known scam reports first.' },
				{ kind: 'p', md: 'I build Almstins, and its [Wallet Checker](/wallet-checker) does this for free, with no login. Paste in a website and it asks up to seven security databases whether anyone has reported it. Paste in an Ethereum-type wallet address and it looks for scam reports and U.S. sanctions. Bitcoin, Solana, Litecoin and Tron addresses get the sanctions check, but not the main scam check.' },
				{ kind: 'p', md: 'A warning is a good reason to stop. A clean result isn\'t a reason to go ahead, because a scam site that went up this morning may not be on any list yet. The checker also can\'t tell you who\'s on the phone. If a stranger told you to send crypto somewhere, the answer is no, whatever the checker says.' },
			],
		},
		{
			id: 'if-you-already-gave-them-something',
			h2: 'If you already gave them something',
			blocks: [
				{ kind: 'p', md: 'Don\'t be embarrassed, and don\'t wait. What to do first depends on what they have.' },
				{ kind: 'h3', text: 'Your password or a two-factor code' },
				{ kind: 'p', md: 'Lock your Coinbase account now. If you can\'t sign in, type help.coinbase.com into your browser and search for "Lock or unlock your compromised account." Then change your Coinbase password and the password on your email account, since anyone in your email can reset the others.' },
				{ kind: 'h3', text: 'Your recovery phrase' },
				{ kind: 'p', md: 'A recovery phrase opens a wallet you control yourself, such as a hardware wallet or a wallet app. Changing a password won\'t help, because the phrase is the key. Treat that wallet as lost. If anything is still in it, create a new wallet yourself, with a new phrase, and move what\'s left there. Don\'t let anyone walk you through it over the phone.' },
				{ kind: 'h3', text: 'Crypto you already sent' },
				{ kind: 'p', md: 'Save everything: the wallet address, the transaction ID, the messages, the phone number and the times. Report it to Coinbase, to the FBI at ic3.gov, and to the FTC at ReportFraud.ftc.gov. Do it the same day if you can.' },
				{ kind: 'h3', text: 'Remote access to your computer' },
				{ kind: 'p', md: 'Disconnect it from the internet. Use a different device to lock your account and change your passwords, then have someone you trust look at the computer before you use it for money again.' },
			],
		},
		{
			id: 'watch-for-the-second-call',
			h2: 'Watch for the second call',
			blocks: [
				{ kind: 'p', md: 'People who lose crypto often hear from someone who promises to get it back for a fee. That\'s usually another scam. The FBI\'s Internet Crime Complaint Center says it doesn\'t work with law firms or crypto services to recover lost funds, and that it will never contact you directly for information or money.' },
			],
		},
		{
			id: 'common-questions',
			h2: 'Common questions',
			blocks: [
				{
					kind: 'faq',
					items: [
						{
							q: 'Does Coinbase ever call customers?',
							a: 'Coinbase says it will never call to ask for your login, two-factor code or recovery phrase, and will never call or text to tell you to move your money. It also says it won\'t ask you to contact an unknown number. It does offer phone support, so you might speak to someone after you\'ve asked for help. If you didn\'t ask, hang up and check in the app.',
						},
						{
							q: 'Did the Christmas Day bug affect my account?',
							a: 'Coinbase says no customer funds were affected. You don\'t need to move your crypto, "verify" anything or claim a refund because of it. Anyone who says you do is a stranger with a story.',
						},
						{
							q: 'How do I know whether my ID was in the AU10TIX breach?',
							a: 'Coinbase sent letters to the customers affected. In the U.S., the letter offers free credit monitoring through a company called IDX, with enrollment open until March 18, 2027. If you get an email about it, don\'t use its links. Sign in to Coinbase yourself and ask support.',
						},
						{
							q: 'Is a text with a Coinbase code a scam?',
							a: 'A code you asked for is normal. A code you didn\'t ask for may mean someone else has your password and is trying to get in. Don\'t share it with anyone. Open the app yourself and change your password.',
						},
						{
							q: 'Does this apply to other exchanges and banks?',
							a: 'Yes. The company name changes, but the check stays the same: end the call, and contact the company using the app or a website address you type yourself.',
						},
					],
				},
			],
		},
		{
			id: 'tell-one-person-today',
			h2: 'Tell one person today',
			blocks: [
				{ kind: 'p', md: 'These calls work because they come when you\'re busy and they sound urgent. If someone in your family has crypto, tell them now, before the phone rings: hang up, and open the app yourself.' },
			],
		},
		{
			id: 'sources',
			h2: 'Sources',
			blocks: [
				{
					kind: 'ul',
					items: [
						'CoinDesk, December 25, 2026: [Coinbase exploited for more than $80 million through deposit-processing bug](https://www.coindesk.com/business/2026/12/25/coinbase-exploited-for-usd80-million)',
						'Malwarebytes, December 22, 2026: [Coinbase customers\' stolen ID details could fuel identity fraud](https://www.malwarebytes.com/blog/data-breaches/2026/12/coinbase-customers-stolen-id-details-could-fuel-identity-fraud)',
						'U.S. Attorney\'s Office, Southern District of New York, December 3, 2026: [Cybercriminal Charged With Theft Of Cryptocurrency Through Spoofing Of Coinbase Security Procedures](https://www.justice.gov/usao-sdny/pr/cybercriminal-charged-theft-cryptocurrency-through-spoofing-coinbase-security)',
						'Coinbase Help: [Phishing](https://help.coinbase.com/coinbase/privacy-and-security/avoiding-phishing-and-scams/what-is-phishing), [Coinbase email addresses](https://help.coinbase.com/en/coinbase/privacy-and-security/other/is-this-email-really-from-coinbase) and [Lock or unlock your compromised account](https://help.coinbase.com/en/coinbase/privacy-and-security/account-compromised/my-account-was-compromised). Coinbase\'s help assistant gave the current wording and menu steps on December 26, 2026',
						'Coinbase blog: [Hang up the Phone - Stop Social Engineering Scams](https://www.coinbase.com/blog/hang-up-the-phone-stop-social-engineering-scams)',
						'Federal Trade Commission: [What To Know About Cryptocurrency and Scams](https://consumer.ftc.gov/articles/what-know-about-cryptocurrency-and-scams)',
						'FBI Internet Crime Complaint Center: [ic3.gov](https://www.ic3.gov)',
					],
				},
			],
		},
	],
};
