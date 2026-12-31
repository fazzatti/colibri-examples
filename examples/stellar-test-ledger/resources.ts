/**
 * Example: What is the cost of uploading a contract?
 *
 * Compare the same Soroban simulation at two CPU prices. Then upload the
 * code on the original ledger and inspect the actual work and fee charged.
 *
 * Run: deno task resources
 */
import { startStellarTestLedger } from "@colibri/test-tooling/env/server";
import { Keypair, Operation, rpc, TransactionBuilder, xdr } from "stellar-sdk";

// Use the protocol settings from the Testnet preset. The account and RPC
// server both belong to this disposable local network.
await using local = await startStellarTestLedger({ preset: "testnet" });
const { ledger, networkConfig } = local;
const uploader = Keypair.random();
ledger.fund(uploader.publicKey());

const client = new rpc.Server(networkConfig.rpcUrl, {
  allowHttp: networkConfig.allowHttp,
});
const source = await client.getAccount(uploader.publicKey());

// The draft identifies the work to simulate. The resource limits and storage
// footprint are still missing, so it is too early to sign this transaction.
const wasm = await Deno.readFile(
  new URL("../contract-bindings/contract/counter.wasm", import.meta.url),
);
const upload = new TransactionBuilder(source, {
  networkPassphrase: networkConfig.networkPassphrase,
  fee: String(ledger.fees.base),
})
  .addOperation(Operation.uploadContractWasm({ wasm }))
  .setTimeout(60)
  .build();

// Simulate on a fork with a higher price per 10,000 instructions. The code,
// arguments, source sequence and storage are identical in both experiments.
using alternative = ledger.fork();
alternative.setFees({ instructions: ledger.fees.instructions * 2 });
const baseline = ledger.simulate(upload);
const repriced = alternative.simulate(upload);
if (
  !baseline.cost || !baseline.minResourceFee || !repriced.cost ||
  !repriced.minResourceFee
) {
  throw new Error(
    baseline.error ?? repriced.error ?? "Missing resource quote.",
  );
}

// Changing a unit price should change the fee quote without changing the
// amount of CPU work. Other prices stay fixed, so the total need not double.
console.log(
  "Simulated CPU instructions",
  baseline.cost.cpuInsns,
  repriced.cost.cpuInsns,
);
console.log(
  "Resource quotes in stroops",
  baseline.minResourceFee,
  repriced.minResourceFee,
);
if (
  baseline.cost.cpuInsns !== repriced.cost.cpuInsns ||
  BigInt(repriced.minResourceFee) <= BigInt(baseline.minResourceFee)
) {
  throw new Error("Expected the same work at a higher price.");
}

/**
 * Have the Stellar client prepare the draft on the original network.
 * Sign the assembled envelope, then execute it directly on the ledger
 * behind that same endpoint. The fork still contains no uploaded code.
 */
const prepared = await client.prepareTransaction(upload);
prepared.sign(uploader);
const receipt = ledger.execute(prepared);
if (receipt.status !== "SUCCESS") throw new Error("Upload failed.");

// The host counters report actual work. The transaction result includes
// both inclusion and resource fees, after any resource fee refund.
const usage = ledger.hostMetrics(receipt.txHash);
if (!usage) throw new Error("Missing host metrics for the upload.");

const result = xdr.TransactionResult.fromXdr(receipt.resultXdr, "base64");
console.log("Executed CPU instructions", usage.cpu_insn);
console.log(
  "Memory and ledger writes in bytes",
  usage.mem_byte,
  usage.ledger_write_byte,
);
console.log("Total charged in stroops", result.feeCharged);
