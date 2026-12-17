/**
 * Wraps an address, or the name of one, in a link to its entry in the Address Book
 * (/dashboard/wallets#address=…). Something that is not an on-chain address (an exchange account
 * id) has no entry window, so its text is left as it is.
 */
import type { CSSProperties, ReactNode } from 'react';
import { addressBookHref } from '@/lib/addressLabels/addressLink';
import { shortenAddress } from '@/lib/addressDisplay';
import { getAddressBookLink } from '@/i18n/components/addressBookLink';
import { getClientLang } from '@/lib/i18n/clientLang';
import type { Lang } from '@/lib/i18n/locale';
import './addressBookLink.css';

interface Props {
	address: string | null | undefined;
	children: ReactNode;
	lang?: Lang;
	style?: CSSProperties;
}

export function AddressBookLink({ address, children, lang, style }: Props) {
	const href = address ? addressBookHref(address) : null;
	if (!address || !href) return <>{children}</>;
	const t = getAddressBookLink(lang ?? getClientLang());
	return (
		<a className="abl" href={href} title={`${address}\n${t.open}`} aria-label={typeof children === 'string' && children !== address ? t.openAddress(children) : t.openAddress(shortenAddress(address))} style={style}>
			{children}
		</a>
	);
}
