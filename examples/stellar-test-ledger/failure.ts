/**
 * Example: What survives a failed payment?
 *
 * Submit two operations together. The first payment is affordable and the
 * second is not. Check the recipient, the source sequence and the fee after
 * the ledger records the failure.
 *
 * Run: deno task failure
 */
import { LedgerEntries, StrKey } from "@colibri/core";
import { startStellarTestLedger } from "@colibri/test-tooling/env/server";
import {
  Account,
  Asset,
  Keypair,
  Operation,
  TransactionBuilder,
  xdr,
} from "stellar-sdk";

// The payer starts with 10 XLM. Fund an existing recipient so a missing
// destination cannot be the reason for either payment to fail.
await using local = await startStellarTestLedger({ baseFee: 100 });
const { ledger, networkConfig } = local;
const payer = Keypair.random();
const accountId = payer.publicKey();
const destination = Keypair.random().publicKey();
ledger.createAccount(accountId, 10_0000000n);
const opening = ledger.fund(destination);

// The Stellar SDK returns a string. Validate the G-address so Colibri can
// distinguish a classic account from other kinds of Stellar addresses.
if (!StrKey.isValidEd25519PublicKey(accountId)) {
  throw new Error("Expected a G-address.");
}

// Read the balance and account sequence together before signing. Keep this
// record so we can compare it with the committed entry after execution.
const entries = new LedgerEntries({ networkConfig });
const before = await entries.account({ accountId });
const source = new Account(accountId, before.sequenceNumber.toString());

/**
 * Both payments share a transaction. Stellar executes the operations in
 * order and must roll back the first credit when the second one fails.
 * The inclusion fee is charged per operation, even if the payments fail.
 */
const transaction = new TransactionBuilder(source, {
  networkPassphrase: networkConfig.networkPassphrase,
  fee: String(ledger.fees.base),
})
  .addOperation(
    Operation.payment({ destination, asset: Asset.native(), amount: "1" }),
  )
  .addOperation(
    Operation.payment({ destination, asset: Asset.native(), amount: "20" }),
  )
  .setTimeout(60)
  .build();
transaction.sign(payer);

// A failed transaction can still be included in a ledger. Find its hash in
// the history an RPC consumer sees and decode the fee from its result.
const receipt = ledger.execute(transaction);
const history = ledger.rpc("getTransactions", { startLedger: receipt.ledger });
const recorded = history.transactions.find((item) =>
  item.txHash === receipt.txHash
);
if (recorded?.status !== "FAILED") {
  throw new Error("Expected a recorded failure.");
}

const result = xdr.TransactionResult.fromXdr(recorded.resultXdr, "base64");
console.log(
  "Transaction and fee in stroops",
  recorded.status,
  result.feeCharged,
);

// Neither transfer survives. The sender still paid for both operations and
// used a sequence number, so a corrected transaction needs a fresh sequence.
const after = await entries.account({ accountId });
if (ledger.balance(destination) !== opening) {
  throw new Error("A partial credit survived.");
}
if (
  result.feeCharged !== 200n ||
  before.balance - after.balance !== result.feeCharged
) {
  throw new Error("Expected only the inclusion fee to leave the account.");
}
if (after.sequenceNumber !== before.sequenceNumber + 1n) {
  throw new Error("Expected the included transaction to consume its sequence.");
}

console.log(
  "Sequence before and after",
  before.sequenceNumber,
  after.sequenceNumber,
);
