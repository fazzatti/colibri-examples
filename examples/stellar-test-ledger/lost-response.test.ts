/**
 * Example: Did a payment land when the RPC returned an error?
 *
 * Exercise both sides of a transport failure with the very same signed
 * transaction. Each test step gets an independent copy of the starting state.
 *
 * Run: deno task test
 */
import { assertEquals } from "@std/assert";
import { StellarTestLedger } from "@colibri/test-tooling/env";
import {
  Account,
  Asset,
  Keypair,
  Operation,
  TransactionBuilder,
} from "stellar-sdk";

Deno.test("Recover a payment after an HTTP 503", async (test) => {
  using original = await StellarTestLedger.create();
  const payer = Keypair.random();
  const destination = Keypair.random().publicKey();
  original.fund(payer.publicKey());
  const opening = original.fund(destination);

  // This account has never submitted a transaction. Its starting sequence
  // is the creation ledger shifted into the upper half of a 64-bit number.
  const sequence = BigInt(original.config.sequence) << 32n;
  const account = new Account(payer.publicKey(), sequence.toString());
  const payment = new TransactionBuilder(account, {
    networkPassphrase: original.config.passphrase,
    fee: String(original.fees.base),
  })
    .addOperation(
      Operation.payment({ destination, asset: Asset.native(), amount: "2" }),
    )
    .setTimeout(0)
    .build();
  payment.sign(payer);

  // Save the hash before sending. Even when the HTTP reply is lost, the
  // client already knows which transaction to ask the ledger about.
  const hash = payment.hash().toHex();
  const envelope = payment.toXDR();
  const request = new Request("http://127.0.0.1/rpc", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "sendTransaction",
      params: { transaction: envelope },
    }),
  });

  await test.step("the request never reached the ledger", async () => {
    using ledger = original.fork();

    // Drop the request before execution. The local fixture lets us guarantee
    // that no other payments or pending submissions exist in this branch.
    ledger.failNext();
    const response = await ledger.handle(request.clone());
    assertEquals(response.status, 503);
    assertEquals(ledger.receipt(hash), undefined);
    assertEquals(ledger.balance(destination), opening);

    // Retry the exact signed bytes. A live network can still have a pending
    // transaction when a lookup returns NOT_FOUND, so keep the same hash.
    const retry = ledger.submit(envelope);
    assertEquals(retry.hash, hash);
    assertEquals(ledger.receipt(hash)?.status, "SUCCESS");
    assertEquals(ledger.balance(destination), opening + 2_0000000n);
  });

  await test.step("the ledger applied the payment but the reply was lost", async () => {
    using ledger = original.fork();

    // Passing true moves the failure to after processing. The client sees
    // the same HTTP status as before, even though the payment has settled.
    ledger.failNext(true);
    const response = await ledger.handle(request);
    assertEquals(response.status, 503);

    // Reconcile by hash. A second payment with a fresh sequence could charge
    // the payer again, so this branch finishes without another submission.
    assertEquals(ledger.receipt(hash)?.status, "SUCCESS");
    assertEquals(ledger.balance(destination), opening + 2_0000000n);
  });
});
