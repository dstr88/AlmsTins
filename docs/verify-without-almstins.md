# Checking an Almstins record without Almstins

This recipe is for anyone holding a record Almstins signed: a receivables proof file
(`*.proof.json`), a Year Summary proof bundle, or an operator report bundle. It works if
almstins.com is gone. It also tells you whether the record still counts if an Almstins signing
key was ever stolen.

Everything here uses open-source tools. Nothing contacts almstins.com.

For a quick check, `almstins.com/verify-record` reads the same files in your browser. It takes
the key list from almstins.com and does not check the Bitcoin proofs or whether a key was revoked,
so it is a convenience, not a replacement for the steps below.

## What you need

| Item | Where it comes from |
|---|---|
| The record file | Whoever gave it to you |
| The root key fingerprint | Posted publicly by Almstins, outside almstins.com. This is the one value you take on trust, so check it against more than one copy. |
| The key log | `github.com/dstr88/almstins-keys`, or any mirror (Software Heritage, the Internet Archive). It must verify against the fingerprint, so a copy from anywhere is fine. |
| The verifier | `scripts/verify-record.mjs` and `scripts/keylog.mjs`, from `github.com/dstr88/AlmsTins` or the copy in the keys repo. Both are short. Read them. |
| Node.js 20+ and three packages | `npm i @noble/ed25519 @noble/hashes canonicalize` |
| The OpenTimestamps client | `pip install opentimestamps-client` (gives you the `ots` command) |
| A Bitcoin block header source | Your own Bitcoin Core node, or block explorers run by different operators |

## Steps

**1. Get the key log and check it.**

```bash
git clone https://github.com/dstr88/almstins-keys
node scripts/key-log.mjs verify --log almstins-keys --root-fingerprint <posted fingerprint>
```

It must say the log verifies. It lists every key, the date it became valid, and whether it is
in force, retired, or revoked (with the time it stopped being trusted).

**2. Check that the log was not rewritten.** Every append's chain head is stamped into Bitcoin.

```bash
ots verify almstins-keys/heads/<last seq>.txt.ots
```

The head file must hold the head that step 1 printed. A rewritten log cannot carry an older
Bitcoin proof for its altered head.

**3. Check the record.**

```bash
node scripts/verify-record.mjs record.proof.json \
  --key-log almstins-keys --root-fingerprint <posted fingerprint> \
  --write-ots record.ots --write-signature-ots signature.ots
```

This recomputes the digest, which is SHA-256 of the RFC 8785 canonical JSON of the manifest. It
checks the Ed25519 signature under the key from the log, never the key the file carries. It also
saves the record's Bitcoin proof to `record.ots`.

If the file carries a `signature_checkpoint`, the script checks that the checkpoint is the one for
this record's signature, prints the checkpoint's root, and saves its Bitcoin proof to
`signature.ots`. A file with no checkpoint says so, and `signature.ots` is not written.

**4. Date the record in Bitcoin.** There are two proofs, and they date different things.

```bash
ots verify -d <digest> record.ots
ots verify -d <checkpoint root> signature.ots
```

The first shows when the record's content existed. The second shows when its signature existed.
Note the block time each one prints. Without a local node, run `ots info` on the file, then check
that block's Merkle root on two explorers run by different operators.

**5. Apply the key rules.** Run step 3 again with those times:

```bash
node scripts/verify-record.mjs record.proof.json \
  --key-log almstins-keys --root-fingerprint <posted fingerprint> \
  --anchored-at <content block time> --signature-anchored-at <signature block time>
```

The script takes both times from you. It never uses the dates written inside the file, because
those are Almstins' own statement and the point of this recipe is not to rely on it.

### A Year Summary bundle

A Year Summary bundle (`almstins-<year>-proof.json`) goes through the same steps with one
difference. It has no Bitcoin proof of its content, so there is no `record.ots` and no
`--anchored-at`. Its only Bitcoin proof is the signature checkpoint. The signature covers the
manifest, and the manifest holds the Merkle root of every entry, so a date on the signature also
dates the entries.

```bash
node scripts/verify-record.mjs almstins-2025-proof.json \
  --key-log almstins-keys --root-fingerprint <posted fingerprint> \
  --write-signature-ots signature.ots
ots verify -d <checkpoint root> signature.ots
node scripts/verify-record.mjs almstins-2025-proof.json \
  --key-log almstins-keys --root-fingerprint <posted fingerprint> \
  --signature-anchored-at <signature block time>
```

