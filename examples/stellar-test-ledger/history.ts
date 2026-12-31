/**
 * Example: Resume an RPC reader with a cursor
 *
 * Start with a direct query, continue through a Fetch request and inspect
 * what is left when older ledgers fall out of the history window.
 *
 * Run: deno task history
 */
import { StellarTestLedger } from "@colibri/test-tooling/env";

// Retain a small history so the example can exercise an indexer's catch-up
// logic without creating thousands of ledgers.
using ledger = await StellarTestLedger.create({ sequence: 40, history: 4 });
ledger.advanceLedgers(3);

// A small page leaves more records to fetch. Keep the server's cursor intact,
// even when you think you could guess the next ledger number yourself.
const first = ledger.rpc("getLedgers", {
  startLedger: 41,
  pagination: { limit: 1 },
});
console.log("First page", first.ledgers.map((record) => record.sequence));

/**
 * handle accepts a standard Request without opening a socket. This lets us
 * exercise the HTTP boundary, including the JSON-RPC request ID. Only the
 * continuation cursor and page size are needed to resume the query.
 */
const request = new Request("http://127.0.0.1/rpc", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({
    jsonrpc: "2.0",
    id: 7,
    method: "getLedgers",
    params: { pagination: { cursor: first.cursor, limit: 2 } },
  }),
});

const response = await ledger.handle(request);
if (!response.ok) throw new Error("RPC returned HTTP " + response.status);

const page = await response.json();
if (page.error || page.id !== 7) {
  throw new Error("Expected our JSON-RPC reply.");
}

// The second page starts after ledger 41. Checking the boundary catches
// both lost records and accidentally processing the first page twice.
const [second, third] = page.result.ledgers;
if (second.sequence !== 42 || third.sequence !== 43) {
  throw new Error("Unexpected continuation page.");
}
console.log("Second page", second.sequence, third.sequence);

// A cursor cannot extend the retention window. A reader that has fallen
// behind should check the oldest available ledger before asking for a range.
ledger.advanceLedgers(4);
const health = ledger.rpc("getHealth");
console.log(
  "Still available",
  health.oldestLedger,
  "through",
  health.latestLedger,
);
