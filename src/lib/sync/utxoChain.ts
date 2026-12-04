/**
 * The two chains the Esplora-style sync covers (src/lib/sync/syncBtcAddress.ts). Kept in a file of
 * its own with no imports, so a React island or a types-only module can name a chain without
 * pulling in the sync code, the database and the price providers.
 */
export type UtxoChain = 'bitcoin' | 'litecoin';
