/**
 * What the public pages and the Privacy Policy (v1.31, Dec 19, 2026) say about changes to an agent's approved list
 * (src/lib/agentVault/listStore.ts). Each test holds a sentence to what the code does, or to what part 1 leaves out:
 * the signed file, the CSV and the reports do not carry these lines yet.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import * as policy from '../../src/i18n/privacyPolicy';
import * as learn from '../../src/i18n/learn';
import { items as enItems } from '../../src/i18n/faq/en';
import { items as esItems } from '../../src/i18n/faq/es';
import { items as frItems } from '../../src/i18n/faq/fr';
import { CONFIRMATIONS } from '../../src/lib/agentVault/listRules';

const LANGS = ['en', 'es', 'fr'] as const;
const source = (rel: string) => readFileSync(path.resolve(import.meta.dirname, '../..', rel), 'utf8');
const section = (body: string, from: number, to: number) => body.slice(body.indexOf(`<h2>${from}.`), body.indexOf(`<h2>${to}.`));
const faq = { en: enItems, es: esItems, fr: frItems };
const answer = (lang: (typeof LANGS)[number]) => faq[lang].find((it) => it.id === 'faq-agent-list-changes')?.a ?? '';

describe('the Privacy Policy on the record of list changes', () => {
  it.each([
    ['en', ["record of each change to an agent's list of destinations", 'an address added, removed, changed, or flagged by a check', 'the sign-in that made the change (its account ID and email address)', 'how you say you confirmed the new one', 'Nobody can edit or remove a line of it while your account exists']],
    ['es', ['registro de cada cambio en la lista de destinos de un agente', 'agregada, eliminada, cambiada o marcada por una comprobación', 'el inicio de sesión que hizo el cambio (su identificador de cuenta y su correo electrónico)', 'Nadie puede editar ni eliminar una línea']],
    ['fr', ["registre de chaque modification de la liste de destinations d'un agent", 'ajoutée, retirée, modifiée ou signalée par une vérification', 'la connexion qui a fait la modification (son identifiant de compte et son adresse e-mail)', 'Personne ne peut modifier ni supprimer une ligne']],
  ] as const)('%s: Section 5 says what each line keeps', (lang, lines) => {
    const s5 = section(policy[lang].body, 5, 6);
    for (const line of lines) expect(s5).toContain(line);
  });
  it.each([
    ['en', 'each change to that list, with the sign-in that made it'],
    ['es', 'cada cambio en esa lista, con el inicio de sesión que lo hizo'],
    ['fr', "chaque modification de cette liste, avec la connexion qui l'a faite"],
  ] as const)('%s: Section 3.1 lists it among what is collected', (lang, line) => {
    expect(section(policy[lang].body, 3, 4)).toContain(line);
  });
});

describe('the FAQ answer', () => {
  it('is there in every language, names the buttons, and says what the lines are not in yet', () => {
    const notYet = { en: 'are not in the signed file, the CSV or the reports yet', es: 'todavía no están en el archivo firmado, el CSV ni los informes', fr: 'ne sont pas encore dans le fichier signé, le CSV ni les rapports' };
    for (const lang of LANGS) {
      expect(answer(lang), lang).toContain('<strong>Change address</strong>');
      expect(answer(lang), lang).toContain('<strong>Not confirmed</strong>');
      expect(answer(lang), lang).toContain(notYet[lang]);
    }
  });
  it('offers "Not confirmed" because the form does', () => {
    expect(CONFIRMATIONS).toContain('not_confirmed');
  });
});

describe('the API docs, the changelog and Learn', () => {
  const docs = source('src/pages/agentics/docs.astro');
  const page = source('src/pages/changelog.astro');
  const at = page.indexOf('Almstins Agentics now records every change to the list of addresses an agent may pay.');
  const entry = page.slice(page.lastIndexOf('<article', at), page.indexOf('</article>', at));

  it('the docs answer what is recorded, and say the export and reports do not include it yet', () => {
    expect(docs).toContain('What does the vault record when I change the list of addresses my agent may pay?');
    expect(docs).toContain('the signed export, the CSV and the daily report do not include them yet');
    expect(docs).toContain("An agent's key cannot change the list or read this record.");
  });
  it('the changelog entry names policy 1.31 and the two limits', () => {
    expect(at).toBeGreaterThan(-1);
    expect(entry).toContain('Privacy Policy version 1.31 and User Agreement version 1.31 are in effect.');
    expect(entry).toContain('A line names the sign-in, not the person who used it');
    expect(entry).toContain('they are not in the signed file, the CSV or the reports yet');
  });
  it('the export code still reads nothing from the record, so "not yet" is true', () => {
    for (const rel of ['src/lib/agentVault/ledgerExport.ts', 'src/lib/agentVault/report.ts', 'src/lib/agentVault/reportFormat.ts', 'src/lib/agentVault/feed.ts']) {
      expect(source(rel), rel).not.toMatch(/agent_list_changes|listStore/);
    }
  });
  it('Learn mentions it in every language', () => {
    const all = JSON.stringify(learn);
    for (const line of ['A change to an agent’s approved list is recorded', 'Cada cambio en la lista aprobada de un agente queda registrado', 'Chaque modification de la liste approuvée d’un agent est consignée']) expect(all).toContain(line);
  });
  it('never calls an address safe and uses no em dash', () => {
    for (const text of [answer('en'), entry]) {
      expect(text).not.toMatch(/\bsafe\b/i);
      expect(text).not.toContain('—');
    }
    expect(answer('es')).not.toMatch(/—|\bsegur[ao]\b/i);
    expect(answer('fr')).not.toMatch(/—|\bsûre?\b/i);
  });
});
