/**
 * Where each product's Billing & Plan page is, so every Account menu's "Billing & Plan" link opens
 * the plan page of the product it is in. Each page is built on the one plan page component
 * (src/components/billing/PlanPage/PlanPage.astro). Stripe sends a buyer back to the same page.
 */
export type PlanProduct = 'tracker' | 'verify' | 'agentics' | 'receivables';

export const PLAN_PAGES: Record<PlanProduct, string> = {
  tracker: '/dashboard/billing',
  verify: '/dashboard/verify/billing',
  agentics: '/agentics/billing',
  receivables: '/receivables/billing',
};

/** The dashboard layout's product, from the page's path: the Verify dashboard is Verify's, the rest the tracker's. */
export function dashboardPlanPage(pathname: string): string {
  return pathname === '/dashboard/verify' || pathname.startsWith('/dashboard/verify/') ? PLAN_PAGES.verify : PLAN_PAGES.tracker;
}

/** "Ask by email" for a plan not sold online to this account. */
export function askByEmailHref(product: string): string {
  return `mailto:hello@almstins.com?subject=${encodeURIComponent(`Almstins ${product} plan`)}`;
}
