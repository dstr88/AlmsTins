import type { ReactNode } from 'react';

/** One numbered step of a setup or a request. A finished one shows only what it came to. */
export function GuardStep({ n, title, done, children }: { n: number; title: string; done: boolean; children: ReactNode }) {
  return (
    <li className={`vwg__step${done ? ' vwg__step--done' : ''}`}>
      <span className="vwg__num" aria-hidden="true">{done ? '✓' : n}</span>
      <div className="vwg__step-body">
        <h4 className="vwg__step-title">{title}</h4>
        {children}
      </div>
    </li>
  );
}
