/**
 * Example: Can a signed payment still be submitted after a delay?
 *
 * Try a payment on each side of its deadline. Use ledger time throughout
 * so the outcome is independent of the wall clock on the test machine.
 *
 * Run: deno task expiry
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

// Start from a fixed Unix timestamp. The local ledger normally adds five
// seconds at each close, leaving time for the first branch to pay.
using ledger = await StellarTestLedger.create({ timestamp: 1_700_000_000 });
const payer = Keypair.random();
const destination = Keypair.random().publicKey();
const opening = ledger.fund(payer.publicKey());
ledger.fund(destination);

// This is the payer's first transaction. Its initial sequence comes from
// the ledger where we created the account, shifted left by 32 bits.
const sequence = BigInt(ledger.config.sequence) << 32n;
const source = new Account(payer.publicKey(), sequence.toString());

/**
 * setTimeout uses the machine's clock. Here the absolute deadline needs to
 * follow our virtual clock, so use setTimebounds with Unix seconds instead.
 */
const start = Number(ledger.rpc("getLatestLedger").closeTime);
const deadline = start + 30;
const payment = new TransactionBuilder(source, {
  networkPassphrase: ledger.config.passphrase,
  fee: String(ledger.fees.base),
})
  .addOperation(
    Operation.payment({ destination, asset: Asset.native(), amount: "1" }),
  )
  .setTimebounds(0, deadline)
  .build();
payment.sign(payer);

// Fork before spending the sequence. Otherwise the second attempt could
// fail simply because this payment was already included.
using delayed = ledger.fork();
const timely = ledger.execute(payment);
if (timely.status !== "SUCCESS") throw new Error("The on-time payment failed.");
console.log("Payment included at", timely.createdAt, "deadline", deadline);

// Move beyond the deadline and publish that clock in a closed header.
// Rejection happens at admission, before fees or a receipt can be applied.
delayed.advanceTime(31n);
delayed.closeLedger();
const late = delayed.submit(payment);
if (late.status !== "ERROR" || !late.errorResultXdr) {
  throw new Error("Expected an expired transaction.");
}

// Decode the actual protocol result. Check the rejection reason as well as
// the balance so a different failure cannot silently satisfy the test.
const rejected = xdr.TransactionResult.fromXdr(late.errorResultXdr, "base64");
console.log("Late payment", rejected.result.type);
if (
  rejected.result.type !== "txTooLate" ||
  delayed.balance(payer.publicKey()) !== opening
) {
  throw new Error("The expired payment should be rejected without a charge.");
}
