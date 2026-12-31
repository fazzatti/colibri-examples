/**
 * Example: Copy a single contract code entry with its original lifetime
 *
 * A snapshot carries the entire ledger. Here we need only the uploaded code
 * and its matching time-to-live entry to reproduce a storage issue.
 *
 * Run: deno task fixtures
 */
import {
  buildContractCodeLedgerKey,
  buildTtlLedgerKey,
  Contract,
  LocalSigner,
} from "@colibri/core";
import { StellarTestLedger } from "@colibri/test-tooling/env";
import { startStellarTestLedger } from "@colibri/test-tooling/env/server";
import { hash } from "stellar-sdk";

// Upload the counter to obtain a genuine code entry. This lesson examines
// stored bytecode, so there is no need to deploy a particular instance.
await using origin = await startStellarTestLedger({ sequence: 20 });
using uploader = LocalSigner.generateRandom();
origin.ledger.fund(uploader.publicKey());

const wasm = await Deno.readFile(
  new URL("../contract-bindings/contract/counter.wasm", import.meta.url),
);
const contract = new Contract({
  networkConfig: origin.networkConfig,
  contractConfig: { wasm },
});
await contract.uploadWasm({
  source: uploader.publicKey(),
  signers: [uploader],
  fee: { base: "100" },
  timeout: 60,
});

/**
 * The code key uses the Wasm hash. Stellar stores the lifetime separately,
 * keyed by a hash of that ledger key. Let Colibri build both keys so we do
 * not accidentally use the Wasm hash a second time.
 */
const codeKey = buildContractCodeLedgerKey({ hash: hash(wasm) });
const ttlKey = buildTtlLedgerKey({ key: codeKey });
const codeXdr = codeKey.toXDR("base64");
const ttlXdr = ttlKey.toXDR("base64");

// entry returns the complete LedgerEntry XDR needed to seed another ledger.
// The data field from getLedgerEntries alone would omit that outer record.
const code = origin.ledger.entry(codeXdr);
const ttl = origin.ledger.entry(ttlXdr);
if (!code || !ttl) throw new Error("Expected the code and its TTL.");

// Copy the exact pair. A smaller fixture keeps unrelated accounts, history
// and transactions out of the reproduction.
const latest = origin.ledger.rpc("getLatestLedger");
using live = await StellarTestLedger.create({ sequence: latest.sequence });
live.putEntryWithTtl(code, ttl);
if (live.entry(codeXdr) !== code || live.entry(ttlXdr) !== ttl) {
  throw new Error("Expected an exact copy of both entries.");
}

const query = { keys: [codeXdr] };
const [stored] = live.rpc("getLedgerEntries", query).entries;
console.log("Copied code is live through", stored.liveUntilLedgerSeq);
console.log("Uploader in the new ledger", live.balance(uploader.publicKey()));

// If expiry itself is the precondition, seed an archived copy with a last
// live ledger in the past. RPC should omit it from current-state reads.
using expired = await StellarTestLedger.create({
  sequence: latest.sequence + 1,
});
expired.putArchivedEntry(code, latest.sequence);
const current = expired.rpc("getLedgerEntries", query);
if (current.entries.length || expired.archivedEntry(codeXdr) !== code) {
  throw new Error("Expected the code only in the archive.");
}

console.log("Live RPC matches for archived code", current.entries.length);
