/**
 * The site's own address, for any link that leaves the site and must come back to it: Stripe's
 * checkout and billing-page return addresses, links in emails.
 *
 * Never new URL(request.url).origin. Behind Render's proxy that is the server's own address
 * (http://localhost:10000), so a buyer returning from Stripe landed on their own machine.
 *
 * AUTH_URL (https:// added when it has no scheme), else https://almstins.com. No trailing slash.
 */
export function siteOrigin(env: string | undefined = process.env.AUTH_URL): string {
  const raw = (env ?? '').trim();
  if (!raw) return 'https://almstins.com';
  return (/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).replace(/\/+$/, '');
}
