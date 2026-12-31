# Colibri examples

[Colibri documentation](https://fifo-docs.gitbook.io/colibri/) ·
[SDK source](https://github.com/fazzatti/colibri) ·
[Published packages](https://jsr.io/@colibri)

Runnable, commented lessons for Colibri and Stellar. Each script shows the
actual SDK calls, account roles, and transaction steps. Start with one file and
its README. Variants are separate commands, not branches in a large demo runner.

## Web examples

The [React web examples](examples/web/README.md) runs 29 focused Testnet lessons
covering Colibri's 33 React hooks, with Wallets Kit, live controls and
step-by-step explanations and feature documentation links. Requires Deno 2.9.6+.
Run it from its own directory:

```sh
cd examples/web
deno task install
deno task dev
```

Optional `deno task setup` prepares Testnet fixtures. The dev command starts the
local authentication fixture too; `deno task auth` runs it separately when
needed. The web app uses its own dependency scope and lockfile; the CLI lessons
below keep their existing versions.

## Run a lesson

Install Deno 2.7.11 or newer, clone this repository, then:

```sh
deno install
cd getting-started/native-payment
deno task payment
```

Public transaction and authentication lessons use **Testnet**, disposable keys,
and Friendbot test XLM where funding is needed. The existing event-streamer
lessons and Mainnet SEP-41 inspection only READ public Mainnet data and never
sign or submit transactions. Do not insert production keys or replace Testnet
with Mainnet in transaction lessons. Public endpoints and Testnet state may
change or reset.

Contract lessons include Wasm artifacts, so normal runs need no Rust or Stellar
CLI. Rebuild commands are optional and require Rust, the wasm32v1-none target,
and a compatible Stellar CLI. Docker is needed only for the Quickstart and
build-verification lessons.

From the repository root, try the
[Stellar Test Ledger payment](examples/stellar-test-ledger/payment.ts) in
memory. The [walkthrough](examples/stellar-test-ledger/README.md) shows how to
control time, fork a ledger and restore an archived contract. The Testnet and
Mainnet presets copy settings and keep transactions local.

```sh
cd examples/stellar-test-ledger
deno task payment
```

Dependencies are declared by the Deno workspace and locked in deno.lock. Each
lesson records its required Colibri versions; generated bindings use Core 1.1.
The examples use Stellar JS SDK 17. Keep native SDK objects such as Operation,
Asset, Memo, Spec, and XDR values visible at the integration boundary.

## Start here

| Lesson                                                              | What you learn                                                                                         |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| [Native payment](getting-started/native-payment/README.md)          | Native operations, a callable pipeline, configuration, confirmed outcomes                              |
| [Generic contract](examples/contract/README.md)                     | Wasm versus instances, spec loading, simulated reads, committed writes, raw XDR, named contract errors |
| [Generated contract bindings](examples/contract-bindings/README.md) | Generate and inspect a package, then use typed calls, custom values, errors and events                 |
| [SAC transfer](getting-started/contract-transfer/README.md)         | Transfer XLM through its Stellar Asset Contract                                                        |
| [SAC asset issuance](getting-started/issue-asset/README.md)         | Native trustline setup plus contract-backed minting                                                    |
| [Handling errors](getting-started/handling-errors/README.md)        | Identify a Colibri error and inspect diagnostic metadata                                               |

## Assets and native markets

| Lesson                                                     | Independent commands / concepts                                      |
| ---------------------------------------------------------- | -------------------------------------------------------------------- |
| [StellarAsset](examples/stellar-asset/README.md)           | Mint/transfer/burn; issuer authorization; clawback                   |
| [SEP-41 token](examples/sep41-token/README.md)             | Approve an allowance, then transfer as the spender                   |
| [SDEX](examples/sdex/README.md)                            | Sell and buy offer lifecycles; explicit price units and exact ratios |
| [Liquidity pool](examples/liquidity-pool/README.md)        | Share trustline, labelled deposit, position, bounded withdrawal      |
| [Claimable balances](examples/claimable-balance/README.md) | Recipient claim before expiry; sender refund afterward               |

Market lessons use a freshly issued asset and explicit limits. They do not
discover prices, index an order book, or choose financial policies for users.

## Transaction configuration and composition

| Lesson                                                        | What you learn                                                                           |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [Fees](examples/fees/README.md)                               | Per-operation base, exact inclusion, Soroban total cap; bid versus actual charge         |
| [Soroban resources](examples/resources/README.md)             | Absolute overrides, amount/percentage padding, and an explicit network-priced calculator |
| [Fee bump](examples/fee-bump/README.md)                       | Separate payment authority from the outer fee payer                                      |
| [Channel accounts](examples/channel-accounts/README.md)       | Independent sequence numbers; a separate advanced fee-bump/muxed composition             |
| [Reserve sponsorship](examples/reserve-sponsorship/README.md) | Explicit native begin/end sponsorship and trustline ownership                            |
| [SEP-29 memo guard](examples/memo-required/README.md)         | Native Memo plus opt-in pre-submission memo-presence checks                              |

Pipelines are callable:
`const sendPayment = createClassicTransactionPipeline(...)`, then
`await sendPayment(...)`. Attach plugins with `sendPayment.use(...)` and
continue using the original callable.

## Authorization and authentication

| Lesson                                                                            | What you learn                                                             |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| [Delegated signers](examples/delegated-signers/README.md)                         | Direct, recursive, deeply nested, and branching Soroban authorization      |
| [Hash-X](examples/hash-x-signer/README.md)                                        | Require a preimage in addition to normal transaction authorization         |
| [Signed payload](examples/signed-payload-signer/README.md)                        | D reveals the signature needed for a separately finalized C                |
| [Preauthorized transaction](examples/pre-authorized-transaction-signer/README.md) | Install one exact transaction hash and verify one-shot removal through RPC |
| [WebAuth](examples/webauth/README.md)                                             | SEP-10 account login; SEP-45 custom contract-account login                 |
| [Message signing](examples/message-signing/README.md)                             | Offline SEP-53 signature verification                                      |

These demonstrate protocol primitives, not complete custody, multisig, exchange,
or production authentication policies.

## Inspection, ingestion, and local tooling

| Lesson                                                          | What you learn                                                                           |
| --------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| [Test recorder](examples/test-recorder/README.md)               | Real Testnet tests with silent recording, console summaries, JSON, and standalone HTML   |
| [Stellar Test Ledger](examples/stellar-test-ledger/README.md)   | Test clients in memory, fork state, replay payments and restore archived contracts       |
| [Quickstart](examples/quickstart/README.md)                     | Docker-backed integration tests and reusable local networks with service logs            |
| [Build verification](examples/build-verification/README.md)     | GitHub out-of-band rebuild, strict SEP-58 Testnet target, JSR CLI summary/evidence       |
| [Contract metadata](examples/contract-metadata/README.md)       | Declared SEP claims versus independent structural interface matching                     |
| [SEP-41 compatibility](examples/sep41-compliance/README.md)     | Fetch deployed Wasm on Mainnet or Testnet; inspect claims and versioned token interfaces |
| [Event streamer](examples/event-streamer/README.md)             | Live and archived Soroban event ingestion                                                |
| [Transaction streamer](examples/transaction-streamer/README.md) | Finite transaction and successful native-payment slices                                  |
| [Identicon](examples/identicon/README.md)                       | Offline deterministic SVG/PNG rendering                                                  |

## Validate examples

```sh
deno task check
deno task lint
deno task fmt:check
```

The check task first generates the ignored package for the bindings lesson, then
type-checks the examples. These commands do not submit transactions. To exercise
behavior, run the individual lessons. Stellar Test Ledger, Quickstart and the
test recorder include tests to teach specific testing techniques. The recorder
lesson requires Deno 2.9.6+ and uses real public Testnet endpoints.

## Contributing a lesson

Start each README with what the lesson teaches and the Stellar concept behind
it. Explain setup, give each independent path its own command, link the source,
and tell the reader what output to expect. Keep optional rebuilds separate from
the normal walkthrough and link to the SDK docs for wider API details.

Keep one learning objective per file. Declare ordinary configuration and signer
values in the lesson, call Colibri directly, and comment on both **what
happens** and **why Stellar requires it**. A small deployment helper is
acceptable; a shared wrapper that hides the feature being taught is not. Keep
genuine validation and cleanup guards, separate independent variants, and
document expected results and limitations. Never commit private keys or
generated JWTs.

Write for someone learning both Stellar and Colibri:

- Place explanations **before** the line or block they describe. Use an
  end-of-line comment only for a short annotation. Do not put explanatory
  comments after the action.
- Leave one blank line between conceptual steps, including inside callbacks.
  Keep related fields and declarations together so spacing reflects the lesson,
  not every individual line of syntax.
- Name intermediate values when they explain a distinction: an offer effect
  versus an offer entry, raw balance units versus display text, or an
  authorization preimage versus its signature. Keep the native SDK types.
- Prefer a linear flow and short guards to nested conditionals. Use try/catch
  for the error being taught and try/finally for required cleanup; do not hide
  the workflow in helpers or promise chains just to make the entrypoint shorter.
