/**
 * Example: Restore an archived Soroban contract instance
 *
 * Give a local Stellar Asset Contract a short lifetime. Watch it disappear
 * from live RPC reads, then bring it back with a signed restoreFootprint.
 *
 * Run: deno task archive
 */
import { startStellarTestLedger } from "@colibri/test-tooling/env/server";
import {
  Asset,
  Contract,
  Keypair,
  Operation,
  rpc,
  SorobanDataBuilder,
  TransactionBuilder,
} from "stellar-sdk";

// The payer covers both deployment and restoration. The native asset
// contract has a deterministic address derived from XLM and this network.
await using local = await startStellarTestLedger({
  sequence: 45,
  preset: "testnet",
});
const { networkConfig, ledger } = local;
const payer = Keypair.random();
ledger.fund(payer.publicKey());

const client = new rpc.Server(networkConfig.rpcUrl, {
  allowHttp: networkConfig.allowHttp,
});
const options = {
  fee: String(ledger.fees.base),
  networkPassphrase: networkConfig.networkPassphrase,
};

// Create the instance using the built-in asset executable. No separate
// contract Wasm is required. Preparation adds the Soroban resource budget.
const asset = Asset.native();
const deployer = await client.getAccount(payer.publicKey());
const draft = new TransactionBuilder(deployer, options)
  .addOperation(Operation.createStellarAssetContract({ asset }))
  .setTimeout(60)
  .build();
const deployment = await client.prepareTransaction(draft);
deployment.sign(payer);

const deployed = ledger.execute(deployment);
if (deployed.status !== "SUCCESS") {
  throw new Error("Failed to create the XLM contract.");
}

/**
 * The instance's key identifies its persistent storage. Rewrite the full
 * entry as a test fixture so its last live ledger is 47. Real clients
 * cannot shorten a contract's lifetime with a transaction.
 */
const contract = new Contract(
  asset.contractId(networkConfig.networkPassphrase),
);
const key = contract.getFootprint();
const encodedKey = key.toXDR("base64");
const entry = ledger.entry(encodedKey);
if (!entry) throw new Error("Missing XLM contract instance.");

ledger.putEntry(entry, 47);
ledger.closeLedger();
const lastLive = await client.getLedgerEntries(key);
if (lastLive.entries[0]?.liveUntilLedgerSeq !== 47) {
  throw new Error("Expected the instance to remain live through ledger 47.");
}
console.log("Last live ledger", lastLive.latestLedger);

// The last live ledger is inclusive. At the next close RPC no longer
// returns the instance, but the test can still inspect its archived XDR.
ledger.closeLedger();
const expired = await client.getLedgerEntries(key);
if (expired.entries.length || !ledger.archivedEntry(encodedKey)) {
  throw new Error("Expected the instance to be archived.");
}
console.log("Archived in ledger", expired.latestLedger);

/**
 * A restore operation names the keys to resurrect in its read-write
 * footprint. Fetch the payer's sequence again because deployment used
 * the previous transaction number. Prepare before signing to include rent.
 */
const footprint = new SorobanDataBuilder().setReadWrite([key]).build();
const source = await client.getAccount(payer.publicKey());
const restore = new TransactionBuilder(source, options)
  .setSorobanData(footprint)
  .addOperation(Operation.restoreFootprint({}))
  .setTimeout(60)
  .build();
const prepared = await client.prepareTransaction(restore);
prepared.sign(payer);

// Auto-close makes the result available immediately on this local network.
// Check the new lifetime and the archive separately from transaction status.
const submission = await client.sendTransaction(prepared);
const receipt = await client.getTransaction(submission.hash);
if (receipt.status !== "SUCCESS") throw new Error("Restoration failed.");

const restored = await client.getLedgerEntries(key);
const newLifetime = restored.entries[0]?.liveUntilLedgerSeq;
if (
  !newLifetime || newLifetime <= receipt.ledger ||
  ledger.archivedEntry(encodedKey)
) {
  throw new Error("The restored instance should be live again.");
}

console.log(
  "Restored in ledger",
  receipt.ledger,
  "and live through",
  newLifetime,
);
