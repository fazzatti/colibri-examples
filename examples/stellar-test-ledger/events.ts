/**
 * Example: Find the event emitted by a specific invocation
 *
 * Deploy a counter and listen for a change from this particular instance.
 * The local RPC lets us check what an event consumer would actually receive.
 *
 * Run: deno task events
 */
import {
  Contract,
  Event,
  LocalSigner,
  SorobanType,
  type TransactionConfig,
} from "@colibri/core";
import { startStellarTestLedger } from "@colibri/test-tooling/env/server";

// Give the signer enough XLM to pay for uploading and invoking the contract.
await using local = await startStellarTestLedger();
const { ledger, networkConfig } = local;
using signer = LocalSigner.generateRandom();
ledger.fund(signer.publicKey());
const config: TransactionConfig = {
  source: signer.publicKey(),
  signers: [signer],
  fee: { base: "100" },
  timeout: 60,
};

// The Rust contract declares CountChanged in its specification. Deploy the
// checked-in Wasm so the event filter can also identify the emitting address.
const wasm = await Deno.readFile(
  new URL("../contract-bindings/contract/counter.wasm", import.meta.url),
);
const counter = new Contract({ networkConfig, contractConfig: { wasm } });
await counter.loadSpecFromWasm();
await counter.uploadWasm(config);
await counter.deploy({ config });

/**
 * The action is an indexed topic, so RPC can filter it before returning a
 * page. The old and new counts are payload fields that we decode locally.
 */
const changed = counter.events.get("CountChanged");
const increments = changed.toEventFilter({
  action: SorobanType.Symbol.from("increment"),
});

// Only a committed invocation leaves an event in the ledger's history.
const increment = await counter.invoke({
  method: "increment",
  methodArgs: { by: 5 },
  config,
});

// Start at the confirmed ledger and match the transaction hash. An indexer
// can retry this read without accidentally sending another increment.
const page = await counter.rpc.getEvents({
  startLedger: increment.ledger,
  filters: [increments.toRawEventFilter()],
  limit: 10,
});
const occurrence = page.events.find((event) => event.txHash === increment.hash);
if (!occurrence) throw new Error("The increment event was missing from RPC.");

// Colibri checks the occurrence against the declared event layout before
// exposing the Rust fields as native values.
const event = Event.fromEventResponse(occurrence);
const change = changed.fromEvent(event);
console.log("Action", change.get("action"));
console.log(
  "Old and new count",
  change.get("old_count"),
  change.get("new_count"),
);

if (change.get("old_count") !== 0 || change.get("new_count") !== 5) {
  throw new Error("Unexpected counter event.");
}
