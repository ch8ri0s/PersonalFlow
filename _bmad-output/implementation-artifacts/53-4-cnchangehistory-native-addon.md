# Story 53.4: CNChangeHistory Native Addon

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a macOS user,
I want the app to read Contacts change history natively,
so that syncs are instant instead of full-store scans.

**Epic context:** The engine (53.1), conflicts (53.2), and provider contract (53.3) are done. Story 53.4 builds the **native half** of the Apple connector: an Objective-C(++) N-API addon that wraps `enumeratorForChangeHistoryFetchRequest` (the ObjC-only `CNChangeHistory` API) and returns typed change events + a new token. This is the raw capability; the **connector half** — translating these events into the engine's `(created|updated|deleted, ident, payload)` stream and persisting the token — is Story 53.5. The addon replaces the AppleScript full-scan (`MacContactsBridgeAppleScript.ts:489` `TODO: Implement delta sync`) and the current Swift-subprocess `getChanges` (which uses `shouldUnifyResults=true`, applies no author exclusion, and has no `DropEverything`/expiry typing).

**Audience:** Native/macOS + a thin Node bridge. No renderer, no engine changes. macOS-only; non-mac CI runs unit tests against a **mock bridge** (native-module-free per project-context / MEMORY.md).

**Key design tension to resolve first (see Open Questions #1):** the existing native path is a **Swift subprocess** (`native/mac/ContactsHelper`, JSON-RPC over stdio) — NOT an N-API addon. The current `rebuild-native.cjs` pipeline rebuilds `better-sqlite3*` N-API modules, not Contacts. The epic AC calls for an **ObjC(++) N-API addon extending the native-module pipeline**. The story is written to that AC, but reusing/upgrading the Swift subprocess is a defensible alternative — decide before building.

## Acceptance Criteria

1. **AC1 — ObjC(++) N-API addon wrapping the ObjC-only change-history API (FR-AR21, native half).** A native addon exposes `getChanges(sinceToken?: string): { events: ChangeEvent[]; newToken: string }`. It calls `enumeratorForChangeHistoryFetchRequest:error:` — the Objective-C-only selector not exposed to Swift — via ObjC++ (the addon is ObjC++ anyway, so no `performSelector` hack). Build integrates with the existing native-module pipeline (`NATIVE_MODULES_QUICK_START.md`, `scripts/rebuild-native.cjs`).

2. **AC2 — Typed events.** `getChanges` returns typed events covering: `addContact`, `updateContact`, `deleteContact` (identifier-only **tombstone**), group events (surfaced but may be ignored downstream), and `dropEverything`. Each contact-bearing event carries the per-container contact record; delete carries only the identifier. Shapes must match what the 53.3 `FakeAppleChangeHistoryConnector` models so 53.5's real connector is a drop-in.

3. **AC3 — Per-container fetch (`shouldUnifyResults=false`).** The change-history fetch sets `shouldUnifyResults = false` so sync operates on **per-container source records** (not unified cards). This is a behavior change from the current Swift `handleGetChanges` (which uses `shouldUnifyResults = true`). Each event's record carries its **container id** and **per-container identifier** (needed by 53.5 / FR-AR24). Apple's unified-card linkage is advisory dedup input only, not the sync identity.

4. **AC4 — Empty/nil token → dropEverything + full enumeration (initial == resync).** When called with an empty/nil `sinceToken`, the addon returns a `dropEverything` event followed by a full enumeration of all per-container contacts, plus the current history token. Initial sync and resync are the **same call/code path** (matches 53.3 resync-first; reference doc: "Empty token → DropEverything + add-events for everything").

5. **AC5 — Echo suppression on fetch (`excludedTransactionAuthors: ["PersonalFLOW"]`).** The change-history fetch request sets `excludedTransactionAuthors = ["PersonalFLOW"]` so PersonalFLOW's own writes (which 53.5 tags with `transactionAuthor: "PersonalFLOW"`) never come back as remote changes. The write side (setting `transactionAuthor` on `CNSaveRequest`) is Story 53.5 — but the addon's write entry points (if any land here) must accept a transaction author. (If writes stay in the existing bridge, note the coupling for 53.5.)

6. **AC6 — Change listener as an EventEmitter (node-mac-contacts pattern).** A `CNContactStoreDidChange` observer surfaces to Node as an EventEmitter "changed" signal (a wake-up ping, not state). Follow the `node-mac-contacts` pattern (an Electron maintainer's addon that wraps `CNContactStore` + change notifications). The emitter is the "sync now" trigger; all state flows through the token chain (AC1).

7. **AC7 — Typed error results for token invalidation.** `changeHistoryExpired` and `changeHistoryInvalidAnchor` (`CNError.Code`) surface as **typed results** (e.g. `{ error: 'change-history-expired' }` / `'invalid-anchor'`), NOT as opaque strings or thrown crashes — so 53.5 can clear the token and trigger the 53.3-proven resync path. Invalid base64 / unarchivable token also surface as a typed error.

8. **AC8 — Build + CI story.** The addon **builds on a macOS CI runner** (or ships as a prebuilt artifact); **non-mac CI runs unit tests against a mock bridge only** — no native module required on Linux/Windows CI (project-context: unit tests are native-module-free; MEMORY.md: reset/avoid native modules for unit tests). The Node-facing interface has a mock implementation used everywhere off-darwin and in unit tests.

## Tasks / Subtasks

- [ ] **Task 0 — Decide the native mechanism** (AC: 1) — **do this before writing code (Open Question #1)**
  - [ ] 0.1 Compare: (A) new ObjC++ N-API addon per the AC vs (B) upgrade the existing Swift subprocess `handleGetChanges` (already calls the ObjC selector via `performSelector`). Record the decision + rationale in the PR. The AC text prefers (A); (B) is lower-risk reuse. Whichever is chosen, AC2–AC8 behaviors are identical.

- [ ] **Task 1 — Native change-history capability** (AC: 1, 2, 3, 4, 5, 7)
  - [ ] 1.1 Implement `getChanges(sinceToken?)`: build a `CNChangeHistoryFetchRequest`, set `shouldUnifyResults = false` (AC3), `excludedTransactionAuthors = ["PersonalFLOW"]` (AC5), `additionalContactKeyDescriptors = allContactKeys`; enumerate via the ObjC-only `enumeratorForChangeHistoryFetchRequest:error:`.
  - [ ] 1.2 Map each enumerated event to a typed `ChangeEvent`: `CNChangeHistoryAddContactEvent` → `add`, `Update` → `update`, `Delete` → `delete` (identifier only), `CNChangeHistoryDropEverythingEvent` → `dropEverything`, group events → `group` (surfaced, ignorable). Attach container id + per-container identifier to contact-bearing events (AC3).
  - [ ] 1.3 Empty/nil token → emit `dropEverything` + full per-container enumeration + current token (AC4).
  - [ ] 1.4 Read the new token from the fetch result / `currentHistoryToken`; archive as before (`NSKeyedArchiver` → base64). Return `{ events, newToken }`.
  - [ ] 1.5 Map `changeHistoryExpired` / `changeHistoryInvalidAnchor` / unarchive failures to typed error results (AC7).

- [ ] **Task 2 — Change-notification EventEmitter** (AC: 6)
  - [ ] 2.1 Register a `CNContactStoreDidChange` observer; surface to Node as an EventEmitter `'changed'` event (node-mac-contacts pattern). Debounce/coalesce is fine — it's only a wake-up ping.
  - [ ] 2.2 Ensure the observer is torn down cleanly on disable/unload (no leaked observers across plugin reloads — MEMORY.md singleton detach patterns).

- [ ] **Task 3 — Node bridge interface + mock** (AC: 2, 7, 8)
  - [ ] 3.1 Define the Node-facing TS interface `AppleChangeHistoryBridge` with `getChanges(sinceToken?)`, `on('changed', cb)`, returning the typed `{ events, newToken } | TypedError`. Types live in a shared `*.types.ts` (leaf module, not a barrel).
  - [ ] 3.2 Provide a `MockAppleChangeHistoryBridge` used off-darwin and in all unit tests — scriptable event streams matching the 53.3 fixture vocabulary. The 53.5 connector depends on the interface, never the concrete addon.
  - [ ] 3.3 Real-bridge selection is platform-gated (`process.platform === 'darwin'`), mirroring `MacContactsBridge`'s darwin guard.

- [ ] **Task 4 — Build pipeline integration** (AC: 1, 8)
  - [ ] 4.1 Wire the addon build into the native-module pipeline (`scripts/rebuild-native.cjs` / `rebuild:*` npm scripts); confirm `NATIVE_MODULES_QUICK_START.md` still describes reality (update it if the pipeline gains a Contacts target).
  - [ ] 4.2 macOS CI job builds (or consumes a prebuilt) the addon; non-mac CI skips the native build and runs unit tests against the mock (AC8).
  - [ ] 4.3 Confirm the Contacts entitlement / `NSContactsUsageDescription` posture is unchanged (the app already prompts via the existing helper).

- [ ] **Task 5 — Tests** (AC: 2, 3, 4, 5, 7, 8)
  - [ ] 5.1 `tests/unit/plugins/apple-contacts/native/AppleChangeHistoryBridge.mock.test.ts` — against the mock: typed event mapping, dropEverything-on-empty-token, expired/invalid-anchor typed errors, per-container id presence.
  - [ ] 5.2 A darwin-only integration/harness test (guarded, skipped off-darwin) exercising the real addon against the local Contacts store — modeled on `native/mac/ContactsHelper/test-harness.mjs`. Must be skippable in CI without failing.
  - [ ] 5.3 Assert the mock's event/token shapes are identical to `FakeAppleChangeHistoryConnector` (53.3) — a shared shape test so the real connector (53.5) is a true drop-in.

## Dev Notes

### The existing native path — what's already there

- `native/mac/ContactsHelper/Sources/main.swift` is a **Swift subprocess** speaking JSON-RPC over stdio (`MacContactsBridge.ts` spawns it). It ALREADY implements `handleGetChanges` using `CNChangeHistoryFetchRequest` via `performSelector` on `enumeratorForChangeHistoryFetchRequest:error:`. BUT it uses `shouldUnifyResults = true`, does **not** set `excludedTransactionAuthors`, does not type `DropEverything`/group events, and does not surface `changeHistoryExpired` as a typed result. It also returns `{ token, full_sync, changes[], contacts[] }`.
- `native/mac/ContactsHelper/Package.swift` + `test-harness.mjs` are the existing build/test scaffolding.
- The N-API `rebuild-native.cjs` pipeline currently targets `better-sqlite3` / `better-sqlite3-multiple-ciphers` — NOT Contacts. Extending "the native-module pipeline" to build a Contacts addon is new work.

**Implication:** the epic AC says "ObjC(++) N-API addon", but the codebase's Contacts native path is a Swift subprocess. Task 0 forces an explicit decision. If reviewers prefer minimal risk, upgrading the Swift `handleGetChanges` (add `shouldUnifyResults=false`, `excludedTransactionAuthors`, typed DropEverything/expiry, container ids) satisfies AC2–AC8 without a new addon — at the cost of not matching the AC's "N-API addon" letter. Flag this in the PR; do not silently pick.

### Behavior changes vs. today (whichever mechanism)

1. `shouldUnifyResults = true` → **`false`** (AC3) — sync must operate on per-container source records (FR-AR24). This is the biggest semantic shift; unified-card fetches are for display/dedup only.
2. Add `excludedTransactionAuthors: ["PersonalFLOW"]` (AC5) — echo suppression. Pairs with 53.5 setting `transactionAuthor` on writes.
3. Type `DropEverythingEvent`, group events, and `changeHistoryExpired`/`invalidAnchor` (AC2/AC7) — today these are untyped/absent.
4. Attach container id + per-container identifier to events (AC3).

### node-mac-contacts pattern (AC6)

Reference doc: `node-mac-contacts` (by an Electron maintainer) wraps `CNContactStore` + change notifications but **not** change history — extend that pattern. The `CNContactStoreDidChange` notification is a wake-up ping; state flows only through the token chain. Do not try to derive changes from the notification payload.

### The addon is the raw capability; 53.5 owns semantics

Keep 53.4 narrow: read change history, emit typed events + token, expose a change signal. Do NOT put engine translation, `sync_status`/token persistence, per-container source-record writes, or `transactionAuthor` write logic here — that is 53.5. The clean seam is the `AppleChangeHistoryBridge` interface + its mock.

### Naming / conventions

- Event/record fields crossing the RPC/addon boundary follow the existing snake_case bridge convention (`method_type`, `contact_id`, `first_name`) — see `MacContactRecord` and the Swift `ContactRecord`/`ChangeEvent`. TS interface method names camelCase.
- License: Apple-specific native + its Node bridge live under `src/plugins/apple-contacts/` / `native/mac/` with `LicenseRef-PersonalFLOW-Commercial` (mirrors `MacContactsBridge.ts`). The addon is NOT shared EUPL code — it's Apple-specific.
- Files: PascalCase TS (`AppleChangeHistoryBridge.ts`, `MockAppleChangeHistoryBridge.ts`).

### Testing strategy

- Off-darwin + all unit tests run against `MockAppleChangeHistoryBridge` — native-module-free (project-context; MEMORY.md "reset native modules before unit tests", "e2e switches native modules"). The mock's shapes must equal the 53.3 fixture's (shared shape test).
- The real addon test is darwin-only, guarded, and must SKIP (not fail) in non-mac CI — and must not be a zero-wait silent skip that hides breakage (MEMORY.md: never gate coverage behind zero-wait isVisible skip; use an explicit platform guard).
- Token archive/unarchive round-trip test (base64) — reuse the Swift approach or replicate in ObjC++.

### What this story does NOT do

- ❌ No engine changes, no `sync_status`/token persistence — 53.5.
- ❌ No `(created|updated|deleted, ident, payload)` translation into the engine — 53.5.
- ❌ No `transactionAuthor` write path — 53.5 (this story only sets the _fetch-side_ exclusion).
- ❌ No removal of AppleScript scan / `MacContactsChangeDetector` — 53.6.
- ❌ No renderer, no IPC channel.

### Project Structure Notes

Files to CREATE (mechanism-dependent — see Task 0):

- Native addon sources (ObjC++) OR upgraded Swift `handleGetChanges` under `native/mac/`.
- `src/plugins/apple-contacts/native/AppleChangeHistoryBridge.ts` + `.types.ts` (commercial license) — Node-facing interface.
- `src/plugins/apple-contacts/native/MockAppleChangeHistoryBridge.ts`.
- `tests/unit/plugins/apple-contacts/native/AppleChangeHistoryBridge.mock.test.ts`.
- darwin-only harness test (guarded).

Files to UPDATE:

- `scripts/rebuild-native.cjs` (+ `rebuild:*` npm scripts) — add the Contacts native target (if going the addon route).
- `NATIVE_MODULES_QUICK_START.md` — if the pipeline gains a Contacts target, keep the doc truthful.
- `native/mac/ContactsHelper/Sources/main.swift` — if the Swift-upgrade route is chosen (Task 0), change `shouldUnifyResults` → false, add `excludedTransactionAuthors`, type DropEverything/group/expiry, attach container ids.

NO existing engine or connector file is touched in this story.

### References

- Epic source: `_bmad-output/planning-artifacts/epics.md` § "Story 53.4" (lines 658–671), FR-AR21 (line 66).
- Apple API guidance: `docs/05-implementation/2026-07-02-reference-implementations-contact-sync.md` §2 ("Apple: CNChangeHistoryFetchRequest") and the node-mac-contacts note.
- Existing Swift change-history impl to upgrade or supersede: `native/mac/ContactsHelper/Sources/main.swift` (`handleGetChanges`, `ChangeEvent`, `ChangeResult`, `allContactKeys`).
- Existing Node bridge + darwin guard + RPC pattern: `src/plugins/apple-contacts/native/MacContactsBridge.ts` (`getChanges`, `enable`, `call`).
- Native pipeline: `NATIVE_MODULES_QUICK_START.md`, `scripts/rebuild-native.cjs`, `scripts/rebuild-native-fast.cjs`.
- Existing native harness pattern: `native/mac/ContactsHelper/test-harness.mjs`.
- Fixture whose shapes this must match: `tests/unit/services/kg/sync/fixtures/FakeAppleChangeHistoryConnector.ts` (Story 53.3).
- Project rules: `_bmad-output/project-context.md` (native-module-free unit tests; deletion is an event/tombstone; no wall clocks).

## Previous Story Intelligence (from 53.1 → 53.3)

- **53.3 already froze the Apple event shape.** `FakeAppleChangeHistoryConnector` (53.3 AC2) models coalesced add/update/delete, identifier-only delete tombstones, `DropEverythingEvent`, and expired-token errors, and was deliberately shaped to mirror the real Swift `ChangeEvent`/`ChangeResult`. 53.4's addon must emit those exact shapes — add a shared shape test (Task 5.3) so 53.5 gets a true drop-in.
- **Resync-first is proven at the engine (53.3 AC4).** The addon's empty-token → dropEverything → full-enumeration (AC4) is the native side of that same code path. Don't add a separate "initial import" native routine.
- **`ConnectorEvent` translation is 53.5, not here.** 53.1/53.3 established `SyncConnector` as the seam; 53.4 stops at the `AppleChangeHistoryBridge` interface. Keep the addon dumb.
- **Interface-not-concrete rule.** Engine and connector code depend on interfaces (`SyncConnector`, and now `AppleChangeHistoryBridge`), never concrete natives. The mock is the test/off-darwin path.
- **Per-container identity is required downstream.** 53.5 stores container id + per-container identifier in source records (FR-AR24); the addon must carry them on every contact-bearing event (AC3) — a gap here blocks 53.5.

## Open Questions for Architect (resolve before merging the story PR)

1. **N-API addon vs. upgrade the existing Swift subprocess (blocking design decision).** The AC says "ObjC(++) N-API addon"; the codebase's Contacts native path is a Swift subprocess that already calls the ObjC change-history selector via `performSelector`. Building a new N-API addon is more faithful to the AC and avoids stdio-RPC overhead; upgrading the Swift helper (`shouldUnifyResults=false`, `excludedTransactionAuthors`, typed DropEverything/expiry, container ids) is lower risk and reuses working code + build. Which path? (Recommend deciding explicitly in Task 0; both satisfy AC2–AC8.)
2. **Container id availability via CNContact.** `cnToRecord` currently drops container/linkage info. Confirm the container id + per-container identifier are obtainable in the change-history enumeration path (`shouldUnifyResults=false` should give per-container contacts) and how to expose them (`containerIdentifier` requires a separate `CNContactStore.containers(matching:)` lookup keyed by contact). Verify before Task 1.2.
3. **Prebuilt vs. build-on-CI for the addon.** If a new N-API addon, do we build on a macOS CI runner per PR or ship a prebuilt artifact (like the Swift binary is bundled into `process.resourcesPath`)? Affects release packaging. (Recommended: prebuilt artifact bundled at `resourcesPath`, matching the existing ContactsHelper distribution.)

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
