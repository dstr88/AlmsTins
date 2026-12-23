/**
 * Which copy of the site this is: the live site (almstins.com) or the test copy
 * (staging.almstins.com, Dec 12, 2026). Set by SITE_MODE on the server; anything other than
 * "staging" is the live site, so the live service needs no new setting.
 *
 * The test copy runs Stripe in test mode: its checkouts take Stripe's test cards and move no
 * money. Each copy refuses the other's kind of Stripe key, so a key pasted into the wrong service
 * stops billing with an error instead of charging a real card on the test copy, or taking test
 * cards on the live site. Runbook: docs/staging-runbook.md.
 */
export type SiteMode = 'live' | 'staging';

type Env = Record<string, string | undefined>;

export function siteMode(env: Env = process.env): SiteMode {
  return env.SITE_MODE?.trim().toLowerCase() === 'staging' ? 'staging' : 'live';
}

export const isStaging = (env: Env = process.env) => siteMode(env) === 'staging';

/** The mode a Stripe secret or restricted key belongs to, from its prefix; null when unset or unknown. */
export function stripeKeyMode(key: string | undefined): 'live' | 'test' | null {
  const k = key?.trim() ?? '';
  if (/^(sk|rk)_live_/.test(k)) return 'live';
  if (/^(sk|rk)_test_/.test(k)) return 'test';
  return null;
}

/**
 * Why billing must not run with this key on this copy of the site, or null when it may.
 * A missing or unrecognised key is left to Stripe's own error.
 */
export function stripeModeProblem(env: Env = process.env): string | null {
  const mode = stripeKeyMode(env.STRIPE_SECRET_KEY);
  if (mode === null) return null;
  const site = siteMode(env);
  if (site === 'staging' && mode === 'live') return 'The test site has a live Stripe key: billing is stopped so no real card is charged.';
  if (site === 'live' && mode === 'test') return 'The live site has a Stripe test key: billing is stopped so no test card is taken as payment.';
  return null;
}

/** The strip at the top of every page on the test copy. Styled by public/staging-banner.css. */
export const STAGING_BANNER_TEXT = 'Test site. Stripe test mode: no real charges.';

const STAGING_HEAD = '<link rel="stylesheet" href="/staging-banner.css" />';
const STAGING_BANNER = `<div class="staging-banner" role="status">${STAGING_BANNER_TEXT}</div>`;

/**
 * A page of the test copy with the banner added: its stylesheet before </head> and the strip
 * right after <body>. A page without a body tag comes back unchanged.
 */
export function markStagingHtml(html: string): string {
  const body = /<body\b[^>]*>/i.exec(html);
  if (!body) return html;
  const at = body.index + body[0].length;
  const marked = html.slice(0, at) + STAGING_BANNER + html.slice(at);
  return /<\/head>/i.test(marked) ? marked.replace(/<\/head>/i, `${STAGING_HEAD}</head>`) : marked;
}
