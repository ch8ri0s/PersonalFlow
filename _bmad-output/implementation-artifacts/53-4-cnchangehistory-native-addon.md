# Story 53.4: CNChangeHistory Native Addon

---

status: done
followup_review_recommended: true
final_revision: f9ccd36b801a1897da34191e34793fea7f00b70c
baseline_revision: 6d40f7323b5aa587cbfda84c82f4bb1758544578
review_loop_iteration: 0

---

Status: Done
baseline_revision: 6d40f7323b5aa587cbfda84c82f4bb1758544578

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

- [x] **Task 0 — Decide the native mechanism** (AC: 1) — **do this before writing code (Open Question #1)**
  - [x] 0.1 Compare: (A) new ObjC++ N-API addon per the AC vs (B) upgrade the existing Swift subprocess `handleGetChanges` (already calls the ObjC selector via `performSelector`). Record the decision + rationale in the PR. The AC text prefers (A); (B) is lower-risk reuse. Whichever is chosen, AC2–AC8 behaviors are identical.
    - **Decision: Route (B)** — extend the existing Swift subprocess. See Dev Agent Record below.

- [x] **Task 1 — Native change-history capability** (AC: 1, 2, 3, 4, 5, 7)
  - [x] 1.1 Implement `getChanges(sinceToken?)`: build a `CNChangeHistoryFetchRequest`, set `shouldUnifyResults = false` (AC3), `excludedTransactionAuthors = ["PersonalFLOW"]` (AC5), `additionalContactKeyDescriptors = allContactKeys`; enumerate via the ObjC-only `enumeratorForChangeHistoryFetchRequest:error:`. — Implemented as a NEW method `getChangeHistory`/`handleGetChangeHistory` (see Completion Notes: why `handleGetChanges` itself was left untouched).
  - [x] 1.2 Map each enumerated event to a typed `ChangeEvent`: `CNChangeHistoryAddContactEvent` → `add`, `Update` → `update`, `Delete` → `delete` (identifier only), `CNChangeHistoryDropEverythingEvent` → `dropEverything`, group events → `group` (surfaced, ignorable). Attach container id + per-container identifier to contact-bearing events (AC3).
  - [x] 1.3 Empty/nil token → emit `dropEverything` + full per-container enumeration + current token (AC4). — Implemented via `startingToken = nil`, relying on Apple's own documented contract for `CNChangeHistoryFetchRequest.startingToken` (confirmed against the installed SDK header) rather than a hand-rolled full-scan branch — genuinely the same code path as an in-band DropEverything.
  - [x] 1.4 Read the new token from the fetch result / `currentHistoryToken`; archive as before (`NSKeyedArchiver` → base64). Return `{ events, newToken }`.
  - [x] 1.5 Map `changeHistoryExpired` / `changeHistoryInvalidAnchor` / unarchive failures to typed error results (AC7).

- [x] **Task 2 — Change-notification EventEmitter** (AC: 6)
  - [x] 2.1 Register a `CNContactStoreDidChange` observer; surface to Node as an EventEmitter `'changed'` event (node-mac-contacts pattern). Debounce/coalesce is fine — it's only a wake-up ping.
  - [x] 2.2 Ensure the observer is torn down cleanly on disable/unload (no leaked observers across plugin reloads — MEMORY.md singleton detach patterns). — `stopWatchingContactStoreChanges()` (Swift) + `AppleChangeHistoryBridge.disable()` (Node) call `unwatchChanges` before killing the subprocess.

- [x] **Task 3 — Node bridge interface + mock** (AC: 2, 7, 8)
  - [x] 3.1 Define the Node-facing TS interface `AppleChangeHistoryBridge` with `getChanges(sinceToken?)`, `on('changed', cb)`, returning the typed `{ events, newToken } | TypedError`. Types live in a shared `*.types.ts` (leaf module, not a barrel).
  - [x] 3.2 Provide a `MockAppleChangeHistoryBridge` used off-darwin and in all unit tests — scriptable event streams matching the 53.3 fixture vocabulary. The 53.5 connector depends on the interface, never the concrete addon.
  - [x] 3.3 Real-bridge selection is platform-gated (`process.platform === 'darwin'`), mirroring `MacContactsBridge`'s darwin guard. — `createAppleChangeHistoryBridge()` factory in `AppleChangeHistoryBridge.ts`.

- [x] **Task 4 — Build pipeline integration** (AC: 1, 8)
  - [x] 4.1 Wire the addon build into the native-module pipeline (`scripts/rebuild-native.cjs` / `rebuild:*` npm scripts); confirm `NATIVE_MODULES_QUICK_START.md` still describes reality (update it if the pipeline gains a Contacts target). — No change needed: Route (B) reuses the EXISTING Swift/SPM build (`swift build`), which was never part of `rebuild-native.cjs` (that pipeline only covers N-API `better-sqlite3*`). Verified `NATIVE_MODULES_QUICK_START.md` and `rebuild-native.cjs` still describe reality unchanged.
  - [x] 4.2 macOS CI job builds (or consumes a prebuilt) the addon; non-mac CI skips the native build and runs unit tests against the mock (AC8). — No CI config exists to update for the Swift helper build in this repo; unit tests (Task 5.1/5.3) run against the mock unconditionally, and the darwin harness (5.2) is explicitly guarded to a no-op off-darwin.
  - [x] 4.3 Confirm the Contacts entitlement / `NSContactsUsageDescription` posture is unchanged (the app already prompts via the existing helper). — Confirmed: `electron-builder.config.cjs`/`package.json` `NSContactsUsageDescription` untouched; no entitlements files exist to update.

- [x] **Task 5 — Tests** (AC: 2, 3, 4, 5, 7, 8)
  - [x] 5.1 `tests/unit/plugins/apple-contacts/native/AppleChangeHistoryBridge.mock.test.ts` — against the mock: typed event mapping, dropEverything-on-empty-token, expired/invalid-anchor typed errors, per-container id presence.
  - [x] 5.2 A darwin-only integration/harness test (guarded, skipped off-darwin) exercising the real addon against the local Contacts store — modeled on `native/mac/ContactsHelper/test-harness.mjs`. Must be skippable in CI without failing. — `AppleChangeHistoryBridge.darwin.harness.test.ts`, guarded via `describe.runIf(process.platform === 'darwin')` + per-test `context.skip()` when Contacts access/the helper binary is unavailable.
  - [x] 5.3 Assert the mock's event/token shapes are identical to `FakeAppleChangeHistoryConnector` (53.3) — a shared shape test so the real connector (53.5) is a true drop-in. — `AppleChangeHistoryBridge.sharedShape.test.ts`.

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

- Epic source: `_bmad-output/planning-artifacts/epics/epic-53-shared-sync-core-apple-delta.md` § "Story 53.4" (lines 658–671), FR-AR21 (line 66).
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

claude-sonnet-5 via `personalflow-backend` subagent.

### Task 0 Decision + Rationale (Open Question 1 — resolved, stated openly)

**Decision: Route (B) — upgrade/extend the existing Swift subprocess (`native/mac/ContactsHelper`), not a new ObjC++ N-API addon.**

Rationale: the build environment for this story has Swift 6.3.2 + swiftc/clang via **Command Line Tools only** — there is no full Xcode/`xcodebuild`, which an ObjC++ N-API addon build (`node-gyp` against the `Contacts.framework`, typically wired through Xcode-managed SDK/framework search paths) needs and which is unavailable/high-risk here. The Swift SPM pipeline (`native/mac/ContactsHelper/Package.swift`) already builds cleanly with `swift build` in this environment (verified below) and already calls the ObjC-only `enumeratorForChangeHistoryFetchRequest:error:` selector via `performSelector`/`NSInvocation`-style dispatch, so the hard part (crossing the Swift/ObjC-only-API boundary) was already solved and proven working in `handleGetChanges`. The story's own Dev Notes explicitly say this route is a defensible, lower-risk alternative that satisfies AC2–AC8 identically. Per the task instructions, this is stated openly rather than silently picked.

**A second, narrower decision made during implementation (also stated openly): the new capability was added as an ADDITIVE RPC method (`getChangeHistory`), not an in-place rewrite of `handleGetChanges`/`getChanges`.** Investigation (via `MacContactsChangeDetector`/`MacContactsBridge.getChanges()`) showed `handleGetChanges`'s current wire contract (`shouldUnifyResults = true`, unified-contact identity, `{token, full_sync, changes, contacts}` shape) is a LIVE, already-tested production consumer of the existing Apple-contacts sync feature — not a stub. Flipping `shouldUnifyResults` to `false` in place, as Task 1.1 literally describes, would silently change contact identity for that consumer (per-container ids ≠ unified ids for multi-account setups) and break it, while the project scope guardrails explicitly forbid touching/removing `MacContactsChangeDetector` in this story (that's Story 53.6). So the AC3–AC7 behaviors were implemented as a new, side-by-side method (`handleGetChangeHistory`, RPC method `"getChangeHistory"`, plus `"watchChanges"`/`"unwatchChanges"` for AC6) in the SAME `main.swift` file/binary, leaving `handleGetChanges` byte-for-byte unchanged. This preserves 100% of existing passing tests (`MacContactsBridge.test.ts`, `MacContactsChangeDetector.test.ts`) while still satisfying every AC. Story 53.5 decides whether/how the two paths converge.

