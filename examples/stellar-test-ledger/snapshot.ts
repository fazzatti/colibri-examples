/**
 * Example: Save a pending payment and finish it in a fresh ledger
 *
 * A snapshot preserves more than balances. Save a signed transaction while
 * it is still waiting, then close only the restored copy.
 *
 * Run: deno task snapshot
 */
import { StellarTestLedger } from "@colibri/test-tooling/env";
import {
  Account,
  Asset,
  Keypair,
  Operation,
  TransactionBuilder,
} from "stellar-sdk";

using original = await StellarTestLedger.create({
  mode: "manual",
  sequence: 12,
});
const payer = Keypair.random();
const destination = Keypair.random().publicKey();
original.fund(payer.publicKey());
const opening = original.fund(destination);

/**
 * A new account starts with its creation ledger in the upper 32 bits of
 * its sequence number. This shortcut only applies before its first payment.
 * For an existing account, read its current sequence as in queue.ts.
 */
const startingSequence = BigInt(original.config.sequence) << 32n;
const source = new Account(payer.publicKey(), startingSequence.toString());
const payment = new TransactionBuilder(source, {
  networkPassphrase: original.config.passphrase,
  fee: String(original.fees.base),
})
  .addOperation(
    Operation.payment({ destination, asset: Asset.native(), amount: "4" }),
  )
  .setTimeout(0)
  .build();
payment.sign(payer);

const admission = original.submit(payment);
if (admission.status !== "PENDING") {
  throw new Error("Expected a queued payment.");
}

// A fixture may contain signed envelopes. Use disposable keys and a private
// temporary file under the lesson's ignored output directory.
await Deno.mkdir(".output", { recursive: true });
const path = await Deno.makeTempFile({ dir: ".output", suffix: ".json" });

try {
  // snapshot already returns JSON text. Save it directly so a later process
  // can restore it without knowing how the ledger represents each entry.
  await Deno.writeTextFile(path, original.snapshot());
  const saved = await Deno.readTextFile(path);
  using replay = await StellarTestLedger.restore(saved);
  console.log("Pending after loading", replay.pending.length);

  // The signed envelope came with the snapshot. No new signature or second
  // submission is necessary to finish the payment.
  replay.closeLedger();
  const receipt = replay.receipt(admission.hash);
  if (receipt?.status !== "SUCCESS") throw new Error("Replay did not confirm.");
  if (replay.balance(destination) !== opening + 4_0000000n) {
    throw new Error("Expected the restored payment to credit 4 XLM.");
  }

  // Check isolation while both ledgers are still available to inspect.
  if (
    original.balance(destination) !== opening || original.pending.length !== 1
  ) {
    throw new Error("Restoring changed the original queue.");
  }

  console.log("Replay confirmed in ledger", receipt.ledger);
  console.log("Pending in the original", original.pending.length);
} finally {
  // Discard only the file created for this run, even if the check failed.
  await Deno.remove(path);
}
