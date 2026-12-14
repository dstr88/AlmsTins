import { useState, useCallback } from 'react';
import { verifyBundle, type VerifyOutcome, type PublishedKey } from '@/lib/recordProof/verify';
import type { ProofBundle } from '@/lib/recordProof/buildProof';
import { entriesLine, ledgerNote, ledgerRangeLine, recordKindLabel, supersededNote, versionLine } from '@/lib/recordProof/manifestText';
import { isSignedRecordFile, verifySignedRecord, type SignedRecordFile, type SignedRecordOutcome } from '@/lib/recordProof/signedRecord';
import {
  OFFLINE_STEPS_URL, SIGNED_RECORD_DETAIL, SIGNED_RECORD_NOT_CHECKED, SIGNED_RECORD_VERDICT,
  bitcoinLine, signatureDateLine, signedRecordKindLabel,
} from '@/lib/recordProof/signedRecordText';
import { BUNDLE_SIGNATURE_NOT_CHECKED, bundleSignatureDateLine } from '@/lib/recordProof/signatureDateText';
import './VerifyRecord.css';

const WELL_KNOWN = '/.well-known/almstins-signing-key.json';

type State =
  | { s: 'idle' }
  | { s: 'verifying' }
  | { s: 'done'; bundle: ProofBundle; outcome: VerifyOutcome; keySource: string }
  | { s: 'record'; file: SignedRecordFile; outcome: SignedRecordOutcome; keySource: string }
  | { s: 'error'; message: string };

const VERDICT_COPY: Record<VerifyOutcome['verdict'], { icon: string; title: string; cls: string }> = {
  verified:     { icon: '✅', title: 'Genuine, unaltered Almstins record', cls: 'ok' },
  unverifiable: { icon: '⚠️', title: 'Intact, but origin not confirmed',    cls: 'warn' },
  tampered:     { icon: '❌', title: 'Does not verify — altered or corrupt', cls: 'err' },
};

const CODE_DETAIL: Record<VerifyOutcome['code'], string> = {
  ok: 'The Merkle root matches these entries and the signature is valid against the published Almstins key.',
  root_mismatch: 'The entries do not hash to the recorded Merkle root — at least one line was changed.',
  leaf_count_mismatch: 'The number of entries does not match the manifest.',
  checkpoint_mismatch: 'The signature timestamp in the file is not for this record\'s signature.',
  bad_signature: 'The signature does not match the manifest under the published key.',
  unknown_key: 'Signed, but with a key id not in the published key list (provide the key, or it may be rotated/forged).',
  unsigned: 'No signature present — integrity holds, but origin cannot be attested.',
  malformed: 'This file is not a valid Almstins proof bundle.',
};

