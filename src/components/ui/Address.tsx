/**
 * An address on a screen (Area 4): shortened per D4 (`0x1234ab…89abcd`, src/lib/addressDisplay.ts),
 * linked to its chain's block explorer when there is a safe link (src/lib/explorerLinks.ts), with a
 * copy button that copies it whole.
 *
 * Pass `short={false}` wherever someone might send money to the address (a payment or receiving
 * address, next to a QR code): there it is shown whole, wrapping as it must, never cut. The whole
 * address is also the hover text of a shortened one.
 *
 * With `book`, the address opens its entry in the Address Book instead, and the explorer moves to a
 * small arrow beside it: the choice wherever the address comes from the user's own records.
 *
 * Server-rendered Astro pages use <AddressText> (src/components/ui/AddressText.astro) instead.
 */
import type { CSSProperties } from 'react';
import { shortenAddress } from '@/lib/addressDisplay';
import { explorerAddressUrl, explorerTxUrl } from '@/lib/explorerLinks';
import type { Lang } from '@/lib/i18n/locale';
import { getAddressBookLink } from '@/i18n/components/addressBookLink';
import { getClientLang } from '@/lib/i18n/clientLang';
import { addressBookHref } from '@/lib/addressLabels/addressLink';
import { AddressBookLink } from './AddressBookLink';
import { CopyButton } from './CopyButton';

export interface AddressProps {
  value: string;
  /** The chain, for the explorer link. With no chain (or no safe link) the text is plain. */
  chain?: string | null;
  /** Shortened (the default) or whole. Whole wherever someone might send money to it. */
  short?: boolean;
  /** A copy button after it (default true). */
  copy?: boolean;
  /** Link to the explorer when there is a safe link (default true). */
  link?: boolean;
  /** Open the address's entry in the Address Book; the explorer becomes the arrow after it (default false). */
  book?: boolean;
  /** An address (the default) or a transaction hash: picks the explorer page and the button's name. */
  kind?: 'address' | 'tx';
  lang?: Lang;
  /** Style of the text. Its color applies to the link; text that is not a link is muted. */
  style?: CSSProperties;
  /** Style of the copy button (merged over the icon's own). */
  copyStyle?: CSSProperties;
  /** Style of the text when it is not a link, over the muted color. */
  plainStyle?: CSSProperties;
}

const MONO: CSSProperties = { fontFamily: 'monospace' };

export function Address({
  value,
  chain,
  short = true,
  copy = true,
  link = true,
  book = false,
  kind = 'address',
  lang,
  style,
  copyStyle,
  plainStyle,
}: AddressProps) {
  const text = short ? shortenAddress(value) : value;
  const url = link ? (kind === 'tx' ? explorerTxUrl(chain, value) : explorerAddressUrl(chain, value)) : null;
  const base: CSSProperties = { ...MONO, ...(short ? null : { overflowWrap: 'anywhere' }), ...style };
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', minWidth: 0, maxWidth: '100%' }}>
      {book && kind === 'address' && addressBookHref(value) ? (
        <>
          <AddressBookLink address={value} lang={lang} style={{ color: 'var(--accent)', ...base }}>{text}</AddressBookLink>
          {url && (
            <a className="abl-explorer" href={url} target="_blank" rel="noopener noreferrer" aria-label={getAddressBookLink(lang ?? getClientLang()).explorer(shortenAddress(value))}>
              ↗
            </a>
          )}
        </>
      ) : url ? (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          title={short ? value : undefined}
          style={{ color: 'var(--accent)', textDecoration: 'none', ...base }}
        >
          {text} ↗
        </a>
      ) : (
        <span title={short ? value : undefined} style={{ ...base, color: 'var(--text-muted)', ...plainStyle }}>
          {text}
        </span>
      )}
      {copy && <CopyButton value={value} kind={kind === 'tx' ? 'value' : 'address'} variant="icon" lang={lang} style={copyStyle} />}
    </span>
  );
}

export default Address;
