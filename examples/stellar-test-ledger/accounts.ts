/**
 * Example: When does a Stellar account exist?
 *
 * Generate an address, give it a balance and look up the same account by its
 * ledger key. Everything happens in this process, without opening a port.
 *
 * Run: deno task accounts
 */
import { StellarTestLedger } from "@colibri/test-tooling/env";
import { Keypair, xdr } from "stellar-sdk";

/**
 * Set the opening ledger and the amount this network's Friendbot hands out.
 * Stellar records XLM as whole stroops. The separators show seven decimal
 * places, so 25_0000000 stroops represent 25 XLM.
 */
using ledger = await StellarTestLedger.create({
  sequence: 25,
  funding: 25_0000000,
});

// Generating keys creates an address we control. The ledger has no record
// for that address until we create or fund an account.
const customer = Keypair.random();
const address = customer.publicKey();
console.log("Before funding", ledger.balance(address));

// fund uses the configured Friendbot balance. For a specific starting balance,
// createAccount lets us set up a second account directly in stroops.
const funded = ledger.fund(address);
const merchant = Keypair.random().publicKey();
ledger.createAccount(merchant, 5_0000000n);
console.log(
  "Customer and merchant in stroops",
  funded,
  ledger.balance(merchant),
);

/**
 * The same public key also identifies the account in Stellar's binary wire
 * format, XDR. A LedgerKey identifies a record. A LedgerEntry contains the
 * record, including the balance and transaction sequence number.
 */
const key = xdr.LedgerKey.account(
  new xdr.LedgerKeyAccount({ accountId: customer.xdrAccountId() }),
);
const encoded = ledger.entry(key.toXDR("base64"));
if (!encoded) throw new Error("Expected a funded account entry.");

const entry = xdr.LedgerEntry.fromXdr(encoded, "base64");
if (entry.data.type !== "account") throw new Error("Expected account data.");

// The current sequence belongs to this account. The next transaction from
// this source will use the next sequence, independently of the ledger height.
const account = entry.data.value;
if (account.balance !== funded) throw new Error("Account balances disagree.");

console.log("Ledger sequence", ledger.rpc("getLatestLedger").sequence);
console.log("Account sequence", account.seqNum);
