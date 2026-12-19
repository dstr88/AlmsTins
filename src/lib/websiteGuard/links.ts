/**
 * The links in the website emails (pure). A link carries a random token and the database only its
 * SHA-256; the one exception is the "stop these emails" link, which has to work in every email ever
 * sent and can do nothing but stop them.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { Lang } from '@/lib/i18n/locale';

export const LINK_PAGE = '/verify/website';
/** A request keeps its newest links; older ones are from emails sent again. */
export const MAX_LINKS = 8;

const TOKEN = /^[A-Za-z0-9_-]{43}$/;
export const isToken = (v: string | null | undefined): v is string => !!v && TOKEN.test(v);
export const newToken = (): string => randomBytes(32).toString('base64url');
export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

/** `t`: accept or confirm. `s`: stop the emails. */
export const linkUrl = (appBase: string, param: 't' | 's', token: string, lang: Lang): string =>
  `${appBase}${LINK_PAGE}?${param}=${token}&lang=${lang}`;
