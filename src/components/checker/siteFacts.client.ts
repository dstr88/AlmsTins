/** Fills <SiteFacts> (SiteFacts.astro) from a /api/dapp-check reply. */
import { regulatorNote, regulatorSearchUrl, siteAgeText } from '@/i18n/components/siteFacts';
import { readSiteAge } from '@/lib/siteAge/rules';

export function showSiteFacts(data: { site?: unknown; domain?: unknown; age?: unknown }): void {
  const box = document.getElementById('dapp-site-facts');
  const link = document.getElementById('dapp-regulator-link') as HTMLAnchorElement | null;
  if (!box || !link) return;
  const lang = box.dataset.lang ?? 'en';
  const age = readSiteAge(data.age);
  const site = String(data.site ?? data.domain ?? '');
  box.classList.toggle('site-facts--new', age.status === 'known' && age.isNew);
  document.getElementById('dapp-site-age')!.textContent = siteAgeText(age, lang);
  link.href = regulatorSearchUrl(site);
  document.getElementById('dapp-regulator-note')!.textContent = regulatorNote(site, lang);
}
