/**
 * Example: Repeat a fee experiment with another network's settings
 *
 * A preset supplies protocol settings to an empty local ledger. Loading new
 * settings lets us compare a proposed change while keeping our own accounts.
 *
 * Run: deno task settings
 */
import { StellarTestLedger } from "@colibri/test-tooling/env";
import { Keypair } from "stellar-sdk";

// Start both ledgers locally. The preset selects configuration, while the
// passphrase defines which signatures the ledger accepts.
using reference = await StellarTestLedger.create({ preset: "mainnet" });
using experiment = await StellarTestLedger.create({
  preset: "testnet",
  passphrase: "Local pricing exercise",
});
const account = Keypair.random().publicKey();
const opening = experiment.fund(account);

/**
 * Model a pricing change on the reference ledger. Soroban charges for work
 * in several dimensions. Here we change only the rate per 10,000 CPU
 * instructions, leaving the inclusion fee and other rates alone.
 */
const previousRate = experiment.fees.instructions;
const proposedRate = previousRate + 25;
reference.setFees({ instructions: proposedRate });

// Ask for the protocol's configuration keys, read their XDR through RPC and
// import the complete response. This transfers settings including storage
// costs and archival parameters, without copying the other ledger's state.
const request = experiment.settingsRequest();
const settings = reference.rpc("getLedgerEntries", request);
experiment.loadSettings(settings);

const network = experiment.rpc("getNetwork");
console.log("Configuration entries loaded", settings.entries.length);
console.log(
  "Instruction price before and after",
  previousRate,
  experiment.fees.instructions,
);
console.log("Signing domain", network.passphrase);

if (experiment.fees.instructions !== proposedRate) {
  throw new Error("Rate did not change.");
}
if (
  network.passphrase !== "Local pricing exercise" ||
  experiment.balance(account) !== opening
) {
  throw new Error("Loading settings changed the signing domain or account.");
}
