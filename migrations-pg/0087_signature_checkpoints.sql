-- Signature checkpoints: a Bitcoin timestamp that covers a record's SIGNATURE (plan of Dec 8,
-- 2026). A record's own timestamp covers its content, and anyone can stamp any content, so it
-- cannot show when the record was signed. Once an hour every new signature is hashed to a leaf,
-- the leaves go into one Merkle tree, and the root is stamped once with OpenTimestamps.
--
--   signature_checkpoints         one row per stamped tree: its root and the receipt
--   signature_checkpoint_leaves   one row per signature: the record it belongs to (the product's
--                                 tag, the kind, the record's id and the digest of what was
--                                 signed), the signature's hash, and its path to the root
--
-- Neither table holds tenant data: a leaf row names a record the way the anchor attempt tables
-- do and holds hashes, so there is no tenant_id and no row-level policy. A leaf is read back only
-- for a record its caller has already shown to belong to the asking account.
--
-- Also created lazily at runtime (ensureSignatureCheckpointTables in
-- src/lib/anchoring/server/signatureCheckpoints.ts); this file is the durable mirror, and
-- tests/anchoring/signatureCheckpointStore.test.ts keeps the two identical.
-- Safe to run more than once.
CREATE TABLE IF NOT EXISTS signature_checkpoints (
    id          TEXT PRIMARY KEY,
    root        TEXT NOT NULL,
    leaf_count  INTEGER NOT NULL,
    anchor_json TEXT NOT NULL,
    created_at  TEXT NOT NULL
  );
CREATE TABLE IF NOT EXISTS signature_checkpoint_leaves (
    source        TEXT NOT NULL,
    kind          TEXT NOT NULL,
    record_id     TEXT NOT NULL,
    ref           TEXT NOT NULL,
    key_id        TEXT NOT NULL,
    leaf          TEXT NOT NULL,
    checkpoint_id TEXT NOT NULL,
    path_json     TEXT NOT NULL,
    created_at    TEXT NOT NULL,
    PRIMARY KEY (source, kind, record_id, ref)
  );
CREATE INDEX IF NOT EXISTS signature_checkpoint_leaves_checkpoint ON signature_checkpoint_leaves (checkpoint_id);
