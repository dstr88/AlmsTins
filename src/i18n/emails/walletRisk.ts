// Wallet security warning email (EN · ES · FR), sent by the hourly check
// (src/lib/walletRisks/server/check.ts) once for each red risk on a wallet that holds funds.
//
// Contract and token names come from the chain, where anyone can write anything into them, so the
// email names the contract by its address only. It links to Almstins and nowhere else. Never calls a
// wallet safe (tests/walletRisks/copy.test.ts). No em dashes.

import type { Lang } from '@/lib/i18n/locale';
import { formatUsd } from '@/lib/format';
import type { WalletRisk, WalletRiskView } from '@/lib/walletRisks/rules';
import { getWalletRisks } from '@/i18n/walletRisks';
import type { RenderedEmail } from './liquidationAlert';

export interface WalletRiskEmailLocale {
	lang: Lang;
	render: (a: { view: WalletRiskView; risks: readonly WalletRisk[]; appBase: string }) => RenderedEmail;
}

interface Words {
	subject: string;
	lead: (usd: string | null) => string;
	wallet: string;
	contract: string;
	fix: string;
	open: string;
	reads: string;
	off: string;
}

const WORDS: Record<Lang, Words> = {
	en: {
		subject: 'Security warning for one of your wallets',
		lead: (usd) => `Almstins found a security risk on one of your wallets${usd ? `. It held about ${usd} when its balance was last read` : ', and it holds coins'}.`,
		wallet: 'Wallet:',
		contract: 'Contract:',
		fix: 'What to do:',
		open: 'See the warning and the links to fix it:',
		reads: "Almstins only reads public data. It can't stop a transfer, and it never asks for your keys, your recovery words or a signature.",
		off: 'You get one email for each risk. To turn these emails off:',
	},
	es: {
		subject: 'Aviso de seguridad sobre una de tus wallets',
		lead: (usd) => `Almstins encontró un riesgo de seguridad en una de tus wallets${usd ? `. Tenía unos ${usd} en la última lectura de su saldo` : ', y tiene monedas'}.`,
		wallet: 'Wallet:',
		contract: 'Contrato:',
		fix: 'Qué hacer:',
		open: 'Ve el aviso y los enlaces para corregirlo:',
		reads: 'Almstins solo lee datos públicos. No puede detener una transferencia y nunca te pide tus claves, tus palabras de recuperación ni una firma.',
		off: 'Recibes un correo por cada riesgo. Para desactivar estos correos:',
	},
	fr: {
		subject: 'Avertissement de sécurité sur un de vos portefeuilles',
		lead: (usd) => `Almstins a trouvé un risque de sécurité sur un de vos portefeuilles${usd ? `. Il contenait environ ${usd} à la dernière lecture de son solde` : ', et il contient des fonds'}.`,
		wallet: 'Portefeuille :',
		contract: 'Contrat :',
		fix: 'Que faire :',
		open: "Voir l'avertissement et les liens pour corriger :",
		reads: "Almstins lit seulement des données publiques. Il ne peut pas arrêter un transfert et ne vous demande jamais vos clés, vos mots de récupération ni une signature.",
		off: 'Vous recevez un e-mail par risque. Pour désactiver ces e-mails :',
	},
};

const locale = (lang: Lang): WalletRiskEmailLocale => ({
	lang,
	render: ({ view, risks, appBase }) => {
		const w = WORDS[lang];
		const t = getWalletRisks(lang);
		const usd = view.fundsUsd && view.fundsUsd >= 1 ? formatUsd(view.fundsUsd) : null;
		return {
			subject: w.subject,
			text: [
				w.lead(usd),
				'',
				`${w.wallet} ${view.label ? `${view.label}, ${view.address}` : view.address}`,
				'',
				...risks.flatMap((r) => {
					const { what, fix } = t.risk(r, false);
					return [what, ...('contract' in r ? [`${w.contract} ${r.contract}`] : []), `${w.fix} ${fix}`, ''];
				}),
				w.open,
				`${appBase}/dashboard/wallets#wallet-${view.walletId}`,
				'',
				w.reads,
				'',
				w.off,
				`${appBase}/dashboard/alerts#wallet-warnings`,
			].join('\n'),
		};
	},
});

const MAP: Record<Lang, WalletRiskEmailLocale> = { en: locale('en'), es: locale('es'), fr: locale('fr') };
export const getWalletRiskEmail = (lang: Lang): WalletRiskEmailLocale => MAP[lang] ?? MAP.en;

/** The version each sent email is recorded under (account_messages); moves with the wording, pinned in tests/messages/emailTemplateVersions.test.ts. */
export const WALLET_RISK_EMAIL_TEMPLATE_VERSION = 'wallet-risk/1';
