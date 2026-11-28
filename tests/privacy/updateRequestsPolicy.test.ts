import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as policy from '../../src/i18n/privacyPolicy';
import { UPDATE_REQUEST_NOTE_MAX } from '../../src/lib/receivables/updateRequests';

/**
 * Privacy Policy v1.11 adds one item to Section 3.1 (update requests and emails about a claim:
 * PRs #153, #154, #155) and two sentences to Section 11. This file holds each claim of that
 * wording to the code it describes, in English, Spanish and French. Pure copy and source checks.
 */
const ROOT = path.resolve(__dirname, '../..');
const read = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8');

const LANGS = ['en', 'es', 'fr'] as const;
type Lang = (typeof LANGS)[number];
const bodies: Record<Lang, string> = { en: policy.en.body, es: policy.es.body, fr: policy.fr.body };

const HEAD: Record<Lang, string> = {
  en: '<strong>Update requests and emails about a claim (receivables):</strong>',
  es: '<strong>Solicitudes de actualización y correos sobre una reclamación (cuentas por cobrar):</strong>',
  fr: '<strong>Demandes de mise à jour et e-mails sur une revendication (créances) :</strong>',
};
function item(lang: Lang): string {
  const body = bodies[lang];
  const start = body.indexOf(HEAD[lang]);
  expect(start, `${lang}: the new item is present`).toBeGreaterThan(-1);
  expect(start, `${lang}: the new item is in Section 3`).toBeLessThan(body.indexOf('<h2>4.'));
  return body.slice(start, body.indexOf('</li>', start));
}

describe('Privacy Policy v1.11: update requests and emails about a claim', () => {
  it.each(LANGS)('%s names the note cap the code enforces', (lang) => {
    expect(UPDATE_REQUEST_NOTE_MAX).toBe(280);
    expect(item(lang)).toContain(`${UPDATE_REQUEST_NOTE_MAX}`);
  });

  it('an anonymous request row keeps no requester: no IP column, the requester column is for the client only', () => {
    const schema = read('src/lib/receivables/schema.ts');
    const start = schema.indexOf('CREATE TABLE IF NOT EXISTS receivable_update_requests (');
    const table = schema.slice(start, schema.indexOf(')\n`', start));
    expect(table).not.toMatch(/\bip\b|ip_hash|user_agent/i);
    expect(table).toContain('clicks');
    expect(read('src/lib/receivables/copy/updateRequests.ts')).toContain('Almstins does not know or record who asked.');
  });

  it('the client email honours the opt-out, and the email statement holds no address or text', () => {
    expect(read('src/lib/receivables/server/clientActionDelivery.ts')).toContain('noticeOptoutFor(email)');
    expect(read('src/lib/receivables/copy/notices.ts')).toContain('The reason the lender gave stays off the public record.');
    expect(read('src/lib/receivables/schema.ts')).toContain('no\n * address, no email text, no note and no requester.');
  });

  it.each(LANGS)('%s Section 11 says an account deletion deletes its own email statements', (lang) => {
    const s11 = bodies[lang].slice(bodies[lang].indexOf('<h2>11.'), bodies[lang].indexOf('<h2>12.'));
    const want = { en: 'deletes the signed email statements your account downloaded', es: 'borra las declaraciones firmadas de correos que su cuenta descargó', fr: 'efface les déclarations signées d\'e-mails que votre compte a téléchargées' }[lang];
    expect(s11).toContain(want);
    expect(read('src/lib/verifyAccountDelete.ts')).toContain('DELETE FROM receivable_email_statements WHERE tenant_id = ?');
  });

  it.each(LANGS)('%s carries no em dash in the new item', (lang) => {
    expect(item(lang)).not.toContain('—');
  });
});
