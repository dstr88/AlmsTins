// Aave liquidation notice email — EN · ES · FR.
//
// Sent by the liquidation sync (src/lib/aave/syncAaveLiquidations.ts) when it writes a new
// liquidation of the last few days to an account's records. Each event is named: the chain, the
// collateral seized with its value at the time, the debt it repaid and the penalty. The email
// says what was seized and what it was worth; Almstins is not tax software, so it never calls
// the event a disposal or a taxable event (tests/tax/aaveLiquidationNoteCopy.test.ts pins this).
// No em dashes. Bodies use template literals (backticks), so apostrophes are safe.
// Tickers, chain/protocol names, tx hashes, $ amounts, and URLs are never translated.

import type { Lang } from '@/lib/i18n/locale';
import { formatUsd } from '@/lib/format';

export interface RenderedEmail {
  subject: string;
  text: string;
}

/** One liquidation as the notice needs it. Figures are numbers; the template formats them. */
export interface LiquidationNoticeEvent {
  timestamp: string;
  chain: string;
  collateralAmount: number;
  collateralSymbol: string;
  collateralUsd: number;
  debtSymbol: string;
  debtUsd: number;
  penaltyUsd: number;
  blockExplorerUrl?: string;
}

export interface LiquidationAlertLocale {
  lang: Lang;
  render: (a: {
    address: string;
    events: LiquidationNoticeEvent[];
    appBase: string;
  }) => RenderedEmail;
}

const usd = (n: number) => formatUsd(n);
const qty = (n: number) => {
  const fixed = n.toFixed(6);
  return fixed.includes('.') ? fixed.replace(/0+$/, '').replace(/\.$/, '') : fixed;
};
const day = (iso: string) => (Number.isNaN(Date.parse(iso)) ? iso : new Date(iso).toISOString().slice(0, 10));
const chainName = (chain: string) => chain.charAt(0).toUpperCase() + chain.slice(1);

export const en: LiquidationAlertLocale = {
  lang: 'en',
  render: ({ address, events, appBase }) => ({
    subject: events.length === 1 ? `Aave liquidation recorded` : `${events.length} Aave liquidations recorded`,
    text: [
      `Aave liquidated part of your collateral.`,
      ``,
      `Wallet: ${address}`,
      ``,
      ...events.flatMap((e) => [
        `${day(e.timestamp)}, ${chainName(e.chain)}: ${qty(e.collateralAmount)} ${e.collateralSymbol} seized, worth about ${usd(e.collateralUsd)} at the time. It repaid ${usd(e.debtUsd)} of your ${e.debtSymbol} debt. Liquidation penalty: ${usd(e.penaltyUsd)}.`,
        ...(e.blockExplorerUrl ? [`Transaction: ${e.blockExplorerUrl}`] : []),
        ``,
      ]),
      `Each event is in your Almstins records, with the collateral seized and its value at the time.`,
      ``,
      `Your records:`,
      `${appBase}/dashboard/research`,
    ].join('\n'),
  }),
};

export const es: LiquidationAlertLocale = {
  lang: 'es',
  render: ({ address, events, appBase }) => ({
    subject: events.length === 1 ? `Liquidación de Aave registrada` : `${events.length} liquidaciones de Aave registradas`,
    text: [
      `Aave liquidó parte de tu colateral.`,
      ``,
      `Billetera: ${address}`,
      ``,
      ...events.flatMap((e) => [
        `${day(e.timestamp)}, ${chainName(e.chain)}: ${qty(e.collateralAmount)} ${e.collateralSymbol} incautados, con un valor aproximado de ${usd(e.collateralUsd)} en ese momento. Pagó ${usd(e.debtUsd)} de tu deuda en ${e.debtSymbol}. Penalización por liquidación: ${usd(e.penaltyUsd)}.`,
        ...(e.blockExplorerUrl ? [`Transacción: ${e.blockExplorerUrl}`] : []),
        ``,
      ]),
      `Cada evento está en tus registros de Almstins, con el colateral incautado y su valor en ese momento.`,
      ``,
      `Tus registros:`,
      `${appBase}/dashboard/research`,
    ].join('\n'),
  }),
};

export const fr: LiquidationAlertLocale = {
  lang: 'fr',
  render: ({ address, events, appBase }) => ({
    subject: events.length === 1 ? `Liquidation Aave enregistrée` : `${events.length} liquidations Aave enregistrées`,
    text: [
      `Aave a liquidé une partie de votre collatéral.`,
      ``,
      `Portefeuille : ${address}`,
      ``,
      ...events.flatMap((e) => [
        `${day(e.timestamp)}, ${chainName(e.chain)} : ${qty(e.collateralAmount)} ${e.collateralSymbol} saisis, d'une valeur d'environ ${usd(e.collateralUsd)} à ce moment-là. Cela a remboursé ${usd(e.debtUsd)} de votre dette en ${e.debtSymbol}. Pénalité de liquidation : ${usd(e.penaltyUsd)}.`,
        ...(e.blockExplorerUrl ? [`Transaction : ${e.blockExplorerUrl}`] : []),
        ``,
      ]),
      `Chaque événement figure dans vos registres Almstins, avec le collatéral saisi et sa valeur à ce moment-là.`,
      ``,
      `Vos registres :`,
      `${appBase}/dashboard/research`,
    ].join('\n'),
  }),
};

const MAP: Record<Lang, LiquidationAlertLocale> = { en, es, fr };

export function getLiquidationAlert(lang: Lang): LiquidationAlertLocale {
  return MAP[lang] ?? en;
}

/** The version each sent notice is recorded under (account_messages); moves with the wording, pinned in tests/messages/emailTemplateVersions.test.ts. */
export const LIQUIDATION_ALERT_TEMPLATE_VERSION = 'liquidation-alert/1';