export default function VerifyRecord() {
  const [state, setState] = useState<State>({ s: 'idle' });
  const [pastedKey, setPastedKey] = useState('');

  const run = useCallback(async (text: string) => {
    setState({ s: 'verifying' });
    let bundle: ProofBundle;
    try {
      bundle = JSON.parse(text);
    } catch {
      setState({ s: 'error', message: 'That file is not valid JSON.' });
      return;
    }
    // Resolve published keys: a pasted key wins; else fetch the well-known list.
    let keys: PublishedKey[] = [];
    let keySource = 'published key (almstins.com/.well-known)';
    const pk = pastedKey.trim().toLowerCase();
    if (/^[0-9a-f]{64}$/.test(pk) && bundle?.signature?.key_id) {
      keys = [{ key_id: bundle.signature.key_id, public_key_hex: pk }];
      keySource = 'the public key you pasted';
    } else {
      try {
        const res = await fetch(WELL_KNOWN, { cache: 'no-store' });
        const data = await res.json();
        if (Array.isArray(data?.keys)) keys = data.keys.map((k: { key_id: string; public_key_hex: string }) => ({ key_id: k.key_id, public_key_hex: k.public_key_hex }));
      } catch { /* offline / unreachable — verify will report unknown_key */ }
    }
    try {
      if (isSignedRecordFile(bundle)) {
        setState({ s: 'record', file: bundle, outcome: verifySignedRecord(bundle, keys), keySource });
        return;
      }
      const outcome = verifyBundle(bundle, keys);
      setState({ s: 'done', bundle, outcome, keySource });
    } catch {
      setState({ s: 'error', message: 'Could not verify this file.' });
    }
  }, [pastedKey]);

  const onFile = useCallback((file: File | undefined) => {
    if (!file) return;
    file.text().then(run).catch(() => setState({ s: 'error', message: 'Could not read that file.' }));
  }, [run]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    onFile(e.dataTransfer.files?.[0]);
  }, [onFile]);

  return (
    <div className="vr">
      <header className="vr__head">
        <h1 className="vr__title">Verify an Almstins record</h1>
        <p className="vr__sub">
          Upload a proof bundle: the <code>almstins-&lt;year&gt;-proof.json</code> of a Year-Summary, the proof of an Agent Vault report, a signed Agent Vault ledger export, or a receivables proof file (<code>*.proof.json</code>). It is checked
          <strong> in your browser</strong>, with no account, and the file is not uploaded. The check uses the key published on almstins.com unless you paste one below.
          For a check that does not depend on this site at all, use the offline verifier.
        </p>
      </header>

      <label
        className="vr__drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={onDrop}
      >
        <input type="file" accept=".json,application/json" hidden
          onChange={(e) => onFile(e.target.files?.[0] ?? undefined)} />
        <span className="vr__drop-icon" aria-hidden="true">📄</span>
        <span className="vr__drop-text">Drop a <code>proof.json</code> here, or click to choose</span>
      </label>

      <details className="vr__adv">
        <summary>Advanced: verify against a key you paste</summary>
        <input className="vr__key-input" placeholder="Almstins public key (64 hex chars)" spellCheck={false}
          value={pastedKey} onChange={(e) => setPastedKey(e.target.value)} />
        <p className="vr__hint">Leave blank to fetch the key from almstins.com/.well-known. A pasted key still runs this page's code, which comes from almstins.com; for a check that does not depend on this site, run the standalone offline verifier instead.</p>
      </details>

      {state.s === 'verifying' && <div className="vr__pending">Verifying…</div>}
      {state.s === 'error' && <div className="vr__result vr__result--err"><strong>{state.message}</strong></div>}

      {state.s === 'done' && <Result bundle={state.bundle} outcome={state.outcome} keySource={state.keySource} />}
      {state.s === 'record' && <RecordResult file={state.file} outcome={state.outcome} keySource={state.keySource} />}
    </div>
  );
}

