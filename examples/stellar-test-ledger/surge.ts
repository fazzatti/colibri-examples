/**
 * Example: Compete for the last place in a ledger
 *
 * Queue two payments from different accounts. There is room for both in
 * memory but only a single classic operation can enter each close.
 *
 * Run: deno task surge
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

// Capacity limits admission to the queue. The surge limit determines how
// much work can leave that queue at a single close.
using ledger = await StellarTestLedger.create({
  mode: "manual",
  capacity: 2,
  baseFee: 100,
  surge: { classicOperations: 1 },
});
const destination = Keypair.random().publicKey();
const opening = ledger.fund(destination);

/**
 * Submit the cheaper payment first. Each payer is a fresh account, so the
 * bids can compete without depending on each other's sequence numbers.
 * The creation ledger occupies the upper 32 bits of a new account sequence.
 */
const startingSequence = BigInt(ledger.config.sequence) << 32n;
for (const bid of ["200", "500"]) {
  const payer = Keypair.random();
  ledger.fund(payer.publicKey());

  const source = new Account(payer.publicKey(), startingSequence.toString());
  const payment = new TransactionBuilder(source, {
    networkPassphrase: ledger.config.passphrase,
    fee: bid,
  })
    .addOperation(
      Operation.payment({ destination, asset: Asset.native(), amount: "1" }),
    )
    .setTimeout(0)
    .build();
  payment.sign(payer);

  const admission = ledger.submit(payment);
  if (admission.status !== "PENDING") {
    throw new Error("Expected both bids in the queue.");
  }

  console.log("Queued bid in stroops", bid, admission.hash);
}

// With demand above capacity the higher bid wins. Read the charge from the
// result XDR. A transaction's signed fee only tells us its maximum bid.
const [winner] = ledger.closeLedger();
if (winner?.status !== "SUCCESS") {
  throw new Error("Expected a winning payment.");
}

const winningResult = xdr.TransactionResult.fromXdr(winner.resultXdr, "base64");
console.log("First close", winner.txHash, "charged", winningResult.feeCharged);
console.log("Waiting for the next close", ledger.pending.length);

// The other payment stays queued. When it has no competition, its 200-stroop
// bid clears at the base fee of 100 stroops.
const [deferred] = ledger.closeLedger();
if (deferred?.status !== "SUCCESS") {
  throw new Error("Missing deferred payment.");
}

const laterResult = xdr.TransactionResult.fromXdr(deferred.resultXdr, "base64");
console.log("Next close", deferred.txHash, "charged", laterResult.feeCharged);

if (winningResult.feeCharged !== 500n || laterResult.feeCharged !== 100n) {
  throw new Error("Unexpected inclusion prices.");
}
if (ledger.balance(destination) !== opening + 2_0000000n) {
  throw new Error("Both payments should have arrived.");
}

// The RPC aggregates effective inclusion fees per operation. Its range
// reflects what each payment paid, including the lower price at the next close.
const stats = ledger.rpc("getFeeStats");
const classic = stats.inclusionFee;
console.log("Lowest and highest charges in stroops", classic.min, classic.max);
