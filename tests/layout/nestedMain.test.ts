import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Layout.css makes the layout's own <main> a flex row (`main { display: flex }`), and that rule
 * reaches any <main> a page puts inside it. A page whose <main> holds a heading, text and a list
 * then lays them side by side in one strip. Billing & Plan and Shared files did this on every
 * window size; each now stacks its own <main>.
 */
const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');
const rule = (css: string, sel: string) => css.match(new RegExp(`\\${sel}\\s*\\{([^}]*)\\}`))?.[1] ?? '';

describe('a page <main> inside the layout stacks its content', () => {
  it('the layout still makes main a flex row (what these pages undo)', () => {
    const main = read('src/layouts/Layout.css').match(/(?:^|\n)main\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(main).toMatch(/display:\s*flex/);
  });

  it('Billing & Plan', () => {
    // Every product's plan page sits in the shared frame, a block <div>, not a second <main>.
    expect(read('src/pages/dashboard/billing.astro')).toContain('<PlanFrame');
    expect(read('src/components/billing/PlanPage/PlanFrame.astro')).toContain('<div class="plan-frame">');
    expect(rule(read('src/components/billing/PlanPage/PlanFrame.css'), '.plan-frame')).toMatch(/display:\s*block/);
  });

  it('Shared files', () => {
    const page = read('src/pages/dashboard/shares.astro');
    expect(page).toContain('<main class="shares-page">');
    expect(rule(page, '.shares-page')).toMatch(/display:\s*block/);
  });
});
