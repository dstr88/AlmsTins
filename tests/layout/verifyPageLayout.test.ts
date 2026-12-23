import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

/**
 * /verify on a desktop (Dec 12, 2026): the page was a 780px column with body text about 16px on a
 * 2,291px window. It now fills up to 75rem, pairs sections side by side, and takes every text size
 * from the shared type scale (src/styles/typeScale.css). Each section is its own component with its
 * own CSS file under src/components/verify/page.
 */
const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');
const DIR = 'src/components/verify/page';
const CSS = readdirSync(path.join(ROOT, DIR)).filter((f) => f.endsWith('.css'));
const noComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

describe('the type scale', () => {
  const scale = read('src/styles/typeScale.css');
  const size = (name: string) => scale.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1].trim();

  it('has the five sizes Donnie chose, phone to desktop, in rem', () => {
    expect(size('type-hero')).toMatch(/^clamp\(2\.25rem, .*, 3\.5rem\)$/);
    expect(size('type-h2')).toMatch(/^clamp\(1\.6rem, .*, 2\.25rem\)$/);
    expect(size('type-h3')).toMatch(/^clamp\(1\.25rem, .*, 1\.4rem\)$/);
    expect(size('type-body')).toMatch(/^clamp\(1rem, .*, 1\.125rem\)$/);
    expect(size('type-small')).toBe('0.9rem');
  });

  it('is loaded by the page', () => {
    expect(read('src/components/VerifyPage.astro')).toContain("import '../styles/typeScale.css';");
  });
});

describe('the /verify sections', () => {
  it('no text size of their own: every font-size is a size from the scale', () => {
    for (const f of [...CSS.map((c) => `${DIR}/${c}`), 'src/components/verify/VerifyCheckFirst.css']) {
      const sizes = [...noComments(read(f)).matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1].trim());
      expect(sizes.length, f).toBeGreaterThan(0);
      for (const s of sizes) expect(s, `${f}: ${s}`).toMatch(/^var\(--type-(hero|h2|h3|body|small)\)$/);
    }
  });

  it('no px for anything but hairlines and pill corners (999px), and no style block in the page or its sections', () => {
    for (const c of CSS) {
      const px = [...noComments(read(`${DIR}/${c}`)).matchAll(/(-?\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
      for (const n of px.filter((n) => n !== 999)) expect(Math.abs(n), `${c}: ${n}px`).toBeLessThanOrEqual(3);
    }
    for (const f of ['src/components/VerifyPage.astro', ...readdirSync(path.join(ROOT, DIR)).filter((f) => f.endsWith('.astro')).map((f) => `${DIR}/${f}`)]) {
      expect(read(f), f).not.toContain('<style');
    }
  });

  it('the page is wide on a desktop and pairs its sections', () => {
    const shell = noComments(read(`${DIR}/VerifyPage.css`));
    expect(shell).toMatch(/\.vpage \{[^}]*max-width: 75rem;/);
    expect(shell).toMatch(/@media \(min-width: 64rem\) \{\s*\.vpair \{ grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\); \}/);
    expect(noComments(read(`${DIR}/VerifyHero.css`))).toMatch(/@media \(min-width: 64rem\) \{\s*\.vhero \{ grid-template-columns: minmax\(0, 3fr\) minmax\(0, 2fr\);/);
    expect(noComments(read(`${DIR}/VerifyTools.css`))).toMatch(/@media \(min-width: 64rem\) \{ \.vtools__levels \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\); \} \}/);
    const page = read('src/components/VerifyPage.astro');
    expect(page).toMatch(/<div class="vpair vpair--wide-right">\s*<VerifyProblem t=\{t\} \/>\s*<VerifyHow t=\{t\} \/>\s*<\/div>/);
    expect(page).toMatch(/<div class="vpair">\s*<VerifyFree t=\{t\} \/>\s*<VerifyTrust t=\{t\} \/>\s*<\/div>/);
  });

  it('paragraphs stop at a comfortable line length', () => {
    expect(read('src/styles/typeScale.css')).toMatch(/--measure: 70ch;/);
    expect(noComments(read(`${DIR}/VerifyPage.css`))).toMatch(/\.vpage p, \.vpage li \{ max-width: var\(--measure\); \}/);
  });

  it('the tile demos are their own module, not inline script', () => {
    const tools = read(`${DIR}/VerifyTools.astro`);
    expect(tools).toContain("import { mountToolDemos } from './verifyTools.client';");
    expect(read(`${DIR}/verifyTools.client.ts`)).toMatch(/export function mountToolDemos/);
  });
});
