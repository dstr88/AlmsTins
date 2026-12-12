/**
 * The demos on /verify's tool tiles (VerifyTools.astro). Neither makes a network call.
 *
 * Store owners: a mocked "claimed" answer, shown half a second after the button, to show what
 * claiming a wallet will look like. A real check here would suggest that pasting any address
 * proves something.
 *
 * Domain-verified: the DNS record's format, revealed on click like the other tiles' demos, so the
 * "Watch a demo" label is never paired with something already on screen.
 *
 * (The Agents tile's demo is a plain link to /agentics/docs: a random address almost always
 * answers "unknown", which read as broken.)
 */
export function mountToolDemos(doc: Document = document): void {
  const storeBtn = doc.getElementById('store-demo-btn') as HTMLButtonElement | null;
  const storeAddr = doc.getElementById('store-demo-addr') as HTMLInputElement | null;
  const storeResult = doc.getElementById('store-demo-result') as HTMLElement | null;
  storeBtn?.addEventListener('click', () => {
    if (!storeAddr?.value.trim() || !storeResult) return;
    storeBtn.disabled = true;
    storeResult.hidden = true;
    setTimeout(() => {
      storeResult.hidden = false;
      storeBtn.disabled = false;
    }, 500);
  });

  const dnsBtn = doc.getElementById('dns-demo-btn') as HTMLButtonElement | null;
  const dnsReveal = doc.getElementById('dns-demo-reveal') as HTMLElement | null;
  dnsBtn?.addEventListener('click', () => {
    if (!dnsReveal) return;
    dnsReveal.hidden = false;
    dnsBtn.disabled = true;
  });
}