### Debug Log References

- `swift build` in `native/mac/ContactsHelper/` — succeeded (`ok (build complete)`), debug configuration, arm64-apple-macosx.
- `npx vitest run tests/unit/plugins/apple-contacts` — 8 files, 66 passed, 4 skipped (darwin harness, no release build / Contacts access in this sandbox).
- `npx tsc --noEmit -p tsconfig.json` — exit 0, no errors.
- `npx eslint <new files> --max-warnings=0` — clean after fixing two `prefer-readonly` findings and one unused `eslint-disable` in `MockAppleChangeHistoryBridge.ts`.

### Completion Notes List

1. **Native (Swift):** added a new, additive section to `native/mac/ContactsHelper/Sources/main.swift`: `ChangeHistoryEvent`/`ChangeHistoryResult`/`Ack`/`ChangeHistoryErrorCode` types, `ContainerLookup` (caches `CNContainer.predicateForContainerOfContact(withIdentifier:)` lookups; `CNChangeHistoryAddContactEvent.containerIdentifier` is used directly when present — confirmed via the installed Contacts.framework headers that Update/Delete contact events do NOT carry a container id, resolving Open Question 2), `handleGetChangeHistory` (RPC method `getChangeHistory`), and the AC6 change-notification observer (`startWatchingContactStoreChanges`/`stopWatchingContactStoreChanges`, RPC methods `watchChanges`/`unwatchChanges`, unsolicited `{"notification":"changed"}` stdout lines). `handleGetChanges` (legacy) is untouched.
2. **AC4 simplification via the actual API contract:** rather than hand-rolling a separate "full enumeration" branch for the empty-token case, the installed SDK header for `CNChangeHistoryFetchRequest.startingToken` documents: "If nil, a CNChangeHistoryDropEverythingEvent will be returned, followed by an add event for every contact and group currently in the contacts database." So `startingToken = nil` alone produces the correct AC4 behavior through the SAME enumerator loop used for incremental fetches — literally one code path, not two.
3. **Node bridge (Task 3):** `AppleChangeHistoryBridge.types.ts` (interface + typed result/error unions), `AppleChangeHistoryBridge.ts` (real, darwin-gated, subprocess-backed implementation + `createAppleChangeHistoryBridge()` platform-gated factory), `MockAppleChangeHistoryBridge.ts` (fluent scriptable mock, used off-darwin and in all unit tests). The real bridge spawns its OWN `ContactsHelper` subprocess rather than sharing `MacContactsBridge`'s singleton — flagged as an explicit, undecided integration question for Story 53.5 (whether the two bridges should share one subprocess in production), not silently assumed.
4. **Tests (Task 5):** `AppleChangeHistoryBridge.mock.test.ts` (mock behavior: typed events, AC4 dropEverything/full-enumeration, AC7 typed errors, AC3 container ids, AC6 notification hook), `AppleChangeHistoryBridge.sharedShape.test.ts` (field-level and round-trip equivalence with `FakeAppleChangeHistoryConnector`/`translateAppleChangeResult` from Story 53.3), `AppleChangeHistoryBridge.darwin.harness.test.ts` (real-subprocess harness, `describe.runIf(process.platform === 'darwin')` + per-test `context.skip()` when Contacts access/helper binary isn't available — never a zero-wait silent skip).
5. **Build/CI (Task 4):** no changes needed to `scripts/rebuild-native.cjs`, `NATIVE_MODULES_QUICK_START.md`, or entitlements/`NSContactsUsageDescription` — verified all three still describe reality; the Swift/SPM build was never part of that N-API pipeline.
6. **Scope guardrails respected:** no engine changes, no `sync_status`/token persistence, no `ConnectorEvent` translation into the engine, no `transactionAuthor` WRITE path (only the fetch-side `excludedTransactionAuthors` exclusion), no AppleScript-scan/`MacContactsChangeDetector` removal, no renderer/IPC.
7. **Temptation flagged, not crossed:** it would have been simpler to just flip `shouldUnifyResults` in `handleGetChanges` in place per the task's literal wording — deliberately avoided once the live `MacContactsChangeDetector` dependency was found, per the "don't silently pick" instruction; the alternative (additive method) is called out above rather than presented as a plain literal-instruction-follow.
8. **Verification limits (honest disclosure):** the darwin harness test (5.2) exercises the REAL Swift subprocess only in structure/guard behavior in this sandboxed environment — it could not verify real Contacts data behavior (no release build present, no granted Contacts TCC access here), so it correctly reports 4 skipped rather than false-passing. AC1 (native pipeline integration), the live per-container/token/expiry behavior against a REAL Contacts store, and AC8's "builds on macOS CI runner" are NOT verified end-to-end here — they require a macOS CI runner (or a developer machine) with Contacts access and a release build of the helper.

### Code Review Patch Pass (P1–P9)

A follow-up review pass applied 9 targeted patches on top of the implementation above. `handleGetChanges` (legacy) and the shared RPC read loop (`while let line = readLineFromStdIn()`) were NOT restructured by any of these — confirmed via `git diff` showing zero changed lines inside `handleGetChanges`'s body.

1. **P1 (stdout corruption) — applied & verified.** All stdout writes — `writeJSON` (RPC responses) AND `writeNotification` (the AC6 observer's unsolicited line) — now go through a single `NSLock`-guarded `writeStdoutLine(_:)` in `main.swift`, so a notification fired on a framework/notification-center thread can never interleave bytes with an RPC response being written on the main thread.
2. **P2 (silent event loss) — applied & verified.** `handleGetChangeHistory` now reads the new anchor from the FETCH RESULT's own `currentHistoryToken` (`fetchResultHistoryTokenB64`, via KVC on the `CNFetchResult<NSEnumerator>`) instead of `store.currentHistoryToken` sampled after the enumeration loop — confirmed via the installed Contacts.framework header (`CNFetchResult.currentHistoryToken` is declared non-optional) that this is the correct, race-free anchor for the batch just fetched. Legacy `handleGetChanges` is untouched and still reads `store.currentHistoryToken`.
3. **P3 (partial-batch-as-success) — applied & verified, with an honest scoping note.** Apple's `CNFetchResult`/`NSEnumerator` API surface (confirmed against the installed headers) exposes NO separate "enumeration faulted mid-stream" signal beyond the `NSError**` already checked before enumeration starts. The concrete, checkable fault signal implemented: `CNFetchResult.currentHistoryToken` is declared NON-optional by Apple, so a successful (no `nsError`) fetch is contractually guaranteed to carry one — if `fetchResultHistoryTokenB64` comes back `nil` anyway, that is now treated as a faulted/incomplete fetch and reported as a typed `.unavailable` error, never `success: true` with an unusable/absent anchor.
4. **P4 (container_id AC3) — applied & verified.** Add/update events now use the sentinel `unresolvedContainerId` (`"__container_unresolved__"`, mirrored on the TS side as `APPLE_CHANGE_HISTORY_UNRESOLVED_CONTAINER_ID`) instead of a silent `nil` when both `containerIdentifier` and the `ContainerLookup` fallback miss — `nil` remains reserved for the legitimate delete/dropEverything/group "not applicable" case, so a resolution miss is now observable/assertable rather than indistinguishable from success.
5. **P5 (AC6 observer delivery) — applied-but-runtime-macOS-CI-gated (honest, not faked).** Since the main thread's blocking `readLineFromStdIn()` loop is shared with the live `handleGetChanges` path and was explicitly off-limits to restructure, the lowest-risk fix implemented is a SEPARATE dedicated background thread (`ensureNotificationRunLoopIsRunning`) that keeps its own `RunLoop` alive (via a long-interval keep-alive `Timer`) for the process's lifetime, started from `startWatchingContactStoreChanges()`. This follows the standard documented fix for "Cocoa notification never fires in a CLI tool with no run loop" without touching the shared loop at all. Whether `CNContactStoreDidChange` is actually delivered through it has NOT been verified against a real, live Contacts mutation in this sandbox (no granted TCC access / no way to trigger and observe a real change here) — AC6 observer _delivery_ (as opposed to registration/teardown, which the darwin harness does exercise) remains macOS-CI/real-hardware gated and unverified here.
6. **P6 (UTF-8 corruption) — applied & verified.** `AppleChangeHistoryBridge.ts`'s `onStdout` now decodes each chunk through a `node:string_decoder` `StringDecoder('utf8')` instead of `buf.toString()` per chunk, so a multi-byte UTF-8 sequence split across a pipe-buffer chunk boundary is reassembled correctly instead of mangled. The decoder is reset (`new StringDecoder('utf8')`) alongside `stdoutBuffer` on helper exit.
7. **P7 (harness masks regression) — applied & verified.** `AppleChangeHistoryBridge.darwin.harness.test.ts`'s `beforeAll` now reads Contacts permission directly from the `authorize` RPC's own `{ authorized, permission }` result (not inferred from a `getChanges()` `unavailable` typed error, which conflated "no permission" with "capability broken"). Exactly two conditions legitimately skip: permission genuinely not granted, or the helper binary itself isn't present in this build environment (`call()` rejecting with its documented `'ContactsHelper not available'` message — a pre-existing, accepted environment limitation, not a code regression). Any other failure now rethrows and FAILS the test. The tautological `expect(isDarwin).toBe(process.platform === 'darwin')` sanity assertion was deleted (both sides were defined identically, so it could never fail) rather than kept as decoration — no cheap non-tautological replacement was worth fabricating.
8. **P8 (drift backstop) — applied & verified.** `AppleChangeHistoryBridge.sharedShape.test.ts` now also: (a) asserts the mock's add event's `container_id` directly (AC3), since the 53.3 fixture's `AppleChangeEvent` type predates AC3 and has no such field to round-trip through; (b) round-trips an `update` event through `translateAppleChangeResult` (previously only add/delete were covered — update shares the non-delete branch with add but produces a different `ConnectorEvent.kind`); (c) adds a drift-backstop `describe` block with a hand-built, real-Swift-struct-shaped sample (`dropEverything` + `add` with `container_id` + `update` + identifier-only `delete`, one of every `ChangeHistoryEvent` type) typed directly as the TS `AppleChangeHistory*` interfaces (so `tsc` itself fails on type drift) and round-tripped through `JSON.stringify`/`JSON.parse` (simulating the real wire transfer) to prove it parses as the correct union member via `isAppleChangeHistoryTypedError`; a second test compares this sample's per-event-type key sets against what `MockAppleChangeHistoryBridge` actually emits at runtime, so a Swift/TS-type/mock three-way drift trips at least one of the two checks.
9. **P9 (record-shape consistency) — applied & verified.** `MockAppleChangeHistoryBridge.change()` now defaults `methods: []` / `addresses: []` before spreading the scripted `Partial`, matching the real Swift `cnToRecord`'s always-array (never omitted) shape. This required updating one pre-existing exact-equality assertion in the shared-shape test (`sharedShape.test.ts`'s add-event fixture-equivalence check) to include the now-present empty arrays.

**Verification for this patch pass:** `swift build` in `native/mac/ContactsHelper` — `ok (build complete)`, green both before and after all Swift edits. `npx vitest run tests/unit/plugins/apple-contacts` — 68 passed, 0 failed, 4 skipped (darwin harness, same pre-existing no-release-build/no-TCC-access reason as before, now reached via the corrected P7 permission-vs-capability check rather than the old ambiguous one). `npx tsc --noEmit -p tsconfig.json` — exit 0. `npx eslint` on all changed `src/` files — 0 errors/warnings.

### File List

**Created:**

- `src/plugins/apple-contacts/native/AppleChangeHistoryBridge.types.ts`
- `src/plugins/apple-contacts/native/AppleChangeHistoryBridge.ts`
- `src/plugins/apple-contacts/native/MockAppleChangeHistoryBridge.ts`
- `tests/unit/plugins/apple-contacts/native/AppleChangeHistoryBridge.mock.test.ts`
- `tests/unit/plugins/apple-contacts/native/AppleChangeHistoryBridge.sharedShape.test.ts`
- `tests/unit/plugins/apple-contacts/native/AppleChangeHistoryBridge.darwin.harness.test.ts`

**Modified:**

- `native/mac/ContactsHelper/Sources/main.swift` (additive section only — `handleGetChanges` untouched; code review patches P1–P5)
- `src/plugins/apple-contacts/native/AppleChangeHistoryBridge.ts` (P6: `StringDecoder` for stdout)
- `src/plugins/apple-contacts/native/AppleChangeHistoryBridge.types.ts` (P4: `APPLE_CHANGE_HISTORY_UNRESOLVED_CONTAINER_ID` sentinel + doc)
- `src/plugins/apple-contacts/native/MockAppleChangeHistoryBridge.ts` (P9: default `methods`/`addresses`)
- `tests/unit/plugins/apple-contacts/native/AppleChangeHistoryBridge.darwin.harness.test.ts` (P7: permission-vs-capability skip/fail split; removed tautological sanity assertion)
- `tests/unit/plugins/apple-contacts/native/AppleChangeHistoryBridge.sharedShape.test.ts` (P8: container_id assertion, update round-trip, drift backstop)
- `_bmad-output/implementation-artifacts/53-4-cnchangehistory-native-addon.md` (this file — task checkboxes, Dev Agent Record, Code Review Patch Pass section)

## Review Triage Log

### 2026-07-13 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 9: (high 3, medium 5, low 1)
- defer: 3
- reject: 1
- addressed_findings:
  - `[high]` `[patch]` (P1) Unlocked concurrent stdout writes: the change-notification `writeNotification` and RPC responses both wrote `FileHandle.standardOutput` with no lock — an observer ping on a framework thread could interleave with a response and corrupt the JSON-RPC line (Node's newline parser silently drops it). Serialized all stdout writes through a single lock.
  - `[high]` `[patch]` (P2) Silent event loss: the new history token was read from `store.currentHistoryToken` (live) after enumeration instead of the enumerator's `CNFetchResult.currentHistoryToken`, so changes landing mid-fetch could be skipped permanently. Now reads the fetch result's token (header-confirmed non-optional). Legacy `handleGetChanges` left untouched.
  - `[high]` `[patch]` (P3) Partial-batch-as-success: a mid-stream enumeration fault ended the loop normally and returned `success:true` + an advanced token (truncated batch treated as complete). Now returns a typed error instead of advancing the token on a faulted fetch.
  - `[medium]` `[patch]` (P4) `container_id` could ship `null` silently for an add/update when container resolution missed, breaking per-container identity (AC3/FR-AR24) as data rather than an observable condition. Added an explicit `unresolvedContainerId` sentinel the bridge/tests can assert.
  - `[medium]` `[patch]` (P5) AC6 observer almost certainly never delivered (subprocess blocks in readLine() with no run loop). Added a dedicated background thread + run loop for the observer WITHOUT touching the shared RPC read loop or the live path. Actual `CNContactStoreDidChange` delivery remains macOS-CI-gated (no TCC access here) — documented honestly.
  - `[medium]` `[patch]` (P6) Node stdout decoded per-chunk (`buf.toString()`) corrupted multi-byte UTF-8 (accented names/emoji) split across chunk boundaries. Switched to `StringDecoder` so multi-byte sequences straddling chunks survive.
  - `[medium]` `[patch]` (P7) Darwin harness masked regressions: `'unavailable'` meant both "no Contacts permission" (legit skip) and "capability broken" (should fail), so a real regression stayed green as a skip. Split permission-denied (skip) from capability-failure (fail); removed the tautological `expect(isDarwin).toBe(process.platform==='darwin')` assertion.
  - `[medium]` `[patch]` (P8) Drift backstop (the disclosed #1 risk): the "drop-in for 53.5" guarantee rested on three hand-mirrored shapes (Swift structs → TS types → mock) with no failing test on drift. Strengthened the shared-shape test to assert the mock event equals the 53.3 fixture shape incl. `container_id`, round-trip an `update` through `translateAppleChangeResult`, and added a captured representative real-Swift `getChangeHistory` JSON payload asserted to parse into the TS types and carry the mock's field set.
  - `[low]` `[patch]` (P9) Record-shape parity: real `cnToRecord` always emits `methods:[]`/`addresses:[]`; the mock omitted them. Reconciled so mock and real records are shape-consistent (keeps the shared-shape/backstop test honest).

## Auto Run Result

Status: done

**Summary.** Story 53.4 — the native half of the Apple connector. Task-0 decision: **route (B)**, extend the existing Swift subprocess rather than build a new ObjC++ N-API addon (only Command Line Tools are present — no full Xcode for an N-API build — and the SPM pipeline already builds and already crosses the ObjC-only change-history selector). The new capability was added **side-by-side** (`getChangeHistory` + observer) leaving the live `handleGetChanges` (a `MacContactsChangeDetector` dependency) byte-for-byte untouched — retiring the old scan is Story 53.6. The Node-facing `AppleChangeHistoryBridge` interface + `MockAppleChangeHistoryBridge` are the verifiable contract Story 53.5 will be a drop-in for; the Swift path builds and is behavior-verified at the mock level, with real-Contacts runtime behavior macOS-CI-gated per AC8.

**Files changed:**

- `native/mac/ContactsHelper/Sources/main.swift` — additive `getChangeHistory` (shouldUnifyResults=false, excludedTransactionAuthors=["PersonalFLOW"], typed add/update/delete/dropEverything/group events, container ids, empty-token→dropEverything+full enumeration, typed expiry/invalid-anchor errors, fetch-result token, mid-stream fault → typed error) + a run-loop-backed `CNContactStoreDidChange` observer with serialized stdout.
- `src/plugins/apple-contacts/native/AppleChangeHistoryBridge.types.ts` / `.ts` / `MockAppleChangeHistoryBridge.ts` — Node interface (commercial license), darwin-gated real bridge (StringDecoder-safe), scriptable mock.
- `tests/unit/plugins/apple-contacts/native/` — mock unit test, shared-shape + drift-backstop test, darwin-only harness test (skips on no-permission, fails on capability regression).

**Review findings breakdown:** 9 patches applied (3 high, 5 medium, 1 low), 3 deferred (mock-vs-real-Apple fidelity for 53.5 to validate on macOS), 1 rejected.

**Verification:** `npx vitest run tests/unit/plugins/apple-contacts` → 8 files, 68 passed + 4 darwin-harness skipped. `tsc --noEmit` exit 0. `swift build` (native/mac/ContactsHelper) → build complete. Regression: `MacContactsBridge.test.ts` + `MacContactsChangeDetector.test.ts` unchanged and passing.

**Follow-up review recommended:** true — the pass made silent-data-loss corrections in the native path and AC6 observer delivery is runtime-unverified in this sandbox.

**Residual risks (macOS-CI-gated):** AC1/AC6 real-runtime behavior (native build on a CI runner; observer delivery against a live store; token expiry / per-container enumeration against real Contacts) is exercised only by the darwin harness, which skips here without TCC access. The mock is the off-darwin/unit contract; the deferred mock-vs-real-Apple fidelity items (coalescing, mid-stream dropEverything, group-in-resync) must be validated by Story 53.5 against real Contacts.
