/**
 * Example: What does a successful Soroban simulation change?
 *
 * Run the repository's Rust counter through Colibri, first as a preview
 * and then as a signed invocation. Read the stored value after each call.
 *
 * Run: deno task counter
 */
import { Contract, LocalSigner, type TransactionConfig } from "@colibri/core";
import { startStellarTestLedger } from "@colibri/test-tooling/env/server";

// The deployer pays for storing code, creating the instance and invoking it.
// Local funding gives the signer an account without contacting Testnet.
await using local = await startStellarTestLedger({ preset: "testnet" });
const { networkConfig, ledger } = local;
using deployer = LocalSigner.generateRandom();
ledger.fund(deployer.publicKey());

// The inclusion bid is in stroops. Colibri simulates each Soroban transaction
// to calculate its resources and assemble it before asking for a signature.
const config: TransactionConfig = {
  source: deployer.publicKey(),
  signers: [deployer],
  fee: { base: "100" },
  timeout: 60,
};

/**
 * This small Wasm is the guest contract. The ledger has already loaded its
 * own Wasm containing the Soroban host that runs the guest. Read the
 * contract's specification so Colibri can encode its named arguments.
 */
const wasm = await Deno.readFile(
  new URL("../contract-bindings/contract/counter.wasm", import.meta.url),
);
const counter = new Contract({ networkConfig, contractConfig: { wasm } });
await counter.loadSpecFromWasm();

// Upload stores code under its hash. Deployment gives this counter its own
// address and its own instance storage, initially empty.
await counter.uploadWasm(config);
await counter.deploy({ config });
console.log("Local counter", counter.getContractId());

// read can simulate even a method that writes storage. The host runs the
// increment, then discards the proposed changes when the simulation ends.
const methodArgs = { by: 3 };
const preview = await counter.read({ method: "increment", methodArgs });

// increment returns Rust's Result type, so a successful preview contains
// an Ok value. get_count returns the stored integer directly.
const afterSimulation = await counter.read({ method: "get_count" });
console.log("Simulated increment", preview);
console.log("Stored after simulation", afterSimulation);

// Submit the same arguments through the signed transaction pipeline. Read
// the state again so a successful response alone cannot mask a missing write.
const committed = await counter.invoke({
  method: "increment",
  methodArgs,
  config,
});
const afterCommit = await counter.read({ method: "get_count" });
if (afterSimulation !== 0 || afterCommit !== 3) {
  throw new Error("Only the signed increment should change storage.");
}

console.log("Increment in ledger", committed.ledger);
console.log("Stored after submission", afterCommit);