The first run recomputes the Merkle root from the entries, checks the signature, checks that the
checkpoint is the one for this bundle's signature, and prints the checkpoint's root. A bundle
downloaded before its checkpoint was made has none, and the script says so. Each Year Summary PDF
is its own record: the bundle that matches a PDF has the Record ID printed in that PDF's
Verification section.

## How to read the result

| Result | Meaning |
|---|---|
| `VERIFIED` | Almstins signed this exact content with a key that was in force at a time Bitcoin proves. |
| `VERIFIED (undated)` | The signature is good and the key has never been revoked, but nothing dates the signature. A Year Summary bundle lands here when it was downloaded before its signature checkpoint was made, or when you did not give `--signature-anchored-at`. If the key is ever revoked, an undated record stops counting. |
| `REJECTED` | The key was revoked or retired, and the record can't be shown to have been signed before that. |
| `UNKNOWN KEY` | The key is not in the log. |
| `TAMPERED` | The content, digest or signature does not match. |
| `UNVERIFIABLE` | There isn't enough to decide (for example, no key log was given). |

## Why a revoked key rejects even an anchored record

The record's Bitcoin proof covers its content, not its signature. Anyone can stamp any content
into Bitcoin. So someone who planned ahead could stamp a forged record early, steal the key
later, then sign it. The anchor would look old even though the signature is new.

The same holds if the signature algorithm itself were ever broken. That is the stolen-key case
for every key at once.

The rule: after a revocation, only a Bitcoin proof that covers the **signature itself** counts.
The signature checkpoint is that proof. When a proof file or a Year Summary bundle carries a
`signature_checkpoint`, the record can still be `VERIFIED` after a revocation, as long as the checkpoint's block time is at
least two hours before the revocation time (Bitcoin block times can be about two hours off).

## The signature checkpoint

Once an hour Almstins takes every signature made since the last run and puts them in one Merkle
tree. It stamps the tree's root into Bitcoin with OpenTimestamps, the same way a record's content
is stamped. A forger with a stolen key can sign new content, but cannot place that new signature
in a tree whose root Bitcoin already holds.

A Receivables proof file or a Year Summary bundle downloaded after that run carries the
checkpoint, in a field named `signature_checkpoint`:

| Field | What it is |
|---|---|
| `format` | `almstins-signature-checkpoint/v1` |
| `leaf` | The hash of this record's signature (the rule is below) |
| `siblings` | The other hashes on the way from the leaf to the root, each with the side it sits on (`L` or `R`) |
| `root` | The value that was stamped. `ots verify -d <root>` checks it. |
| `ots_base64` | The OpenTimestamps proof for the root |
| `bitcoin_time` | The block time Almstins recorded, or `null` while Bitcoin has not confirmed it. A statement by Almstins. Your own `ots verify` is what counts. |

The rules, so you can check them by hand:

```
leaf = SHA-256( 0x00 || UTF-8("almstins-signature-checkpoint/v1\n" + key_id + "\n" + signature_hex) )
node = SHA-256( 0x01 || left || right )
```

Start from the leaf. For each sibling in order, hash it with what you have so far: the sibling
goes on the left when its side is `L`, on the right when it is `R`. The last value must equal
`root`. The leaf must be the hash of the `key_id` and `signature_hex` in the same file.
`scripts/verify-record.mjs` does both checks and reports `TAMPERED` when either fails.

A leaf is a hash of a signature and a path holds only other leaves' hashes, so a checkpoint tells
a reader nothing about any other record.

What it does not cover:

- A record signed within the last hour or two may have no checkpoint yet, or one Bitcoin has not
  confirmed. Download the proof file again later.
- A proof file downloaded before its checkpoint was made does not carry one. The file is still
  valid; a newer download of the same record adds the checkpoint.
- A Year Summary bundle has no Bitcoin proof of its content. The signature checkpoint is its only
  date, so a bundle without one is undated.
- The milestone desk's records get their signatures checkpointed too, but the milestone desk has
  no signed-record download yet, so no file carries those checkpoints.
- The earliest a signature can be dated is its first checkpoint. Records signed before
  checkpoints began are dated from the first run, not from the day they were signed.

## What this does not prove

A valid record shows that Almstins signed this content and when it existed. It does not show
that the facts in it are true, that a debt is owed or paid, or who is behind any party it names.
