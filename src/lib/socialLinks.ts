/**
 * Donnie's and Almstins' public profiles, in one place. The footer's founder card (Welcome.astro)
 * and the blog byline (BlogArticlePage.astro) link to them. Change one only with an address Donnie
 * gives: a near-miss handle can belong to someone else.
 */
export const SOCIAL_LINKS = {
	medium: 'https://medium.com/@donnie.starkey',
	linkedin: 'https://www.linkedin.com/in/donnie-starkey-52a21b27',
	x: 'https://x.com/Almstin4Crypto',
	telegram: 'https://t.me/devdonnie',
} as const;

/** The X handle as shown to readers. No "s" before the 4. */
export const X_HANDLE = '@Almstin4Crypto';
