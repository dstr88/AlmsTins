import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SIGNATURE_CHECKPOINT_FORMAT } from '@/lib/anchoring/signatureCheckpoint';
import { CLOCK_JOBS } from '@/lib/cron/clockSchedule';

/**
 * The documents that describe the signature checkpoint say what the code does, and none of them
 * still calls it planned. A change to the format name, the schedule or the limits has to change
 * these pages in the same commit.
 */

const read = (...parts: string[]) => readFileSync(join(process.cwd(), ...parts), 'utf8');

describe('the offline recipe', () => {
  const doc = read('docs', 'verify-without-almstins.md');

  it('gives the leaf rule under the format name the code uses', () => {
    expect(doc).toContain(`| \`format\` | \`${SIGNATURE_CHECKPOINT_FORMAT}\` |`);
    expect(doc).toContain(`UTF-8("${SIGNATURE_CHECKPOINT_FORMAT}\\n" + key_id + "\\n" + signature_hex)`);
    expect(doc).toContain('node = SHA-256( 0x01 || left || right )');
  });

  it('names both options of the script, and the script has them', () => {
    const script = read('scripts', 'verify-record.mjs');
    for (const flag of ['--signature-anchored-at', '--write-signature-ots']) {
      expect(doc).toContain(flag);
      expect(script).toContain(`'${flag}'`);
    }
    expect(script).toContain(`'${SIGNATURE_CHECKPOINT_FORMAT}'`);
  });

  it('no longer calls the checkpoints planned, and says what they do not cover', () => {
    expect(doc).not.toMatch(/checkpoints are planned/i);
    expect(doc).toContain('do not carry the checkpoint yet');
    expect(doc).toContain('dated from the first run');
    expect(read('docs', 'almstins-keys-runbook.md')).not.toMatch(/Until signature checkpoints ship/i);
  });
});

describe('the site pages', () => {
  it('the hourly run is on the clock, as the pages say', () => {
    const job = CLOCK_JOBS.find((j) => j.id === 'signature-checkpoint');
    expect(job?.path).toBe('/api/cron/signature-checkpoint');
    expect(read('src', 'pages', 'verify', 'changelog.astro')).toContain('Once an hour, every new signature now goes into one tree');
  });

  it('the Receivables changelog, guide and FAQ and the main changelog each describe it', () => {
    expect(read('src', 'pages', 'verify', 'changelog.astro')).toContain('Every signature now gets its own Bitcoin timestamp, and the proof file carries it.');
    expect(read('src', 'pages', 'verify', 'guide.astro')).toContain('a second Bitcoin timestamp that covers the signature itself');
    expect(read('src', 'pages', 'verify', 'faq.astro')).toContain('What do the two Bitcoin timestamps in a downloaded file cover?');
    expect(read('src', 'pages', 'changelog.astro')).toContain('Almstins now timestamps its signatures to Bitcoin, as well as the records they sign.');
  });

  it('none of them promises what a timestamp cannot give', () => {
    const texts = [
      read('src', 'pages', 'verify', 'changelog.astro').split("date: '2026-12-06'")[0],
      read('src', 'pages', 'verify', 'faq.astro').split('What do the two Bitcoin timestamps')[1].split('\n')[0],
      read('src', 'pages', 'changelog.astro').split('The Kraken import now keeps the fees')[0],
    ];
    for (const t of texts) {
      expect(t).not.toMatch(/quantum|unbreakable|cannot be forged|guarantee/i);
      expect(t).not.toMatch(/—|–/);
    }
    expect(texts[0]).toContain('says nothing about whether a record is true');
    expect(texts[1]).toContain('Neither timestamp says whether the record is true');
  });

  it('downloads that do not carry it yet are named in the main changelog', () => {
    expect(read('src', 'pages', 'changelog.astro')).toContain('Year Summary and milestone downloads do not carry the signature timestamp yet.');
  });
});
