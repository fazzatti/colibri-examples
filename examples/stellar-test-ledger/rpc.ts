/**
 * Example: Serve a prepared fork to an existing Stellar client
 *
 * The client submits over HTTP. The test decides when to close the ledger
 * and can inspect the branch even after the listener has gone away.
 *
 * Run: deno task rpc
 */
import { StellarTestLedger } from "@colibri/test-tooling/env";
import { startStellarTestLedger } from "@colibri/test-tooling/env/server";
import {
  Asset,
  Keypair,
  Operation,
  rpc,
  TransactionBuilder,
} from "stellar-sdk";

// Prepare the shared state before any client connects. Each test could
// borrow its own copy without funding another pair of accounts.
using original = await StellarTestLedger.create({ sequence: 80 });
const payer = Keypair.random();
const recipient = Keypair.random().publicKey();
original.fund(payer.publicKey());
const initial = original.fund(recipient);

// Manual mode on this fork gives the test control over confirmation.
using branch = original.fork();
branch.manual();

{
  // Passing an existing ledger makes the listener a borrower. The inner
  // scope releases the port while leaving ownership of the fork with us.
  await using service = await startStellarTestLedger({ ledger: branch });
  const { networkConfig } = service;
  const client = new rpc.Server(networkConfig.rpcUrl, {
    allowHttp: networkConfig.allowHttp,
  });

  // Build against the account the client actually sees over RPC. The
  // server's passphrase keeps the signature in the same local domain.
  const source = await client.getAccount(payer.publicKey());
  const transfer = new TransactionBuilder(source, {
    networkPassphrase: networkConfig.networkPassphrase,
    fee: "100",
  })
    .addOperation(
      Operation.payment({
        destination: recipient,
        asset: Asset.native(),
        amount: "6",
      }),
    )
    .setTimeout(60)
    .build();
  transfer.sign(payer);

  // A blocking send-and-wait helper would wait for a close that only our
  // test can trigger. Split submission from polling to see the pending state.
  const submission = await client.sendTransaction(transfer);
  const waiting = await client.getTransaction(submission.hash);
  console.log("Admission and first lookup", submission.status, waiting.status);
  if (submission.status !== "PENDING" || waiting.status !== "NOT_FOUND") {
    throw new Error("Expected a pending transaction without a receipt.");
  }

  // Close from the test side and look up the same hash from the client side.
  branch.closeLedger();
  const confirmed = await client.getTransaction(submission.hash);
  if (confirmed.status !== "SUCCESS") {
    throw new Error("Payment did not settle.");
  }
  console.log("Confirmed over RPC in ledger", confirmed.ledger);
}

// Reading both copies after the server closes proves that the port and the
// ledger have independent lifetimes, and that the parent was never charged.
if (
  branch.balance(recipient) !== initial + 6_0000000n ||
  original.balance(recipient) !== initial
) {
  throw new Error("Only the served fork should have received the payment.");
}
console.log(
  "Parent and fork in stroops",
  original.balance(recipient),
  branch.balance(recipient),
);
