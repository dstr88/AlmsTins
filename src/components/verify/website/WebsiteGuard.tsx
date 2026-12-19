import { useEffect, useRef, useState } from 'react';
import { fillCopy, getVerifyWebsite } from '@/i18n/verifyWebsite';
import type { VerifyDashboardLocale } from '@/i18n/dashboard/verify';
import type { WebsiteGuardView } from '@/lib/websiteGuard/server/views';
import { OwnWebsite } from './OwnWebsite';
import { WebsiteSetup, WebsiteTaken } from './WebsiteSetup';
import { postGuard, readGuard, type Act } from './guardClient';
import './websiteGuard.css';

const OPEN_EVENT = 'almstins:website-guard';

/** After a check that a website's rules stopped: opens what is left to do for it. Any other outcome does nothing. */
export function openWebsiteGuard(outcome: string, domain: string): void {
  if (outcome === 'website_setup' || outcome === 'website_taken' || outcome === 'proven' || outcome === 'name_attached') {
    window.dispatchEvent(new CustomEvent(OPEN_EVENT, { detail: { outcome, domain } }));
  }
}

/** "Your websites" on the Verify dashboard. Nothing when the account has none and is setting none up. */
export default function WebsiteGuard({ t: d, onChange }: { t: VerifyDashboardLocale; onChange: () => void }) {
  const t = getVerifyWebsite(d.lang);
  const [view, setView] = useState<WebsiteGuardView | null>(null);
  const [taken, setTaken] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const act: Act = async (body) => {
    const reply = await postGuard({ ...body, lang: d.lang });
    if (reply.view) setView(reply.view);
    return reply;
  };
  const load = async () => { const next = await readGuard(); if (next) setView(next); };

  async function open(domain: string) {
    const reply = await act({ action: 'begin', domain }).catch(() => null);
    setTaken(reply?.error === 'website_taken' ? String(reply.website) : null);
    const website = reply?.website;
    if (typeof website === 'string') setFocus(website);
  }

  useEffect(() => {
    // The encrypted list's page sends its visitors here with the website's name.
    const asked = new URLSearchParams(window.location.search).get('website');
    void (asked ? open(asked) : load());
    const onOpen = (e: Event) => {
      const { outcome, domain } = (e as CustomEvent<{ outcome: string; domain: string }>).detail;
      void (outcome === 'website_setup' || outcome === 'website_taken' ? open(domain) : load());
    };
    // The second address answers in its own browser, and a warning may have arrived: read again on return.
    const onReturn = () => { if (document.visibilityState === 'visible') void load(); };
    window.addEventListener(OPEN_EVENT, onOpen);
    document.addEventListener('visibilitychange', onReturn);
    return () => {
      window.removeEventListener(OPEN_EVENT, onOpen);
      document.removeEventListener('visibilitychange', onReturn);
    };
  }, []);

  useEffect(() => {
    if (focus) { box.current?.scrollIntoView({ block: 'start' }); setFocus(null); }
  }, [focus]);

  // Once its setup is there, the website's own card says it.
  const unasked = taken && !view?.setups.some((s) => s.website === taken) && !view?.websites.some((w) => w.website === taken) ? taken : null;
  if (!view || (!view.websites.length && !view.setups.length && !unasked)) return null;
  const props = { t, d, act };
  // A website somebody else asked for comes first: its owner may have to stop the move.
  const leaving = view.websites.filter((w) => w.incoming);
  const others = view.websites.filter((w) => !w.incoming);
  return (
    <div className="vwg-dash" ref={box}>
      <h2 className="vwg-dash__title">{t.heading}</h2>
      {unasked && (
        <section className="vwg">
          <h3 className="vwg__title">{fillCopy(t.takenTitle, { site: unasked })}</h3>
          <WebsiteTaken {...props} website={unasked} />
        </section>
      )}
      {leaving.map((w) => <OwnWebsite key={w.website} {...props} site={w} />)}
      {view.setups.map((s) => <WebsiteSetup key={s.website} {...props} setup={s} mainEmail={view.mainEmail} onProven={() => { onChange(); void load(); }} />)}
      {others.map((w) => <OwnWebsite key={w.website} {...props} site={w} />)}
    </div>
  );
}
