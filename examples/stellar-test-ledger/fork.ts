/**
 * Example: How much would this payment cost under a different fee schedule?
 *
 * Sign once, execute on two forks and compare balances with the untouched
 * parent. A fork lets us change the price without changing the transaction.
 *
 * Run: deno task fork
 */
import { startStellarTestLedger } from "@colibri/test-tooling/env/server";
import {
  Asset,
  Keypair,
  Operation,
  rpc,
  TransactionBuilder,
  xdr,
} from "stellar-sdk";

// Build a common starting point. The server gives a regular Stellar client
// access to the source account and its current sequence.
await using local = await startStellarTestLedger({ baseFee: 100 });
const { ledger, networkConfig } = local;
const sender = Keypair.random();
const destination = Keypair.random().publicKey();
const opening = ledger.fund(sender.publicKey());
ledger.fund(destination);

const client = new rpc.Server(networkConfig.rpcUrl, {
  allowHttp: networkConfig.allowHttp,
});
const source = await client.getAccount(sender.publicKey());

/**
 * Offer up to 1,000 stroops for this single classic operation. A bid above
 * both inclusion floors lets us compare what the sender actually pays.
 */
const payment = new TransactionBuilder(source, {
  networkPassphrase: networkConfig.networkPassphrase,
  fee: "1000",
})
  .addOperation(
    Operation.payment({ destination, asset: Asset.native(), amount: "1" }),
  )
  .setTimeout(60)
  .build();
payment.sign(sender);

// Each fork inherits the same balances, sequence numbers and signing domain.
// Both can accept this envelope independently. Only one has a higher floor.
using standard = ledger.fork();
using expensive = ledger.fork();
expensive.setBaseFee(300);

const first = standard.execute(payment);
const second = expensive.execute(payment);
if (first.status !== "SUCCESS" || second.status !== "SUCCESS") {
  throw new Error("Both forks should include the payment.");
}

// The signed bid stays the same. Decode the result from each ledger to see
// the fee that network charged for inclusion.
const normalFee =
  xdr.TransactionResult.fromXdr(first.resultXdr, "base64").feeCharged;
const higherFee =
  xdr.TransactionResult.fromXdr(second.resultXdr, "base64").feeCharged;
console.log("Fees in stroops", normalFee, higherFee);

const normalBalance = standard.balance(sender.publicKey());
const higherCostBalance = expensive.balance(sender.publicKey());
if (
  normalBalance !== opening - 1_0000000n - normalFee ||
  higherCostBalance !== opening - 1_0000000n - higherFee
) {
  throw new Error(
    "The balances should reflect the payment and each branch's fee.",
  );
}

// We only read from the parent. No payment, fee or receipt should appear there.
if (
  ledger.balance(sender.publicKey()) !== opening || ledger.receipt(first.txHash)
) {
  throw new Error("A fork changed its parent.");
}

console.log("Extra cost in stroops", normalBalance - higherCostBalance);
console.log("Parent balance in stroops", ledger.balance(sender.publicKey()));
