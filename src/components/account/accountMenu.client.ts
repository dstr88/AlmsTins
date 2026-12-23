// What the Account menu does in the browser (src/components/account/AccountMenu.astro): copy the
// account id, edit the alert email in place, delete the account, close when a click lands
// outside it, and keep the open card inside the window. The words come from the menu's own data attributes, in the page's language.
import { copyText } from '@/lib/clipboard';

const CHECK = '<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>';

// Copy the id. Bound to each button, so the click counts as the user's gesture (delegating from
// the document can lose it in strict Chrome contexts).
document.querySelectorAll<HTMLButtonElement>('.account-menu .copy-btn[data-copy]').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation(); // keep the menu open
    const value = btn.dataset.copy ?? '';
    if (!value) return;
    void copyText(value).then((ok) => {
      if (!ok) {
        // No clipboard API, or the browser refused: the older way still works on some pages.
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      const prev = btn.innerHTML;
      btn.classList.add('copied');
      btn.innerHTML = CHECK;
      setTimeout(() => { btn.classList.remove('copied'); btn.innerHTML = prev; }, 2000);
    });
  });
});

// Edit the alert email in place.
(() => {
  const editBtn = document.getElementById('alert-email-edit-btn') as HTMLButtonElement | null;
  const cancelBtn = document.getElementById('alert-email-cancel') as HTMLButtonElement | null;
  const form = document.getElementById('alert-email-form') as HTMLFormElement | null;
  const display = document.getElementById('alert-email-display') as HTMLElement | null;
  const input = document.getElementById('alert-email-input') as HTMLInputElement | null;
  if (!editBtn || !form || !display || !input) return;
  const notSet = form.dataset.notSet || 'not set';
  const save = form.dataset.save || 'Save';

  editBtn.addEventListener('click', () => { display.hidden = true; form.hidden = false; input.focus(); });
  cancelBtn?.addEventListener('click', () => { form.hidden = true; display.hidden = false; });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const saveBtn = form.querySelector<HTMLButtonElement>('.alert-email-save');
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = '…'; }
    try {
      const res = await fetch('/api/account/alert-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ alertEmail: input.value.trim() }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error ?? 'Save failed');
      const value = data.alertEmail ?? '';
      const textEl = document.getElementById('alert-email-text');
      if (textEl) {
        const span = document.createElement(value ? 'span' : 'em');
        span.id = 'alert-email-text';
        if (!value) span.className = 'account-meta-unset';
        span.textContent = value || notSet;
        textEl.replaceWith(span);
      }
      form.hidden = true;
      display.hidden = false;
    } catch (err) {
      alert((err as Error)?.message ?? 'Could not save alert email. Please try again.');
    } finally {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = save; }
    }
  });
})();

/** The websites the account has proven in Verify. Empty when they can't be read: deleting never waits on this. */
async function provenWebsites(): Promise<string[]> {
  try {
    const data = await (await fetch('/api/verify/website-guard')).json();
    return (data?.view?.websites ?? []).map((w: { website: string }) => w.website);
  } catch { return []; }
}

// Delete the account, after two confirmations, and one more when it still has websites: they stay
// locked afterwards, so the owner may want to let them go first.
document.getElementById('delete-account-btn')?.addEventListener('click', async (e) => {
  const d = (e.currentTarget as HTMLElement).dataset;
  const failed = d.failed || 'Could not delete account. Please try again.';
  const websites = await provenWebsites();
  if (websites.length && d.websites && !confirm(d.websites.replace('{sites}', websites.join(', ')))) return;
  if (!confirm(d.confirm1 || 'Are you sure? This cannot be undone.')) return;
  if (!confirm(d.confirm2 || 'Last chance: everything is deleted for good. Continue?')) return;
  try {
    const res = await fetch('/api/account/delete', { method: 'POST' });
    if (res.ok) { window.location.href = '/login'; return; }
    const body = await res.json().catch(() => ({}));
    // The paid plan could not be canceled, so nothing was deleted (api/account/delete).
    alert((body.code === 'billing_cancel_failed' && d.billingFailed) || (body.error ?? failed));
  } catch {
    alert(failed);
  }
});

// Close an open menu when a click lands outside it.
document.addEventListener('click', (e) => {
  document.querySelectorAll<HTMLDetailsElement>('details.account-menu[open]').forEach((menu) => {
    if (!menu.contains(e.target as Node)) menu.open = false;
  });
});

// Keep the open card inside the window: its height stops at the window's bottom edge and the card
// scrolls itself (AccountMenu.css reads --account-dropdown-max). How far down the card starts
// depends on what sits above the header, so it is measured rather than guessed.
const GAP_PX = 12;
function fitDropdown(menu: HTMLDetailsElement): void {
  const card = menu.querySelector<HTMLElement>('.account-dropdown');
  if (!card) return;
  const room = Math.max(160, Math.floor(window.innerHeight - card.getBoundingClientRect().top - GAP_PX));
  card.style.setProperty('--account-dropdown-max', `${room}px`);
}
function fitOpenMenus(): void {
  document.querySelectorAll<HTMLDetailsElement>('details.account-menu[open]').forEach(fitDropdown);
}
document.querySelectorAll<HTMLDetailsElement>('details.account-menu').forEach((menu) => {
  menu.addEventListener('toggle', () => { if (menu.open) fitDropdown(menu); });
});
let fitQueued = false;
function queueFit(): void {
  if (fitQueued) return;
  fitQueued = true;
  requestAnimationFrame(() => { fitQueued = false; fitOpenMenus(); });
}
window.addEventListener('resize', queueFit);
window.addEventListener('scroll', queueFit, { passive: true });
