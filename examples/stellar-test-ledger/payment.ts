/**
 * Example: Pay a customer through Colibri's usual RPC pipeline
 *
 * Give the application a NetworkConfig and keep the ledger on the test side.
 * The payment must appear both in the RPC receipt and in the recipient's XLM.
 *
 * Run: deno task payment
 */
import {
  createClassicTransactionPipeline,
  initializeWithFriendbot,
  LocalSigner,
} from "@colibri/core";
import { startStellarTestLedger } from "@colibri/test-tooling/env/server";
import { Asset, Operation } from "stellar-sdk";

/**
 * The server listens on a free loopback port. Its configuration pairs the
 * local RPC and Friendbot URLs with the passphrase used to sign transactions.
 * Leaving this scope closes the listener and releases its ledger.
 */
await using local = await startStellarTestLedger({ preset: "testnet" });
const { ledger, networkConfig } = local;
console.log("Local RPC", networkConfig.rpcUrl);

// Fund the sender through the same Friendbot call an application would use.
// Passing the RPC settings lets Colibri wait for the account to become visible.
using sender = LocalSigner.generateRandom();
await initializeWithFriendbot(
  networkConfig.friendbotUrl,
  sender.publicKey(),
  networkConfig,
);

// The test already owns the ledger. It can prepare a recipient directly,
// without making a second HTTP request.
using recipient = LocalSigner.generateRandom();
const destination = recipient.publicKey();
const before = ledger.fund(destination);

/**
 * This is the application code. The source signs and pays the inclusion fee
 * in stroops. A classic payment expresses the transfer itself in decimal XLM.
 * The ledger closes automatically so the pipeline can wait for confirmation.
 */
const pay = createClassicTransactionPipeline({ networkConfig });
const payment = await pay({
  operations: [
    Operation.payment({ destination, asset: Asset.native(), amount: "3.25" }),
  ],
  config: {
    source: sender.publicKey(),
    signers: [sender],
    fee: { base: "100" },
    timeout: 60,
  },
});

// Look up exactly the transaction Colibri submitted. The recipient should
// receive all 3.25 XLM because the sender paid the fee separately.
const receipt = ledger.receipt(payment.hash);
if (receipt?.status !== "SUCCESS") throw new Error("Payment did not settle.");

const after = ledger.balance(destination);
if (after !== before + 3_2500000n) {
  throw new Error("Unexpected payment amount.");
}

console.log("Confirmed in ledger", receipt.ledger);
console.log("Recipient gained", after - before, "stroops");