export function Result({ bundle, outcome, keySource }: { bundle: ProofBundle; outcome: VerifyOutcome; keySource: string }) {
  const v = VERDICT_COPY[outcome.verdict];
  const m = bundle.manifest;
  // An Agent Vault report says which version of its day it is and whether the day was over; any other record says nothing more.
  const version = versionLine(m);
  const superseded = supersededNote(m);
  // An Agent Vault ledger export says which days it covers and what its signature does not reach; any other record says nothing more.
  const range = ledgerRangeLine(m);
  const snapshot = ledgerNote(m);
  // A Year Summary says where the Bitcoin date of its signature stands; any other bundle says so only when it carries one.
  const signatureDate = bundleSignatureDateLine(m, !!bundle.signature, bundle.signature_checkpoint, outcome.code === 'checkpoint_mismatch');
  const [showCommit, setShowCommit] = useState(false);
  return (
    <div className="vr__out">
      <div className={`vr__result vr__result--${v.cls}`}>
        <span className="vr__result-icon" aria-hidden="true">{v.icon}</span>
        <div>
          <div className="vr__result-title">{v.title}</div>
          <div className="vr__result-detail">{CODE_DETAIL[outcome.code]}</div>
          {version && (
            <div className="vr__result-detail">
              <strong>{version}.</strong> {superseded}
            </div>
          )}
          {range && (
            <div className="vr__result-detail">
              <strong>{range}.</strong> {snapshot}
            </div>
          )}
        </div>
      </div>

      <dl className="vr__facts">
        <div><dt>Period</dt><dd>{m.period} {recordKindLabel(m.record_type)}</dd></div>
        <div><dt>Generated</dt><dd>{m.generated_at}</dd></div>
        <div><dt>Entries committed</dt><dd>{entriesLine(m)}</dd></div>
        <div><dt>Merkle root</dt><dd className="vr__mono">{m.merkle_root}</dd></div>
        <div><dt>Signed by</dt><dd>{bundle.signature ? `Almstins key ${bundle.signature.key_id}` : 'Unsigned'}</dd></div>
        <div><dt>Checked against</dt><dd>{keySource}</dd></div>
        {signatureDate && <div><dt>Signature timestamp</dt><dd>{signatureDate}</dd></div>}
        {m.prev_root && <div><dt>Prior record</dt><dd className="vr__mono">{m.prev_root}</dd></div>}
      </dl>

      <button className="vr__toggle" onClick={() => setShowCommit((x) => !x)}>
        {showCommit ? 'Hide' : 'Show'} the {bundle.leaf_hashes.length} entry commitments (hashes only)
      </button>
      {showCommit && (
        <ul className="vr__commit">
          {bundle.leaf_hashes.map((h, i) => <li key={i} className="vr__mono">{h}</li>)}
        </ul>
      )}

      {bundle.signature_checkpoint && (
        <p className="vr__hint">
          {BUNDLE_SIGNATURE_NOT_CHECKED} <a href={OFFLINE_STEPS_URL} target="_blank" rel="noopener noreferrer">Offline steps</a>
        </p>
      )}
      <p className="vr__disclaimer">{m.disclaimer}</p>
    </div>
  );
}

/** The result for a receivables proof file: one signed record, so no entries or Merkle root. */
export function RecordResult({ file, outcome, keySource }: { file: SignedRecordFile; outcome: SignedRecordOutcome; keySource: string }) {
  const v = SIGNED_RECORD_VERDICT[outcome.verdict];
  const [showSigned, setShowSigned] = useState(false);
  return (
    <div className="vr__out">
      <div className={`vr__result vr__result--${v.cls}`}>
        <span className="vr__result-icon" aria-hidden="true">{v.icon}</span>
        <div>
          <div className="vr__result-title">{v.title}</div>
          <div className="vr__result-detail">{SIGNED_RECORD_DETAIL[outcome.code]}</div>
        </div>
      </div>

      <dl className="vr__facts">
        <div><dt>Record</dt><dd>{signedRecordKindLabel(file.kind)}</dd></div>
        {file.record_id && <div><dt>Record ID</dt><dd className="vr__mono">{file.record_id}</dd></div>}
        <div><dt>Fingerprint</dt><dd className="vr__mono">{file.digest}</dd></div>
        <div><dt>Signed by</dt><dd>{file.signature ? `Almstins key ${file.signature.key_id}` : 'Unsigned'}</dd></div>
        <div><dt>Checked against</dt><dd>{keySource}</dd></div>
        <div><dt>Bitcoin proof</dt><dd>{bitcoinLine(file.anchor)}</dd></div>
        <div><dt>Signature timestamp</dt><dd>{signatureDateLine(file.signature_checkpoint)}</dd></div>
      </dl>

      <button className="vr__toggle" onClick={() => setShowSigned((x) => !x)}>
        {showSigned ? 'Hide' : 'Show'} exactly what was signed
      </button>
      {showSigned && <pre className="vr__signed vr__mono">{JSON.stringify(file.manifest, null, 2)}</pre>}

      <p className="vr__hint">
        {SIGNED_RECORD_NOT_CHECKED} <a href={OFFLINE_STEPS_URL} target="_blank" rel="noopener noreferrer">Offline steps</a>
      </p>
      {file.disclaimer && <p className="vr__disclaimer">{file.disclaimer}</p>}
    </div>
  );
}
