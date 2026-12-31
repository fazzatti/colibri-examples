/**
 * Example: Issue an asset and inspect the holder's trustline
 *
 * A classic asset is identified by its code and its issuer. The holder
 * chooses how much to accept before the issuer sends the first payment.
 *
 * Run: deno task trustline
 */
import {
  buildTrustlineLedgerKey,
  createClassicTransactionPipeline,
  LedgerEntries,
  LocalSigner,
} from "@colibri/core";
import { startStellarTestLedger } from "@colibri/test-tooling/env/server";
import { Asset, Operation } from "stellar-sdk";

// Both accounts need XLM. In particular the holder needs enough reserve to
// support a trustline in addition to the account itself.
await using local = await startStellarTestLedger();
const { ledger, networkConfig } = local;
using issuer = LocalSigner.generateRandom();
using holder = LocalSigner.generateRandom();
ledger.fund(issuer.publicKey());
ledger.fund(holder.publicKey());

// Ask Colibri for the precise ledger key before submitting anything. A
// funded account does not automatically have a balance in every asset.
const asset = new Asset("COFFEE", issuer.publicKey());
const key = buildTrustlineLedgerKey({ accountId: holder.publicKey(), asset });
const entries = new LedgerEntries({ networkConfig });
console.log("Before opening the trustline", await entries.get(key));

/**
 * Operations run in order. The holder opens a line with a limit of 50
 * COFFEE. The issuer then issues 12.5 COFFEE by paying from its own account.
 * The second operation has an explicit source, so both parties must sign.
 * The holder supplies the transaction sequence and pays for both operations.
 */
const issue = createClassicTransactionPipeline({ networkConfig });
const transfer = await issue({
  operations: [
    Operation.changeTrust({ asset, limit: "50" }),
    Operation.payment({
      source: issuer.publicKey(),
      destination: holder.publicKey(),
      asset,
      amount: "12.5",
    }),
  ],
  config: {
    source: holder.publicKey(),
    signers: [holder, issuer],
    fee: { base: "100" },
    timeout: 60,
  },
});

// Query the same key through local RPC. The balance is what the holder owns,
// while the limit is the most this trustline will accept. Both use 7 decimals.
const line = await entries.get(key);
if (!line) {
  throw new Error("Expected a funded trustline after both operations.");
}
if (line.balance !== 12_5000000n || line.limit !== 50_0000000n) {
  throw new Error("Unexpected trustline balance or limit.");
}

console.log("Issued in ledger", transfer.ledger);
console.log("COFFEE balance and limit in base units", line.balance, line.limit);
