// EIP-7702 delegation in the public wallet checker: user-facing strings (EN · ES · FR).
//
// The notice above the result (src/components/CheckerDelegation.tsx) and the lines in the Activity
// tab (src/components/WalletActivityPanel.tsx). Read by src/lib/evmActivity.ts from the address's
// code on Ethereum, Polygon, Arbitrum and Avalanche; rule in src/lib/evm/delegation.ts.
//
// A delegation is a fact about the address, never part of the verdict. Nothing here calls an
// address, a contract or a delegation safe, and "no report" is never an all-clear
// (tests/walletChecker/checkerDelegation.test.ts). A chain that was not read is said so, never
// shown as "none". No em dashes. Crypto words (EIP-7702) stay English. ES/FR first-pass.

import type { Lang } from '@/lib/i18n/locale';

export interface CheckerDelegationLocale {
	/** The notice's headline. */
	title: string;
	/** What it means, for someone about to send here. `chains`: "Ethereum" or "Ethereum, Polygon". */
	body: (chains: string) => string;
	/** For someone checking their own address. */
	own: string;
	/** One delegation: the chain it is on, then the contract. */
	onChain: (chain: string) => string;
	contractLabel: string;
	viewOn: (explorer: string) => string;
	flagged: (hits: string) => string;
	noReport: string;
	notFullyChecked: string;
	/** It is a fact, apart from the result. */
	fact: string;
	panelHeading: string;
	panelFound: (chain: string, contract: string) => string;
	panelNone: (chains: string) => string;
	panelUnread: (chains: string) => string;
	panelNote: string;
}

const en: CheckerDelegationLocale = {
	title: 'This address runs a contract’s code',
	body: (chains) =>
		`On ${chains}, this address has an EIP-7702 delegation: a call or payment to it runs the code of the contract below. What happens to money sent here depends on that contract.`,
	own: 'If this is your own address and you didn’t set this up, your key may be exposed.',
	onChain: (chain) => `On ${chain}`,
	contractLabel: 'Contract',
	viewOn: (x) => `See it on ${x}`,
	flagged: (hits) => `The checker’s sources flag this contract: ${hits}.`,
	noReport: 'The checker’s sources have no report on this contract. No report is not an all-clear.',
	notFullyChecked: 'The checker’s sources couldn’t all be reached for this contract.',
	fact: 'This is a fact read from public chain data. It is not part of the result below.',
	panelHeading: 'Delegation (EIP-7702)',
	panelFound: (chain, contract) => `${chain}: runs the code of ${contract}`,
	panelNone: (chains) => `No delegation found on ${chains}. Other networks are not read.`,
	panelUnread: (chains) => `Delegation could not be read right now: ${chains}`,
	panelNote: 'A delegated address runs a contract’s code. A delegation that was signed but not yet submitted is not on the chain, so no tool can see it.',
};

const es: CheckerDelegationLocale = {
	title: 'Esta dirección ejecuta el código de un contrato',
	body: (chains) =>
		`En ${chains}, esta dirección tiene una delegación EIP-7702: una llamada o un pago hacia ella ejecuta el código del contrato de abajo. Lo que ocurra con el dinero enviado aquí depende de ese contrato.`,
	own: 'Si esta es tu propia dirección y no configuraste esto, tu clave puede estar expuesta.',
	onChain: (chain) => `En ${chain}`,
	contractLabel: 'Contrato',
	viewOn: (x) => `Verlo en ${x}`,
	flagged: (hits) => `Las fuentes del verificador señalan este contrato: ${hits}.`,
	noReport: 'Las fuentes del verificador no tienen reportes sobre este contrato. Que no haya reportes no es un visto bueno.',
	notFullyChecked: 'No se pudo consultar todas las fuentes del verificador para este contrato.',
	fact: 'Es un dato leído de la cadena pública. No forma parte del resultado de abajo.',
	panelHeading: 'Delegación (EIP-7702)',
	panelFound: (chain, contract) => `${chain}: ejecuta el código de ${contract}`,
	panelNone: (chains) => `No se encontró ninguna delegación en ${chains}. Las demás redes no se leen.`,
	panelUnread: (chains) => `La delegación no se pudo leer por ahora: ${chains}`,
	panelNote: 'Una dirección delegada ejecuta el código de un contrato. Una delegación firmada pero aún no enviada no está en la cadena, así que ninguna herramienta puede verla.',
};

const fr: CheckerDelegationLocale = {
	title: 'Cette adresse exécute le code d’un contrat',
	body: (chains) =>
		`Sur ${chains}, cette adresse a une délégation EIP-7702 : un appel ou un paiement vers elle exécute le code du contrat ci-dessous. Ce qu’il advient de l’argent envoyé ici dépend de ce contrat.`,
	own: 'Si c’est votre propre adresse et que vous n’avez pas mis cela en place, votre clé est peut-être exposée.',
	onChain: (chain) => `Sur ${chain}`,
	contractLabel: 'Contrat',
	viewOn: (x) => `Le voir sur ${x}`,
	flagged: (hits) => `Les sources du vérificateur signalent ce contrat : ${hits}.`,
	noReport: 'Les sources du vérificateur n’ont aucun signalement sur ce contrat. L’absence de signalement n’est pas un feu vert.',
	notFullyChecked: 'Les sources du vérificateur n’ont pas toutes pu être consultées pour ce contrat.',
	fact: 'C’est un fait lu dans les données publiques de la chaîne. Il ne fait pas partie du résultat ci-dessous.',
	panelHeading: 'Délégation (EIP-7702)',
	panelFound: (chain, contract) => `${chain} : exécute le code de ${contract}`,
	panelNone: (chains) => `Aucune délégation trouvée sur ${chains}. Les autres réseaux ne sont pas lus.`,
	panelUnread: (chains) => `Délégation illisible pour le moment : ${chains}`,
	panelNote: 'Une adresse déléguée exécute le code d’un contrat. Une délégation signée mais pas encore soumise n’est pas sur la chaîne : aucun outil ne peut la voir.',
};

const MAP: Record<Lang, CheckerDelegationLocale> = { en, es, fr };

export function getCheckerDelegation(lang: Lang): CheckerDelegationLocale {
	return MAP[lang] ?? en;
}

export const checkerDelegationLocales = { en, es, fr };
