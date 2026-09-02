# ADR-0035: macOS App Intents are a broker JSON-RPC client, never a second knowledge-graph writer

**Status:** Accepted
**Date:** 2026-08-25
**PR:** #830

## Context

Epic 65 adds a native macOS surface — three App Intents (`AddContactIntent`, `LogInteractionIntent`, `SearchNetworkIntent`) plus a CoreSpotlight indexer — so PersonalFLOW is reachable from Spotlight, the Shortcuts app, and Apple Intelligence without the Electron window being open.

That surface runs in a *sandboxed, out-of-process, Apple-launched* extension. It cannot use Electron IPC: `ipcMain`/`ipcRenderer` only exist inside the Electron process tree, and the handler layer in `src/electron/handlers/migrated/` has no transport an OS-launched Swift process can attach to. The two obvious shortcuts are both wrong here — opening the SQLite database directly from the extension breaks the single-writer rule the encrypted DB depends on, and the extension may be invoked when no writer is running at all, so any design that assumes a live app is a design that fails on the primary use case ("add this contact while PersonalFLOW is closed").

`personalflow-broker` (`src/macos/personalflow-broker/`) already existed as the local RPC daemon: it owns the App Group container, the Unix socket, a six-method JSON-RPC contract (`add_contact`, `log_interaction`, `search_network`, `get_contacts`, …), and the bridge to Electron over a *separate* socket (`personalflow-electron.sock`). The question this epic answered was whether the App Intents extension should be a peer of Electron or a client of the broker.

## Decision

**The App Intents extension is a pure broker client. It owns presentation and Spotlight state; it owns no PersonalFLOW data.**

- **One transport, one contract.** `src/macos/app-intents/` is a separate SwiftPM package (`AppIntentsCore`, `swift-tools-version:6.0`, macOS 14+ — the App Intents framework floor). Every intent reaches the app exclusively through `BrokerClient`, a JSON-RPC 2.0 client over a `AF_UNIX`/`SOCK_STREAM` socket with a 5-second timeout, calling the broker's existing method names. No new RPC method was introduced for this surface; the extension links no PersonalFLOW code and opens no database.
- **Rendezvous is the App Group container, not a well-known path.** The socket is `personalflow.sock` inside the container for `$(TeamIdentifierPrefix)com.personalflow.crm.group`. A missing container or a missing socket file is `BrokerError.brokerNotRunning`, checked before `connect(2)`.
- **Offline is a broker responsibility, surfaced as success.** The intents hold no queue and never retry. When the broker answers `{"status": "queued", "queue_depth": N}` because Electron is unreachable, the intent reports completion with a "will be processed when it launches" dialog. "PersonalFLOW is closed" is a normal outcome of this surface, not an error path.
- **The Spotlight index belongs to the extension.** `SpotlightIndexer` pulls contacts via `get_contacts` and writes `CSSearchableItem`s into `CSSearchableIndex.default()`. The knowledge graph is never the store of Spotlight state; the index is a derived, disposable projection that can be cleared and rebuilt (`clearIndex()` / `indexAllContacts()`).
- **Broker responses are parsed defensively, never trusted structurally.** Every parser (`ContactQuery`, `SearchNetworkIntent`, `SpotlightIndexer`) `compactMap`s: a result missing `id` or `name` is skipped, optional fields (`company`, `headline`, `email`) tolerate absence and JSON null, and an absent results key degrades to an empty list. A schema change on the broker side degrades the surface; it does not crash an OS-launched extension.
- **Privacy is declared at the bundle, because the App Store requires it of this bundle.** `PrivacyInfo.xcprivacy` declares `NSPrivacyTracking: false`, an empty tracking-domain list, and each accessed API category (Spotlight indexing, App Intent execution, POSIX sockets for local IPC only, file timestamps).
- **`IntentDialog` strings are an explicit, documented exception to the repo-wide i18n rule.** The framework's `IntentDialog` accepts string literals, not `NSLocalizedString()`/`LocalizedStringResource`, so the 16 dialog strings across the three intents stay English-only. This is a framework limitation recorded as such — not a licence to hardcode user-facing text anywhere else.

## Consequences

- Adding a capability to Spotlight/Shortcuts is now a **broker-contract change first**: extend the JSON-RPC method set (and its Electron bridge) before touching Swift. An intent that needs data the six methods do not expose is a signal to widen the contract, not to widen the extension's reach.
- The extension inherits the broker's availability semantics wholesale — including queue-on-closed and the queue's durability guarantees. Any change to how the broker queues silently changes what Spotlight users are promised.
- **Shipping requires real signing identity.** The App Group container only resolves with the App Groups entitlement and a real team ID; today each intent derives the group ID inline from `ProcessInfo.processInfo.environment["PERSONALFLOW_TEAM_ID"]` with a literal `"TEAMID"` fallback, so an unconfigured build fails closed as "not running". Manual verification of the intents is blocked on that configuration.
- **The container/socket contract is currently duplicated.** The broker owns `AppGroupResolver` (canonical `socketName`, group-ID resolution, and the 103-byte `sun_path` limit check); `AppIntentsCore` declares `dependencies: []` and re-derives the same path in three intent files, with no length validation. Four copies of one contract can drift. The follow-up is to make the resolver a shared Swift package both consume, not to keep copying it into a fourth caller.
- macOS 14 is now a hard floor for this surface (not for the app), and Swift 6 strict concurrency shapes the indexer (`SpotlightIndexer` is `Sendable`, indexing is `async`).

## Alternatives considered

- **Direct SQLite access from the extension** — rejected: the encrypted DB is single-writer, and a sandboxed extension writing concurrently with Electron is the exact failure this repo already guards against elsewhere.
- **A second Electron-side IPC channel exposed to the OS** — not possible without a resident Electron process, which defeats the "works while the app is closed" requirement that motivates App Intents at all.
- **A native NAPI addon bridging Swift into Electron** — the wrong direction: the caller here is macOS, not the renderer, and ADR-0026 already established the preference for additive Swift RPC over a NAPI addon for this class of problem.
- **Queueing inside the extension** — rejected: an Apple-launched process has no guaranteed lifetime to drain a queue, and a second queue would compete with the broker's for ordering and idempotency.
