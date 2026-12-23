/**
 * The plan page's buttons (PlanPage.astro): the Monthly/Yearly switch, and each plan's button,
 * which starts a checkout on the product's own route or opens its Stripe billing page. A failure
 * is said on the page, never in a browser alert.
 */
import { goToStripe } from '@/lib/billing/goToStripe';

export function mountPlanPage(root: HTMLElement): void {
  const d = root.dataset;
  const note = root.querySelector<HTMLElement>('[data-plan-note]');
  const say = (msg: string) => {
    if (!note) return;
    note.textContent = msg;
    note.hidden = false;
  };

  let yearly = false;
  const toggle = root.querySelector<HTMLButtonElement>('[data-plan-interval]');
  toggle?.addEventListener('click', () => {
    yearly = !yearly;
    const key = yearly ? 'yearly' : 'monthly';
    root.querySelectorAll<HTMLElement>('.plan-card__amount, .plan-card__per').forEach((el) => {
      el.textContent = el.dataset[key] ?? el.textContent;
    });
    toggle.setAttribute('aria-pressed', String(yearly));
    toggle.classList.toggle('is-yearly', yearly);
  });

  const go = async (btn: HTMLButtonElement, busy: string, failed: string, run: () => Promise<boolean>) => {
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = busy;
    if (await run()) return;
    say(failed);
    btn.disabled = false;
    btn.textContent = label;
  };

  root.querySelectorAll<HTMLButtonElement>('[data-plan-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.planAction === 'portal') {
        void go(btn, d.redirecting ?? '', d.portalError ?? '', () => goToStripe(d.portal ?? ''));
        return;
      }
      const raw = yearly ? btn.dataset.yearly : btn.dataset.monthly;
      void go(btn, d.redirecting ?? '', d.checkoutError ?? '', async () => !!raw && goToStripe(d.checkout ?? '', JSON.parse(raw)));
    });
  });

  root.querySelector<HTMLButtonElement>('[data-plan-portal]')?.addEventListener('click', (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    void go(btn, d.openingPortal ?? '', d.portalError ?? '', () => goToStripe(d.portal ?? ''));
  });
}
