/**
 * Example: Advance a clock without waiting
 *
 * A transaction's time bounds use Unix seconds. Contract storage lifetimes
 * use ledger numbers. Learn to move each part of a test deliberately.
 *
 * Run: deno task time
 */
import { StellarTestLedger } from "@colibri/test-tooling/env";

// A fixed start makes this exercise repeatable tomorrow. Each close will
// add seven virtual seconds, even on a machine that runs the script instantly.
using ledger = await StellarTestLedger.create({
  sequence: 40,
  timestamp: 1_700_000_000,
  closeSeconds: 7,
});
const start = ledger.rpc("getLatestLedger");
console.log("Starting ledger and close time", start.sequence, start.closeTime);

/**
 * Move the clock by an hour. A client asking for the latest closed ledger
 * can still see only the old header. Nothing has closed during the jump.
 */
const clock = ledger.advanceTime(3_600n);
const afterJump = ledger.rpc("getLatestLedger");
if (afterJump.id !== start.id) throw new Error("The last header changed.");

console.log("Virtual time", clock);
console.log("Last published close time", afterJump.closeTime);

// The first close makes the jump visible and adds the usual seven seconds.
// Three more closes advance a ledger-based deadline by three more steps.
ledger.closeLedger();
const next = ledger.rpc("getLatestLedger");
console.log("First new ledger and close time", next.sequence, next.closeTime);

ledger.advanceLedgers(3);
const last = ledger.rpc("getLatestLedger");
const elapsed = BigInt(last.closeTime) - BigInt(start.closeTime);
if (last.sequence !== 44 || elapsed !== 3_628n) {
  throw new Error("Expected four closes after the clock jump.");
}

console.log("Ledgers closed", last.sequence - start.sequence);
console.log("Seconds elapsed", elapsed);
