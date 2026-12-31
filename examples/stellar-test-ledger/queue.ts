/**
 * Example: What does PENDING mean?
 *
 * Hold a payment in the transaction queue. Inspect the same transaction by
 * hash before and after closing the ledger yourself.
 *
 * Run: deno task queue
 */
import { StellarTestLedger } from "@colibri/test-tooling/env";
import {
  Account,
  Asset,
  Keypair,
  Operation,
  TransactionBuilder,
  xdr,
} from "stellar-sdk";

// Manual mode separates admission from execution. A test can now examine
// the moment when a client has a transaction hash but no final result.
using ledger = await StellarTestLedger.create({ sequence: 50, mode: "manual" });
const sender = Keypair.random();
const destination = Keypair.random().publicKey();
ledger.fund(sender.publicKey());
const before = ledger.fund(destination);

/**
 * Read the source from the ledger instead of opening an RPC listener.
 * TransactionBuilder increments the account's current sequence for us.
 */
const key = xdr.LedgerKey.account(
  new xdr.LedgerKeyAccount({ accountId: sender.xdrAccountId() }),
);
const encoded = ledger.entry(key.toXDR("base64"));
if (!encoded) throw new Error("Missing payment source.");

const { data } = xdr.LedgerEntry.fromXdr(encoded, "base64");
if (data.type !== "account") throw new Error("Expected account data.");

const source = new Account(sender.publicKey(), data.value.seqNum.toString());

// Use the local signing domain. This disposable fixture has no upper time
// bound because the test controls exactly when the transaction will run.
const payment = new TransactionBuilder(source, {
  networkPassphrase: ledger.config.passphrase,
  fee: String(ledger.fees.base),
})
  .addOperation(
    Operation.payment({ destination, asset: Asset.native(), amount: "2.5" }),
  )
  .setTimeout(0)
  .build();
payment.sign(sender);

// An admitted envelope has a position in the queue. Submitting that same
// signed envelope again should leave the queue with a single payment.
const admission = ledger.submit(payment);
if (admission.status !== "PENDING") throw new Error("Payment was rejected.");

const duplicate = ledger.submit(payment.toXDR());
console.log("First submission and retry", admission.status, duplicate.status);
console.log("Receipt while queued", ledger.receipt(admission.hash));
if (duplicate.status !== "DUPLICATE" || ledger.pending.length !== 1) {
  throw new Error("Expected a single pending payment.");
}
if (ledger.balance(destination) !== before) throw new Error("Paid too early.");

// Closing applies the queued transaction. The receipt tells us which ledger
// included it, and the new balance tells us how much actually arrived.
ledger.closeLedger();
const receipt = ledger.receipt(admission.hash);
if (receipt?.status !== "SUCCESS") {
  throw new Error("Payment was not confirmed.");
}
if (ledger.balance(destination) !== before + 2_5000000n) {
  throw new Error("The recipient should be paid exactly once.");
}

console.log("Payment", receipt.status, "in ledger", receipt.ledger);
console.log("Remaining in queue", ledger.pending.length);
