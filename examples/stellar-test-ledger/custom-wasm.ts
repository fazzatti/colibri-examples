/**
 * Example: Run a compatible build of the ledger engine
 *
 * Compare the packaged engine with a local build that implements the same
 * WebEnv bindings. See the README for a reference file and build instructions.
 *
 * Run: deno task custom-wasm ./path/to/ledger.wasm
 */
import { StellarTestLedger } from "@colibri/test-tooling/env";

// Only run trusted code. This file must supply the complete ledger engine.
// A guest contract such as the counter has a different interface.
const [path] = Deno.args;
if (!path) throw new Error("Pass the path to a compatible ledger Wasm.");

// Compile once so independent ledgers can reuse the same executable.
// Supplying the original bytes as the wasm option works too.
const bytes = await Deno.readFile(path);
const wasm = await WebAssembly.compile(bytes);
using candidate = await StellarTestLedger.create({ wasm, sequence: 20 });
using reference = await StellarTestLedger.create({ sequence: 20 });

console.log("Packaged engine", reference.rpc("getVersionInfo"));
console.log("Supplied engine", candidate.rpc("getVersionInfo"));

/**
 * A fork retains the engine it was created with. A snapshot contains only
 * state, so select the same build again when restoring that state.
 */
using branch = candidate.fork();
branch.advanceLedgers(3);
using replay = await StellarTestLedger.restore(branch.snapshot(), { wasm });

// Reusing the compiled module must not couple the ledger states. Advancing
// the restored copy should leave the saved branch and its parent untouched.
replay.advanceLedgers(1);
const parentTip = candidate.rpc("getLatestLedger").sequence;
const branchTip = branch.rpc("getLatestLedger").sequence;
const restoredTip = replay.rpc("getLatestLedger").sequence;
console.log("Parent, fork and replay", parentTip, branchTip, restoredTip);

if (parentTip !== 20 || branchTip !== 23 || restoredTip !== 24) {
  throw new Error("The supplied engine did not preserve independent state.");
}
