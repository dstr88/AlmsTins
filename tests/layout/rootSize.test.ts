import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

/**
 * The site's one text size: src/styles/rootSize.css sets the root in rem, tokens.css loads it,
 * and the pages that skip tokens.css load it themselves. Text sizes on web pages are rem, so they
 * all follow it. Emails keep px: mail apps do not handle rem reliably.
 */
const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');

function files(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(path.join(ROOT, dir))) {
    const rel = path.join(dir, name);
    if (statSync(path.join(ROOT, rel)).isDirectory()) files(rel, out);
    else if (/\.(css|astro)$/.test(name)) out.push(rel);
  }
  return out;
}

describe('one root text size, in rem', () => {
  it('rootSize.css sets the root in rem, not px', () => {
    expect(read('src/styles/rootSize.css')).toMatch(/html\s*\{\s*font-size:\s*1\.0625rem;\s*\}/);
  });

  it('tokens.css loads it, so every page on the shared tokens gets it', () => {
    expect(read('src/styles/tokens.css')).toContain("@import './rootSize.css';");
  });

  it('the pages that do not load tokens.css load it themselves', () => {
    for (const page of ['src/components/SignupPage.astro', 'src/pages/admin/index.astro', 'src/pages/admin/support.astro']) {
      expect(read(page), page).toContain("import '@/styles/rootSize.css';");
    }
  });

  it('no other stylesheet sets its own root size', () => {
    const others = files('src').filter((f) => !f.endsWith('rootSize.css') && !/PetroTins/.test(f))
      .filter((f) => /(^|[\s}])html\s*\{[^}]*font-size/.test(read(f)));
    expect(others).toEqual([]);
  });

  it('web stylesheets size text in rem: no px font sizes (PetroTins, a separate brand, aside)', () => {
    const px = files('src').filter((f) => !/PetroTins/.test(f))
      .filter((f) => /font-size:\s*[0-9.]+px/.test(read(f)));
    expect(px).toEqual([]);
  });
});
