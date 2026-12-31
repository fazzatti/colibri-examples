# Stellar Test Ledger

Suppose a payment request returns HTTP 503. Did the RPC lose the request, or did
the ledger apply the payment before the reply disappeared? In the
[recovery test](./lost-response.test.ts) you can reproduce both outcomes with
the very same signed payment and check the recipient's balance.

[Stellar Test Ledger](https://fifo-docs.gitbook.io/colibri/packages/test-tooling/environment)
runs a fresh Stellar network model in your process. You can give an existing
Colibri client its usual `NetworkConfig`, then slow down confirmation, expire a
transaction or inspect the resulting ledger entries from the test.

The packaged
[Wasm engine](https://github.com/fazzatti/colibri/blob/test-tooling-3.1.0/test-tooling/env/generated/stellar-test-ledger.wasm)
comes from
[Colibri Rust](https://github.com/fazzatti/colibri-rust/tree/v1.1.0/stellar-colibri-testkit)
and the published
[stellar-colibri-testkit 1.1.0 crate](https://docs.rs/crate/stellar-colibri-testkit/1.1.0).
It executes Soroban contracts in the Rust host. The surrounding ledger models
classic operations, transaction admission, fees, storage and RPC. Use
[Docker Quickstart](../quickstart/README.md) for comparisons with Stellar Core
or for a client that needs Horizon.

## Run your first payment

Follow the [workspace setup](../../README.md#run-a-lesson) with Deno. From the
repository root, run the following commands.

```sh
deno install
cd examples/stellar-test-ledger
deno task payment
```

Follow [payment.ts](./payment.ts) from the local Friendbot call to the receipt.
The sender pays 3.25 XLM. You should see a loopback URL, confirmation in ledger
2 and a gain of **32,500,000 stroops** for the recipient. A stroop is one
ten-millionth of an XLM. The sender covers the fee separately.

Every command below runs from this directory and starts from fresh state. You
can follow the sections in order or jump to a problem.

- [Control payment confirmation](#control-payment-confirmation)
- [Reproduce transaction failures](#reproduce-transaction-failures)
- [Compare two versions of the same ledger](#compare-two-versions-of-the-same-ledger)
- [Change prices and inspect RPC history](#change-prices-and-inspect-rpc-history)
- [Run a Rust contract](#run-a-rust-contract)
- [Expire and restore Soroban state](#expire-and-restore-soroban-state)
- [Supply your own ledger Wasm](#supply-your-own-ledger-wasm)

The [task definitions](./deno.json) pin
[Test Tooling 3.1.0](https://jsr.io/@colibri/test-tooling@3.1.0),
[Core 3.0.2](https://jsr.io/@colibri/core@3.0.2) and Stellar JS SDK 17.5.0. Deno
downloads the dependencies and caches the ledger Wasm on first use. The
exercises need no Docker daemon, Rust compiler, public RPC account or production
keys. The scripts that start an HTTP server bind to `127.0.0.1`.

**Use disposable data.** The bundled Testkit has a dependency covered by
[RUSTSEC-2026-0387](https://rustsec.org/advisories/RUSTSEC-2026-0387.html). Keep
private material out of the process and treat snapshots as sensitive because
they can carry signed envelopes.

## Control payment confirmation

### Look up an account by its ledger key

```sh
deno task accounts
```

[accounts.ts](./accounts.ts) starts with an address that has no balance record.
Fund the customer with 25 XLM and create a merchant with 5 XLM. The decoded
account entry shows the same balance as `ledger.balance`. Compare the ledger
number, 25, with the customer's starting transaction sequence, 107374182400. A
transaction sequence belongs to its source account.

### Hold a payment in the queue

```sh
deno task queue
```

[queue.ts](./queue.ts) uses the
[standalone API](https://fifo-docs.gitbook.io/colibri/packages/test-tooling/ledger-standalone)
without opening a socket. The first submission returns `PENDING`. Retrying the
same signed envelope returns `DUPLICATE`. The balance stays unchanged until
`closeLedger()` includes the payment in ledger 51. The recipient gets 2.5 XLM
exactly once.

### Serve an existing fork over HTTP

```sh
deno task rpc
```

[rpc.ts](./rpc.ts) hands a prepared fork to `startStellarTestLedger`. An
ordinary Stellar RPC client gets `NOT_FOUND` for the pending hash. The test
closes ledger 81 and the next lookup returns `SUCCESS`. After the server closes,
the test can still read the fork it supplied. The original recipient balance
stays unchanged.

Use automatic closing with a Colibri pipeline that waits for confirmation. In
manual mode, let the test trigger the close before waiting for the receipt.

### Issue a classic asset

```sh
deno task trustline
```

[trustline.ts](./trustline.ts) starts with a missing trustline. The holder
authorizes a limit of 50 COFFEE and the issuer signs a payment of 12.5 COFFEE in
the same transaction. Colibri's `LedgerEntries` reader should report 125,000,000
base units held against a limit of 500,000,000.

## Reproduce transaction failures

### Advance virtual time

```sh
deno task time
```

[time.ts](./time.ts) jumps forward an hour without sleeping. The last published
header still describes ledger 40. Closing four ledgers at seven seconds each
takes the clock to **3,628 seconds** after the start. Use
[virtual seconds](https://fifo-docs.gitbook.io/colibri/packages/test-tooling/ledger-time)
for transaction deadlines and ledger closes for storage lifetimes.

### Miss a payment deadline

```sh
deno task expiry
```

[expiry.ts](./expiry.ts) signs a payment with an absolute deadline measured from
the ledger's clock. It succeeds on the first branch. On the delayed fork the
same envelope is rejected with `txTooLate`. The payer keeps its opening balance.
Using the computer's current time to construct the deadline would defeat this
experiment.

### Inspect a failure after inclusion

```sh
deno task failure
```

[failure.ts](./failure.ts) asks a payer with 10 XLM to send 1 XLM and then 20
XLM in a single transaction. The second payment fails and the first credit rolls
back. RPC history contains a `FAILED` receipt. The payer spends 200 stroops in
fees and consumes a sequence number. Compare that outcome with the rejection in
[expiry.ts](./expiry.ts).

### Recover from a lost response

```sh
deno task test
```

[lost-response.test.ts](./lost-response.test.ts) contains a Deno test with two
steps. `failNext()` drops the request before execution. `failNext(true)` drops
the reply after execution. Both produce HTTP 503. Only the second case already
has a successful receipt.

Look up the original hash before deciding how to recover. On a live network a
missing receipt can also mean the payment is still pending or outside the
retained range. A new payment with a fresh sequence could pay twice.

## Compare two versions of the same ledger

### Fork before executing a payment

```sh
deno task fork
```

[fork.ts](./fork.ts) sends the same signed payment to independent
[forks](https://fifo-docs.gitbook.io/colibri/packages/test-tooling/ledger-forks).
The inclusion fee is 100 stroops on the first and 300 on the second. The
resulting balances differ by 200 stroops. The parent still has its opening
balance and no receipt for this payment.

### Save a pending transaction to disk

```sh
deno task snapshot
```

[snapshot.ts](./snapshot.ts) writes `snapshot()` to a private temporary JSON
file under `.output/`. It reads the file into a fresh ledger and confirms the
saved payment in ledger 13. The original still has a pending payment. The script
removes its file on exit. To keep a reusable fixture in your own test, retain
the JSON and pass its text to `StellarTestLedger.restore`.

A fork is useful for comparing outcomes in the same process. A snapshot can
cross a process boundary. It contains state, so a
[custom engine](#supply-your-own-ledger-wasm) must be supplied again when
restoring.

## Change prices and inspect RPC history

### Make two bids compete for a place

```sh
deno task surge
```

[surge.ts](./surge.ts) accepts two payments but allows a single classic
operation per close. The 500-stroop bid arrives second and wins the first close.
The deferred 200-stroop bid pays only 100 stroops at the next close. Compare the
hashes and the charges decoded from `TransactionResult`. RPC's `getFeeStats`
shows the same range of 100 to 500 stroops per operation.

### Import another ledger's cost settings

```sh
deno task settings
```

[settings.ts](./settings.ts) reads protocol settings from a local Mainnet preset
with a proposed CPU price change. It imports them into a Testnet preset. The
instruction price increases by 25 stroops per 10,000 instructions. The account
and local signing passphrase survive.

[Presets](https://fifo-docs.gitbook.io/colibri/packages/test-tooling/ledger-settings)
supply configuration, including archival settings. They leave you with an empty
local network. Reproducing a public transaction also requires matching its code,
inputs, ledger entries, lifetimes and execution context.

### Resume an RPC reader

```sh
deno task history
```

[history.ts](./history.ts) retrieves ledger 41 directly and hands the cursor to
a JSON-RPC request through `ledger.handle`. The next page contains 42 and 43.
After four more closes the retained window covers 44 through 47. Use `getHealth`
to check how far back a reader can still go.

## Run a Rust contract

These scripts use the
[counter contract](../contract-bindings/contract/src/lib.rs) and its
[checked-in Wasm](../contract-bindings/contract/counter.wasm). The counter is a
guest program run by the ledger engine. You can follow the
[contract bindings lesson](../contract-bindings/README.md) separately to rebuild
it or generate a typed client.

### Compare a simulation with a committed write

```sh
deno task counter
```

[counter.ts](./counter.ts) uploads the code and deploys an instance. A simulated
increment returns 3 while the stored count stays at 0. After a signed
invocation, reading the same instance returns 3.

### Filter events from a counter invocation

```sh
deno task events
```

[events.ts](./events.ts) deploys its own counter and filters `CountChanged`
events by emitter and indexed action. It matches the transaction hash, then
decodes the payload. Expect `increment` and a change from 0 to 5.

### Measure an upload and reprice the work

```sh
deno task resources
```

[resources.ts](./resources.ts) simulates the same upload on forks with different
CPU prices. The instruction counts should agree and the resource quotes should
differ. After execution, `hostMetrics` reports instructions, memory and bytes
written. The amount charged comes from the transaction result and includes the
inclusion fee. A resource estimate and a final charge measure different things.

## Expire and restore Soroban state

### Bring an archived instance back through RPC

```sh
deno task archive
```

[archive.ts](./archive.ts) creates the native XLM asset contract and gives its
instance a short lifetime. Follow the same key across three closes.

| Ledger | What to check                                                                             |
| ------ | ----------------------------------------------------------------------------------------- |
| 47     | The instance is still live. The last live ledger is inclusive.                            |
| 48     | RPC omits the key. The test can read the archived entry directly.                         |
| 49     | A signed `restoreFootprint` returns the instance to live storage with a renewed lifetime. |

The read-write footprint identifies the entry to restore. The payer signs after
RPC preparation accounts for the cost. Contract code and persistent data can be
[restored](https://fifo-docs.gitbook.io/colibri/packages/test-tooling/ledger-storage).
Expired temporary data is discarded.

### Reproduce storage with just the relevant entries

```sh
deno task fixtures
```

[fixtures.ts](./fixtures.ts) copies the counter's code and its matching TTL
entry into a fresh ledger with `putEntryWithTtl`. The lifetime survives and the
uploader's account is absent. A separate fixture starts with the code already in
the archive. Its live RPC query has zero matches.

## Supply your own ledger Wasm

[custom-wasm.ts](./custom-wasm.ts) accepts a trusted ledger build implementing
the same WebEnv bindings. To try it with the reference binary, download the
published file into this lesson's ignored output directory.

```sh
mkdir -p .output
curl -fsSL https://jsr.io/@colibri/test-tooling/3.1.0/env/generated/stellar-test-ledger.wasm -o .output/ledger-3.1.0.wasm
shasum -a 256 .output/ledger-3.1.0.wasm
```

Check the
[release checksum](https://github.com/fazzatti/colibri/blob/test-tooling-3.1.0/test-tooling/env/generated/README.md)
before running it. The expected SHA-256 is
`9e080bf9b6cb52f9ef125a63f1851ce94a2dd460028c313d184988634cea77c9`.

```sh
deno task custom-wasm .output/ledger-3.1.0.wasm
```

Both engines should identify Testkit 1.1.0 when you use the published file. The
parent, fork and restored copy finish at ledgers 20, 23 and 24. To try your own
build, follow the
[Rust build instructions](https://github.com/fazzatti/colibri/blob/test-tooling-3.1.0/docs/packages/test-tooling/ledger-wasm.md#compile-a-compatible-engine)
and pass the path to your wasm-bindgen output. A contract file such as
`counter.wasm` cannot supply the ledger bindings. If you see
`INVALID_CONFIGURATION`, check the imported callbacks and exported functions
against the
[WebEnv interface](https://github.com/fazzatti/colibri/blob/test-tooling-3.1.0/test-tooling/env/generated/abi.ts).

## Check the lesson

```sh
deno task check
```

This type-checks every script. Use the individual commands above to exercise
their behavior. If you change the signing domain, rebuild and sign the
transaction for the new passphrase before submitting it.
