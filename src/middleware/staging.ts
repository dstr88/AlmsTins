/**
 * The test copy of the site (SITE_MODE=staging, src/lib/siteMode.ts) marks every response:
 * search engines are told not to index it, and every HTML page gets the test-site banner.
 * On the live site this does nothing.
 */
import { defineMiddleware } from 'astro/middleware';
import { isStaging, markStagingHtml } from '../lib/siteMode';

export async function markStagingResponse(response: Response): Promise<Response> {
  const headers = new Headers(response.headers);
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  const isHtml = (headers.get('content-type') ?? '').includes('text/html');
  if (!isHtml || !response.body) {
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
  headers.delete('content-length');
  const html = markStagingHtml(await response.text());
  return new Response(html, { status: response.status, statusText: response.statusText, headers });
}

export const stagingMarks = defineMiddleware(async (_context, next) => {
  const response = await next();
  return isStaging() ? markStagingResponse(response) : response;
});
