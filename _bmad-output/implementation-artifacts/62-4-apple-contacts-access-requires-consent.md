---
baseline_commit: 736886dadee20b5c5ad3ac2cca484c14818ac4cb
---

# Story 62.4: Apple Contacts access requires consent

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a privacy-conscious macOS user,
I want reading my Contacts and writing back to them to be separately consented, and both to stop when I withdraw permission,
so that letting PersonalFLOW read my contacts never silently grants it permission to modify them.

**Epic context:** Fourth story of Epic 62. Story 62.1 (merged as `801de86c9`) wrote the seal. Story 62.2 (`ready-for-dev`, **not implemented**) writes the `user_granted` record. Story 62.3 (`ready-for-dev`, **not implemented**) creates the shared interlock predicate this story is required by FR10 to route through. This story is the only one in the epic that **inverts a gate that already ships** — `appleConsentGate` exists, is live, and deliberately fails open. Everything here is a behaviour change to working code, not new construction.

**Audience:** Main process only. No renderer, no UI, no i18n. Refusal *surfacing* is Story 62.6; this story only has to produce the codes honestly and log the one refusal that cannot be returned (AC3).

### 🚧 Blocking precondition — 62.4 must not merge before 62.3

**62.4 must not merge until 62.3 is on `dev`.** Two independent reasons, both hard:

1. **FR10 has no artefact without it.** The shared interlock (`src/services/kg/privacy/consentInterlock.ts`), the `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE` constants, and `CONSENT_BACKFILL_SEAL_KEY`'s relocation are all *created by 62.3* (62.3 AC1, AC6). Landing 62.4 first forces a second, independently-maintained copy of the classification inside the Apple plugin — which is the precise failure mode the design spec names: *"an interlock that is correct in the Apple gate and forgotten in the Gmail gate looks correct in every test that exercises them separately"* (`docs/superpowers/specs/2026-08-13-consent-on-activation-design.md:218-222`). FR10 would be satisfied on paper and violated in fact.
2. **62.3's own precondition rides through.** 62.3 must not merge before 62.2, because `runConsentBackfill` seals **unconditionally** (`src/electron/initialization/consent-backfill.ts:84-99` — `grandfatherGmail`/`grandfatherMacContacts` early-return on a fresh install, then `writeSetting(CONSENT_BACKFILL_SEAL_KEY, true)` runs anyway at `:94`). A fresh install is therefore **sealed with zero Consent records**. Combined with AC4 below, that makes every Apple read operation refuse on a fresh install, and the only writer of `granted: true` for `mac_contacts` is 62.2's dialog (NFR4). **Before opening this PR, confirm 62.2's dialog covers `macContacts` and has landed** — not just 62.3.

Order: 62.2 → 62.3 → 62.4. Verify both are on `dev`, not merely `ready-for-dev`.

### ⚠️ Read this before writing any code

Eight verified facts. **Five contradict the epic or the design spec.**

**Fact 1 — the gate you are inverting argues against itself in prose, and the prose must be rewritten too.** `isConsentRevoked` (`src/plugins/apple-contacts/services/appleConsentGate.ts:33-38`) returns `true` **only** for `granted === false && revoked_at != null`. Its doc comment at `:22-31` does not merely describe that — it *argues* for it: treating "absent" as "revoked" *"would brick sync for every pre-Story-6-4 install."* That argument was correct when written and is now obsolete: the seal is what makes the inversion safe. **Invert the code and leave the comment, and the next reader will revert the code.** Rewriting `:22-31` and `:40-46` is part of AC1, not tidying.

**Fact 2 — `isPrivacyConsentRevoked` returns a plain `boolean` (`:47-55`) and a boolean cannot carry `CONSENT_UNAVAILABLE`.** The epic's last AC (FR25) demands refusal with that code when the consent read throws. Today there is **no try/catch anywhere in the file**: `getConsent` wraps its body in `safeExecute` (`ConsentService.ts:281`), so a store error arrives as `{ success: false }`, `:51-53` maps that to `undefined`, and `isConsentRevoked(undefined)` returns `false` → **an unreadable consent store silently allows**. That behaviour is pinned by two passing tests (Fact 4). The signature change is spelled out in AC2; it is a rename, not an edit, and the rename is load-bearing (AC2).

**Fact 3 — the epic names three entrypoints; there are five gate consultations, and the inventory it gives is wrong in both directions.** Verified by reading every call site:

| # | Entrypoint | Site | Direction | Consent | `writeBackEnabled` |
|---|---|---|---|---|---|
| 1 | `AppleContactsSyncService.syncFromApple` | `:375-387`, gate at `:380` | read | ✅ | — |
| 2 | `AppleContactsSyncService.syncToApple` | `:389-398`, gate at `:391` | **writes nothing** (Fact 6) | ✅ | ❌ |
| 3 | `AppleContactsWriteBack.syncContactToApple` | `:490-515`, gates at `:505`, `:510` | write | ✅ | ✅ |
| 4 | `AppleContactsWriteBack.processWriteBackQueue` | `:653-693`, gates at `:661`, `:666` | write | ✅ | ✅ |
| 5 | `AppleContactsPlugin.runEngineOnce` | `index.ts:426-480`, gate at `:434` | **both** | ✅ | ❌ |

"Import from Apple" is not its own entrypoint: `importContacts` (`:351-362`) and `syncContacts` (`:368-373`) both funnel through `syncFromApple`, and so does `AppleContactsConnector.fetchData` (`src/plugins/apple-contacts/connector/AppleContactsConnector.ts:203-217`, `:206`), which `connector:sync` reaches over IPC — the same class of bypass 62.3's Fact 1 found on the Gmail side, except here it is already covered. Conversely the engine run (#5) is bidirectional and gated on consent alone; see Open Question 1.

**Fact 4 — seven passing assertions across two unit files must be inverted, not deleted.** This is the single riskiest property of the story; 62.3's AC5 flagged "two pinned behaviours" and undercounted.

| File:line | Currently asserts | Becomes |
|---|---|---|
| `tests/unit/plugins/apple-contacts/services/appleConsentGate.test.ts:30-35` | absent record → not revoked | sealed → refuse; unsealed → allow |
| `…:37-40` | `granted:false, revoked_at:null` → not revoked | same three-state treatment (interlock branch 4) |
| `…:53-58` | unreadable store → not revoked | `CONSENT_UNAVAILABLE` |
| `tests/unit/plugins/apple-contacts/services/AppleContactsSyncService.consentGate.test.ts:145-146` | `setConsent(null)` → not revoked | sealed → refuse |
| `…:149-153` | unreadable store → not revoked | `CONSENT_UNAVAILABLE` |
| `…:207-218` | never-granted does not block the drain | sealed → blocks the drain |
| `…:220-231` | failed read does not block the drain | blocks with `CONSENT_UNAVAILABLE` |

Plus **shape** changes (not inversions) in `tests/unit/plugins/apple-contacts/services/AppleContactsWriteBack.test.ts:117`, `:145`, `:176`, `:189`, `:660-673`, `:680-696`, `:707-708`, `:1247` and `tests/unit/plugins/apple-contacts/AppleContactsPlugin.test.ts:51`, `:550-568`. **Say in the PR body that this story inverts green tests, and list these seven.** A reviewer skimming a diff full of `toBe(false)` → `toBe(true)` has no other way to tell an intended inversion from an accident.

**Fact 5 — the existing consent-gate harness cannot express the seal, because its settings fake returns `true` for every key.** `AppleContactsSyncService.consentGate.test.ts:89-92` wires `getSetting: vi.fn().mockResolvedValue({ success: true, data: true })`. Under this story that fake makes the store **sealed** in every one of its cases, for free — and it is the same fake that supplies `macContacts.writeBackEnabled`. So "sealed" and "write-back enabled" would be *the same boolean*, which is exactly the coincident-discriminator trap: the four-combination table in AC6 cannot be distinguished by a fixture where two of its axes are one variable. Every fixture this story touches must switch on the key (AC11).

**Fact 6 — `syncToApple` does not write to Apple.** `importSync.syncToApple` (`src/plugins/apple-contacts/services/AppleContactsImportSync.ts:437-489`) reads the contact, converts it, `logger.info`s it, and saves an `apple_sync_state` row (`:482`). There is no `MacContactsBridge` call and no connector upload anywhere in the function. It also has **zero callers** outside the service method that wraps it (verified by grep across `src/`) and no IPC channel. So its gate-on-consent-but-not-on-`writeBackEnabled` shape at `:391` is *not* an FR32 violation — but it reads exactly like one, and a reviewer will flag it. Record it; do not "fix" it here (AC12).

**Fact 7 — `AppleWriteBackTap` never consults consent, and that is correct.** It gates only on `macContacts.writeBackEnabled`, per KG edit (`src/plugins/apple-contacts/sync/AppleWriteBackTap.ts:170`, `:247-262`). Its writes land in `contact_source_records` through `AppleLocalStore` (`index.ts:212-215`; `sync/AppleLocalStore.ts:99-103`, `:122`) — a PersonalFLOW table, not the user's Contacts. The only route from there to Apple is `triggerSync` → `AppleSyncTrigger`/`AppleSyncRunner` → `runEngineOnce` (`index.ts:170`, `:238`, `:426`), which **is** consent-gated. Pin that chain (AC10) rather than adding a redundant gate. Do **not** touch `tests/unit/plugins/apple-contacts/sync/AppleWriteBackTap.test.ts:83`, which asserts the settings fake is called with *exactly* `macContacts.writeBackEnabled`.

**Fact 8 — fixing `AppleContactsSyncService.ts:133` does not unlock a global constructor guard.** `new ConsentService(` appears at four sites in `src/`: `src/core/composition/adapters/ElectronAdapter.ts:71` (allowed — `src/core/composition/`), `src/electron/initialization/consent-backfill-wiring.ts:57` (allowed — `src/electron/initialization/`), `src/plugins/apple-contacts/services/AppleContactsSyncService.ts:133` (this story removes it), and **`src/electron/handlers/migrated/privacyHandlers.ts:66`** — which is *not* under any entry of `ALLOWED_CONSTRUCTION_PATHS` (`tests/unit/architecture/composition-root-gate.test.ts:44-61` allows `src/electron/initialization/`, `serviceInitialization.ts`, `serviceManager.ts` — not `src/electron/handlers/`). So adding `'new ConsentService('` to `GUARDED_CONSTRUCTORS` (`:67-72`) still goes red on arrival. **Do not add it.** AC14 widens 62.3's gmail-scoped sweep to `src/plugins/**` instead, which this story makes green and which stays green.

## Acceptance Criteria

> **AC0 (blocking, not a code change):** every criterion below assumes **62.2 and 62.3** are already on `dev`. See the Blocking precondition.

1. **AC1 — `appleConsentGate` becomes three-state and routes through 62.3's interlock (FR7, FR9, FR10, FR11, NFR3).**
   `isConsentRevoked` (`appleConsentGate.ts:33-38`) is **replaced**, not supplemented: the policy decision is delegated to the pure interlock function 62.3 creates in `src/services/kg/privacy/consentInterlock.ts`, called with `(consent record, seal present)`. No copy of the four-branch classification survives anywhere under `src/plugins/apple-contacts/**`.
   **The doc comments at `:22-31` and `:40-46` are rewritten in the same commit** (Fact 1). The new text must state: absence refuses **when the seal is present** and allows when it is absent; the seal — written only after a complete backfill (`consent-backfill.ts:92-95`) — is what makes the inversion safe; and an explicit revocation refuses on both branches. Leaving the old "would brick sync for every pre-Story-6-4 install" argument beside inverted code is a defect this AC exists to prevent.
   **Routing is asserted by substitution, not by restating the table.** A test that re-enumerates the four branches inline passes just as happily against a copy-pasted predicate. Assert routing by mocking `consentInterlock` (`vi.mock`) and proving the Apple gate's verdict tracks the mock's return value for at least two distinct verdicts. This is the "a test asserts the routing per gate" clause the epic wrote for 62.3 and 62.3 explicitly deferred here (62.3 Dev Notes, *"the Apple-side routing assertion belongs to 62.4 and must not be silently dropped there"*).

2. **AC2 — the gate returns a decision, not a boolean, and the rename is mandatory (FR25).**
   `appleConsentGate` exports
   `evaluateMacContactsConsent(consentService: Pick<ConsentService, 'getConsent'>, isSealed: () => Promise<boolean>): Promise<ConsentDecision>`
   where `ConsentDecision = 'allow' | typeof CONSENT_REQUIRED | typeof CONSENT_UNAVAILABLE`, with both constants **imported from 62.3's interlock module** (62.3 AC6) and never retyped as string literals. `import type { ConsentService }` stays type-only and the injected `Pick<>` shape is preserved — that half of `:47-55` is already the pattern the design spec endorses (`:138-146`).
   **`isPrivacyConsentRevoked` must not survive as a name.** Every call site today is written `if (await …isPrivacyConsentRevoked()) { refuse }`. `'allow'` is truthy, so a same-named function returning the new union **inverts every gate into refuse-always** — and TypeScript will not catch it in tests, because `WriteBackDeps.isPrivacyConsentRevoked` (`AppleContactsWriteBack.ts:302`) is faked with bare `vi.fn()` (`AppleContactsWriteBack.test.ts:117`, `:145`) and `AppleContactsPlugin.test.ts:51`/`:559` inject it as an untyped object literal. Renaming forces every site to be revisited by the compiler.
   Consequently: `AppleContactsSyncService.isPrivacyConsentRevoked()` (`:600-612`) → `checkMacContactsConsent(): Promise<ConsentDecision>`; `WriteBackDeps.isPrivacyConsentRevoked` (`:296-302`) → `checkMacContactsConsent: () => Promise<ConsentDecision>`; the plugin's engine call site (`index.ts:434`) follows.

3. **AC3 — every refusal carries `code`, and the one entrypoint that structurally cannot is named (⚠️ EPIC CORRECTION) (FR25).**
   Four of the five sites return a `ServiceResult`, which already carries `code?: number | string` (`src/utils/ServiceResultBuilder.ts:5-12`) — no type change. Each returns `{ success: false, error, code }`:
   - `syncFromApple` (`AppleContactsSyncService.ts:381-385`), `syncToApple` (`:392-396`), `syncContactToApple` (`AppleContactsWriteBack.ts:511`), `processWriteBackQueue` (`:667`).
   - `PRIVACY_CONSENT_REVOKED_ERROR` (`AppleContactsWriteBack.ts:272-273`) stays the message for `CONSENT_REQUIRED`; it is pinned by `AppleContactsSyncService.consentGate.test.ts:132-134` and asserted verbatim by `tests/integration/plugins/consent-revoke-gate.test.ts`. A **new, distinct** exported message constant accompanies `CONSENT_UNAVAILABLE` — reusing the revoked message for an unreadable store is precisely the "reported as a decision the user made" error FR35 exists to prevent.
   - **`runEngineOnce` cannot carry a code.** It returns `{ success: boolean; data?: { total: number } }` (`index.ts:426-428`) — not a `ServiceResult` — and its only consumer is `AppleSyncRunner` (`:170`) driving the scheduler. **So the epic's last AC ("an Apple operation … is refused with `CONSENT_UNAVAILABLE`") is unsatisfiable at that entrypoint.** The decision is **logged with the code** at the existing log line (`index.ts:435-438`), the return stays `{ success: false }`, and 62.6 must not expect to surface a consent code originating from the engine pass. Amend the epic in this PR (62.1's FR12 and 62.3's AC11 precedent).

4. **AC4 — read direction: sealed + absent refuses; unsealed + absent allows (FR7, FR11, NFR3).**
   Asserted at **two** sites, not one: `syncFromApple` (returns `CONSENT_REQUIRED`) and `runEngineOnce` (returns `{ success: false }`, logs the code, and `runAppleSyncOnce` is never called — mirror the existing assertion at `AppleContactsPlugin.test.ts:565-570`). The unsealed branch must be reachable in the field, not only in tests, and it is: the Apple plugin is registered and loaded inside `initializeIntegrationServices` (`src/electron/initialization/integration-services.ts:129`, `:144-157`) — which starts the auto-sync scheduler during `onLoad` — while `scheduleConsentBackfill` runs later, from `src/main/index.ts:338`, *after* `registerHandlersWithFactory` at `:326`. The first engine tick of a session can legitimately observe an unset seal.

5. **AC5 — an explicit revocation refuses on both seal branches (FR9).**
   `granted: false` + stamped `revoked_at`, seal present **and** seal absent → `CONSENT_REQUIRED` in both, at every entrypoint. This is the one behaviour that does **not** change; assert it explicitly so the inversion elsewhere cannot quietly take it with it.

6. **AC6 — the four-combination write-back table, each row pinned by refusal identity (FR32, FR33).**
   Asserted at both real write entrypoints (`processWriteBackQueue`, `syncContactToApple`):

   | `mac_contacts` consent | `macContacts.writeBackEnabled` | Expected |
   |---|---|---|
   | granted | `true` | **proceeds** — `dequeue` is called / the write is attempted |
   | granted | `false` | refused with `error: 'Write-back is not enabled'`, **no consent code** |
   | absent (sealed) or revoked | `true` | refused with `code: 'CONSENT_REQUIRED'` |
   | absent (sealed) or revoked | `false` | refused with `error: 'Write-back is not enabled'` — because `isWriteBackEnabled` is evaluated **first** (`AppleContactsWriteBack.ts:505`, `:661`) |

   **Row 4 is the trap.** A test that asserts only `success === false` there proves nothing about the consent gate — the write-back flag alone already produces that result. Pin the exact `error`/`code` on every row, and record the check ordering rather than writing an assertion that would accept either refusal. Row 4 also settles FR32's "the write-direction flag alone never authorises it": with the flag `true` and consent absent, row 3 refuses.
   FR33's second clause is row 2 plus a read-direction assertion in the same test: with consent granted and `writeBackEnabled: false`, `syncFromApple` still succeeds. Disabling write-back must not disable import.

7. **AC7 — granting consent never touches `writeBackEnabled`, asserted with something that can fail (⚠️ EPIC AC IS VACUOUS) (FR32).**
   The epic's version — *"When the grant is written / Then `macContacts.writeBackEnabled` is not modified as a side effect"* — **cannot fail as written.** `ConsentService`'s constructor is `(db, entityService, auditLogService?)` (`ConsentService.ts:107-113`); it holds no settings port at all, so no consent write *can* reach that key. Asserting it against a settings mock nothing writes is a tautology.
   Replace with two checks that discriminate:
   - **Static sweep:** no consent-writing module contains the string `macContacts.writeBackEnabled` — `src/services/kg/privacy/**`, `src/electron/handlers/migrated/privacyHandlers.ts`, `src/electron/initialization/consent-backfill*.ts`, and 62.2's consent dialog/hook files. Today the only `src/` writers of that key are `src/renderer/src/components/settings/panels/hooks/useAppleSync.ts:517-521` and `src/services/kg/settings/appSettings/AppSettingsService.ts:453` (a default), and the only readers are the four gate sites plus `macContactHandlers.ts:370` — verified by grep.
   - **Behavioural, in the `node-db` integration test:** after `revokeConsent('mac_contacts')` over real SQLite, `getSetting('macContacts.writeBackEnabled')` returns exactly what it did before. Revocation must not permanently disable write-back behind the user's back, which is the failure 62.5's revoke flow would otherwise inherit.

8. **AC8 — uncached on *both* inputs, on one instance (FR8).**
   Two tests, same gate instance, no restart between calls:
   - **Consent flips.** Revoke between two `syncFromApple` calls → the second refuses.
   - **The seal flips.** Flip the seal absent → present between two calls with consent absent throughout → the first allows and the second **refuses**. Without this case an implementation that reads consent every call but caches the seal **at construction** passes AC1–AC7 while being ungated for an entire session — and AC4 documents exactly the race that makes that reachable. "Uncached" means both inputs.
   Preserve the existing call-time proof at `AppleContactsSyncService.consentGate.test.ts:190-205` (revoke → refuse → re-grant → the intact queue drains) — it is the FR8 evidence the integration suite already leans on.

9. **AC9 — all three entrypoints the epic names are asserted, using the corrected inventory (FR7, FR8, FR33).**
   Assertions land on: (a) `syncFromApple` — which covers `importContacts`, `syncContacts` and `AppleContactsConnector.fetchData`/`connector:sync`; (b) `processWriteBackQueue` **and** `syncContactToApple` — which cover `macContacts:processWriteBackQueue` (`macContactHandlers.ts:406`), `macContacts:retryFailedWriteBacks` (`:428`) and the auto-sync drain (`AutoSyncWriteBackDrain.ts:48`); (c) `runEngineOnce`. One test per entrypoint minimum. *"All three entrypoints are asserted, not just one"* is the epic's own wording and the reason this AC is separate from AC4.

10. **AC10 — `AppleWriteBackTap` stays ungated, and the chain that makes that safe is pinned (Fact 7).**
    No consent gate is added to the tap. Instead a test pins the chain: the tap's `triggerSync` dependency is the runner's notify (`index.ts:238`), and the runner's callback is `runEngineOnce` (`:170`), which refuses on a revoked consent. If a future refactor ever has the tap upload directly, that test goes red. Record in the PR that a KG edit made while consent is revoked still projects onto `contact_source_records` and still tombstones there — local rows only, no Apple access — and that this is the same "queue stays intact so re-granting resumes cleanly" property the write-back path already has (`AppleContactsWriteBack.ts:664-665`).

11. **AC11 — every settings fixture discriminates by key (mutation-proofing, Fact 5).**
    No fixture in this story may return one value for all settings keys. `CONSENT_BACKFILL_SEAL_KEY` (`'privacy.consentBackfill.v1'`) and `'macContacts.writeBackEnabled'` must be independently settable in every harness, and `AppleContactsSyncService.consentGate.test.ts:89-92` is rewritten accordingly. A fixture where the seal and the write-back flag are the same boolean cannot distinguish AC6's rows 2, 3 and 4 from one another, and would pass against an implementation that never reads the seal at all.
    Guard the seal **value** exactly as the backfill does — `result?.success === true && result.data === true` (`consent-backfill.ts:124-129`); `getSetting` is not a discriminated union. But distinguish it from a **throw**: a clean read returning anything but `true` means genuinely unsealed → allow; a read that throws means the store is unreadable → `CONSENT_UNAVAILABLE`. `consent-backfill.ts:isSealed` lumps the two, correctly for its purpose and incorrectly for a gate. State this divergence in the gate's doc comment.

12. **AC12 — the two false-positive FR32 readings are recorded, not "fixed" (Fact 6, Fact 7).**
    A Dev Note (and a line in the PR body) records that `syncToApple` (`AppleContactsSyncService.ts:389-398`) is gated on consent but not on `writeBackEnabled` **and that this is not an FR32 violation** because `importSync.syncToApple` (`AppleContactsImportSync.ts:437-489`) performs no Apple write — it saves an `apple_sync_state` row and nothing else. Do **not** add `isWriteBackEnabled` to it in this story: that would change a public method's refusal semantics for zero safety gain. **File a separate issue** — a public method named `syncToApple`, gated as though it wrote, that silently writes nothing, is its own bug and predates this epic.

13. **AC13 — the inverted tests are enumerated in the PR body, not discovered in review (Fact 4).**
    The PR description lists the seven inverted assertions with file:line and the reason each flips, and states plainly that this story changes passing tests. Each is **rewritten to assert the new behaviour on both seal branches** — never deleted, never `.skip`ped. A deleted inversion is indistinguishable from a coverage regression, and these seven are the story's only proof that the fail-open era ended.

14. **AC14 — the ADR-011 smell at `AppleContactsSyncService.ts:133` is removed, and the sweep is widened to `src/plugins/**` (ADR-011, Additional Requirements) (Fact 8).**
    **Decision: yes, this story fixes it.** Justification: 62.3 adds `readonly consentService: ConsentService` to `PluginContext` — **non-nullable** (62.3 AC10) — and wires it in `buildElectronContext` (`integration-services.ts:215-262`). The Apple plugin already receives `ctx` at `onLoad` (`index.ts:100`) and already calls setters immediately after constructing the service (`:134`). This is the site CLAUDE.md names as *"the real smell"* and the design spec names as *"what the Gmail work must not copy"* (`:148-155`); leaving it while 62.3 fixes the analogous Gmail wiring would leave the epic's own exemplar violation standing.
    - `this.consentService = new ConsentService(db, entityService as unknown as EntityServiceFacade)` (`:129-136`) is deleted, along with the `import { ConsentService }` **value** import at `:49` (it becomes `import type`) and the double cast.
    - The service receives the instance as an **optional 7th constructor parameter** (the constructor already carries `eslint-disable max-params` at `:103`). Optional is for the **31 test construction sites across 11 files** only; the composition point at `index.ts:126-133` passes `ctx.consentService` unconditionally.
    - **A missing port must refuse, never allow.** `consentService === undefined` → `CONSENT_UNAVAILABLE`; `this.settingsService === undefined` (still an optional setter, `:90`, `:150-152`) → `CONSENT_UNAVAILABLE`. An unwired dependency is a wiring bug, not evidence that the store is unsealed — mapping it to "unsealed → allow" is the silent fail-open this AC exists to close. A test asserts both.
    - **The sweep:** widen the gmail-scoped case 62.3 adds to `tests/unit/architecture/composition-root-gate.test.ts` so it covers `src/plugins/**` — asserting no file under `src/plugins/` contains `new ConsentService(`. After this change that set is empty and stays empty. **Do not** add `'new ConsentService('` to the global `GUARDED_CONSTRUCTORS` (`:67-72`): `privacyHandlers.ts:66` sits in `src/electron/handlers/`, which no entry of `ALLOWED_CONSTRUCTION_PATHS` (`:44-61`) permits, so the global guard would be red on arrival against a violation this story does not own. Record `privacyHandlers.ts:66` in the PR as the one remaining blocker to a global guard.
    - Refresh the `consentWriteMutex` comment (`ConsentService.ts:58-65`) once more: 62.3 raises its stale list of three sites to five; this story removes one, leaving **four**. The mutex is module-scoped (`:66`) so the count never affected correctness — say so rather than letting the next reader re-derive it.

## Tasks / Subtasks

- [ ] **Task 1 — Invert the gate** (AC: 1, 2, 11)
  - [ ] 1.1 Rewrite `src/plugins/apple-contacts/services/appleConsentGate.ts`: delete `isConsentRevoked`'s local policy, import the interlock + both code constants from `src/services/kg/privacy/consentInterlock.ts` (62.3 AC1/AC6), export `ConsentDecision` and `evaluateMacContactsConsent(consentService, isSealed)`.
  - [ ] 1.2 Rewrite the doc comments at `:22-31` and `:40-46` — the fail-open argument is now false (Fact 1). State the interlock, the seal's role, and the throw-vs-clean-read distinction (AC11).
  - [ ] 1.3 Wrap the whole gate body in try/catch → `CONSENT_UNAVAILABLE`, and handle `getConsent`'s `{ success: false }` the same way. This **diverges deliberately** from today's `:51-53`, which maps a failed read to `undefined` and allows; 62.3 AC5 already recorded that 62.4 inherits the divergence.
  - [ ] 1.4 Seal reader: `getSetting(CONSENT_BACKFILL_SEAL_KEY)` guarded as `result?.success === true && result.data === true` (`consent-backfill.ts:124-129`), imported from its new home in `consentInterlock.ts` (62.3 AC1 moves it) — **not** from `src/electron/initialization/**`, which a core-adjacent gate must not import.

- [ ] **Task 2 — Thread the decision through the service** (AC: 2, 3, 6, 14)
  - [ ] 2.1 `AppleContactsSyncService`: delete `new ConsentService(...)` (`:129-136`), make `:49` an `import type`, add the optional 7th constructor parameter, and add the "missing port → `CONSENT_UNAVAILABLE`" rule (AC14).
  - [ ] 2.2 Rename `isPrivacyConsentRevoked()` (`:600-612`) → `checkMacContactsConsent()`, returning `ConsentDecision`; update its doc comment, which currently asserts the old policy at `:604-605`.
  - [ ] 2.3 `syncFromApple` (`:380-385`) and `syncToApple` (`:391-396`): branch on the decision, return `code`. Keep `PRIVACY_CONSENT_REVOKED_ERROR` for `CONSENT_REQUIRED`; add and export a distinct message for `CONSENT_UNAVAILABLE`.
  - [ ] 2.4 `AppleContactsWriteBack`: rename the dep (`:296-302`), update both consumers (`:505-512`, `:661-668`) to branch and set `code`, preserving the `isWriteBackEnabled`-first ordering AC6 row 4 pins.
  - [ ] 2.5 `AppleContactsSyncService.writeBackDeps` (`:566-586`): update the `:578` wiring to the new name.

- [ ] **Task 3 — The engine entrypoint and the epic amendment** (AC: 3, 4, 9, 10)
  - [ ] 3.1 `AppleContactsPlugin.runEngineOnce` (`index.ts:426-439`): branch on the decision, **log** the code at `:435-438`, return `{ success: false }` unchanged. Do not invent a `ServiceResult` here.
  - [ ] 3.2 `index.ts:126-134`: pass `ctx.consentService` into the service constructor beside the existing `setSettingsService(ctx.settingsService)` call.
  - [ ] 3.3 Amend `_bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md` in this PR: (a) the engine entrypoint cannot return `CONSENT_UNAVAILABLE` (AC3); (b) the "three entrypoints" inventory is corrected to the five consultations of Fact 3; (c) Story 62.4's `writeBackEnabled` side-effect AC is vacuous as written and is replaced (AC7).

- [ ] **Task 4 — Tests: invert, then extend** (AC: 1, 4, 5, 8, 11, 13)
  - [ ] 4.1 `tests/unit/plugins/apple-contacts/services/appleConsentGate.test.ts`: invert `:30-35`, `:37-40`, `:53-58` (Fact 4); add both seal branches for every classification; add the routing-by-`vi.mock` assertion (AC1). Keep the "re-reads on every call" case at `:60-73` and extend it to the seal.
  - [ ] 4.2 `tests/unit/plugins/apple-contacts/services/AppleContactsSyncService.consentGate.test.ts`: rewrite the harness at `:89-92` to a key-switching settings fake and inject a `consentService` port instead of relying on the service building its own (the file's header comment at `:5-9` documents that now-removed coupling and must be updated). Invert `:145-146`, `:149-153`, `:207-218`, `:220-231`.
  - [ ] 4.3 Add the seal-flip-between-calls test on **one** instance (AC8) — the case that kills a construction-time seal cache.
  - [ ] 4.4 Add the missing-port tests (AC14): no `consentService` → `CONSENT_UNAVAILABLE`; no `settingsService` → `CONSENT_UNAVAILABLE`. Neither may allow.
  - [ ] 4.5 `tests/unit/plugins/apple-contacts/services/AppleContactsWriteBack.test.ts`: rename the dep in the `makeDeps` factory (`:117`, `:145`, `:176`, `:189`) and convert the boolean cases (`:660-673`, `:680-696`, `:707-708`, `:1247`) to decisions. Add AC6's four rows with per-row `error`/`code` assertions.
  - [ ] 4.6 `tests/unit/plugins/apple-contacts/AppleContactsPlugin.test.ts`: update the injected fake (`:51`, `:559`) and extend `:547-570` with the sealed-and-absent case (AC4) and the tap → runner → gated-engine chain (AC10).

- [ ] **Task 5 — Integration, sweeps, and the harnesses this story breaks** (AC: 6, 7, 9, 14)
  - [ ] 5.1 Extend `tests/integration/plugins/consent-revoke-gate.test.ts` (`node-db`, real SQLite; its Story 62.1 blocks at `:488-620` are the pattern): seal + no `mac_contacts` record → `syncFromApple` refuses with `CONSENT_REQUIRED`; unseal → allows; AC6's four rows end-to-end; AC7's revoke-does-not-touch-`writeBackEnabled` assertion.
  - [ ] 5.2 Widen 62.3's gmail-scoped sweep in `tests/unit/architecture/composition-root-gate.test.ts` to `src/plugins/**` for `new ConsentService(` (AC14). Do not touch `GUARDED_CONSTRUCTORS`.
  - [ ] 5.3 Add the AC7 static sweep over consent-writing modules for `macContacts.writeBackEnabled`.
  - [ ] 5.4 **Repair the four harnesses that call gated methods with no settings port** — they go red under AC14's missing-port rule and under AC4's sealed-absence rule, and none of them wires `setSettingsService` today (verified): `tests/unit/services/integrations/AppleContactsSyncService.import-behaviors.test.ts:294-316`, `tests/integration/apple-contacts-sync-flow.test.ts:79`, `tests/integration/apple-contacts-edge-cases.test.ts:106`, `tests/integration/apple-contacts-writeback-queue.test.ts:140`. A key-switching settings fake plus a granted `mac_contacts` consent (or a deliberately unsealed store) is the smallest repair.
  - [ ] 5.5 `tests/unit/services/integrations/AppleContactsSyncService.import.test.ts` constructs at `:165` and only wires settings from `:926`, while calling `syncFromApple` from `:180` onward — hoist the settings fake into the shared harness.
  - [ ] 5.6 The remaining ~23 construction sites (`autoconnect.test.ts`, `quarantine.test.ts`, `sync-health.test.ts`) never reach a gate — verify they compile unchanged rather than editing them.
  - [ ] 5.7 Run `npm run test:integration` **locally** — `test:ci:unit` excludes `tests/integration/**`.

## Dev Notes

### Existing infrastructure to REUSE (do not reinvent)

| Need | Reuse | Source |
| --- | --- | --- |
| The three-state classification | 62.3's pure interlock over `(record, seal present)` | `src/services/kg/privacy/consentInterlock.ts` (created by 62.3 AC1) |
| The two result codes | `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE` constants | same module (62.3 AC6) — import, never retype |
| Seal key + fail-closed value guard | `CONSENT_BACKFILL_SEAL_KEY`, `isSealed`'s two-part check | `src/electron/initialization/consent-backfill.ts:36`, `:124-129` (key relocated by 62.3 AC1) |
| Injected-`Pick<>` gate shape | the half of `appleConsentGate` that is already right | `src/plugins/apple-contacts/services/appleConsentGate.ts:47-49` |
| Consent read (already discriminating post-62.1) | `ConsentService.getConsent('mac_contacts')` | `src/services/kg/privacy/ConsentService.ts:278-303` |
| Result code channel (no type change) | `ServiceResult.code?: number \| string` | `src/utils/ServiceResultBuilder.ts:5-12` |
| Refusal message for `CONSENT_REQUIRED` | `PRIVACY_CONSENT_REVOKED_ERROR` | `src/plugins/apple-contacts/services/AppleContactsWriteBack.ts:272-273` |
| Host service on `PluginContext` | `consentService`, **non-nullable** | added by 62.3 AC10 in `src/plugins/core/types.ts:237-287`, wired at `src/electron/initialization/integration-services.ts:241-257` |
| Engine-gate test shape | the revoked-consent engine-skip case | `tests/unit/plugins/apple-contacts/AppleContactsPlugin.test.ts:547-570` |
| Real-SQLite consent harness | the Story 62.1 blocks | `tests/integration/plugins/consent-revoke-gate.test.ts:488-620` |

> ⚠️ **Do not verify anything through `getConsentHistory` or `AuditLogService.getAuditLog`.** Both still filter on keys absent from `EntityQueryBuilder.ALLOWED_JSON_PATHS` and return every row (62.3 Fact 6; `ConsentService.ts:338-344`). Assert persisted rows.

### AC14 — rejected alternatives, recorded

1. **Leave `new ConsentService(...)` in place and only widen the sweep.** The sweep would be red on arrival, which is the exact reason 62.3 could not add it globally. Fixing the site is what makes the assertion possible.
2. **Make the constructor parameter required.** Correct in principle, 31 edits across 11 test files in practice — and 23 of those sites never reach a gate. The optional parameter plus a fail-closed rule and a wiring test buys the same guarantee at a tenth of the diff.
3. **Also fix `privacyHandlers.ts:66` and add the global guard.** Out of scope: it is a handler-layer composition question with its own blast radius, and bundling it hides this story's actual change behind an unrelated refactor. Recorded in the PR as the last blocker.

### Architecture decisions and known discrepancies

- **The epic's "three entrypoints" is wrong in both directions** — "import from Apple" is not a separate gate (it funnels through `syncFromApple`), while the engine pass, `syncToApple` and `syncContactToApple` are separate gates the list omits (Fact 3). Corrected in AC9 and amended in the epic (Task 3.3).
- **The epic's `CONSENT_UNAVAILABLE` AC cannot be met at the engine entrypoint** (AC3). Logged, not returned.
- **The epic's `writeBackEnabled` side-effect AC is vacuously true** (AC7). `ConsentService` has no settings port.
- **The design spec's Apple enforcement line is a single box** — *"Apple sync / import / write-back → appleConsentGate → refuse?"* (`:118-120`). It does not distinguish read from write, and the per-direction requirement (FR32/FR33) was added later in the epic's revision. The spec is not wrong so much as pre-dating the requirement; the truth table in AC6 is the authority.
- **The design spec's claim that the two gates "guard genuinely different mechanics … forcing them through a shared abstraction would buy nothing"** (`:66-73`) remains true of the *gates*; only the interlock predicate is shared, which is what FR10 asks for. Do not extract a common gate class.
- **`revokeConsent` still does not take the module mutex** that `grantConsent` does (`ConsentService.ts:218` vs `:133-135`). Pre-existing; not this story's.
- **`macContacts:viewContacts` reads real Contacts with no consent gate** — `macContactHandlers.ts:83-119` calls `bridge.list()` directly via `getMacContactsBridge()` (`AppleContactsSyncService.ts:253-258`). It is fenced behind `process.env.NODE_ENV !== 'development'` (`:92-97`), so it cannot ship enabled. **Recorded, not fixed** — gating it would be correct but is a dev-only path and would grow this story's blast radius; note it in the PR so a reviewer does not find it unremarked.
- **`architecture.md:247` prescribes tsyringe. It is not installed** — construct plainly and inject as arguments (62.1 and 62.3 both hit this).
- **`architecture.md:408-427` describes `errors/ServiceErrorFactory.ts`, which does not exist.** Put `code` on the `ServiceResult` literal.
- **`tests/CLAUDE.md` lists three vitest projects; there are four** (`node`, `node-db`, `node-db-isolated`, `happy-dom` — `vitest.config.ts`). New integration tests land in `node-db`.
- **Watch `check:circular`.** The gate must import the interlock from `src/services/kg/privacy/`, never from `src/electron/initialization/consent-backfill.ts` — the whole reason 62.3 relocates the seal key.

### What this story does NOT do

No renderer code, no i18n, no error surfacing — `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE` are produced and (for the engine) logged, but never presented (62.6). No revocation UI (62.5). No consent dialog (62.2). No change to the Gmail gate, the interlock module itself, or `findConsentEntity` (62.3 owns all three). No gate on `AppleWriteBackTap` (AC10) and no `isWriteBackEnabled` added to `syncToApple` (AC12) or to the engine pass (Open Question 1). No fix for `macContacts:viewContacts`, for `privacyHandlers.ts:66`, for `getConsentHistory`'s fail-open, or for `#788`. No migration — `Consent` is a KG entity with JSON properties, and `macContacts.writeBackEnabled` is an existing `Setting`. **No second `IntegrationType`** — FR32 is deliberate about reusing `writeBackEnabled` as the write-direction consent, and adding a `mac_contacts_write` type would break the IPC enum, the manifest, and 62.2's dialog.

### Testing standards summary

- Main-process unit tests → **`node`** (`tests/unit/**/*.test.ts`); real-SQLite → **`node-db`** (`tests/integration/**`, sequential, one worker).
- Unit tests are native-module-free: `better-sqlite3` and `electron` are mocked **globally** (`tests/setup/vitest.setup.node.ts`) — never `vi.mock('better-sqlite3')` in a unit test.
- **PR CI's `test:ci:unit` excludes `tests/integration/**`** — a green PR does not mean Task 5.1 or 5.4 passed. Run `npm run test:integration` locally.
- Blocking gates: `test:ci:unit`, typecheck, lint `--max-warnings=0`, `check:repo-coverage`, `npm audit`, diff coverage ≥80% on changed `src/**` lines (`scripts/diff-coverage.cjs`).
- **Assert on actual values.** For this story specifically: `success === false` is never a sufficient assertion — it cannot separate `CONSENT_REQUIRED` from `CONSENT_UNAVAILABLE` from `'Write-back is not enabled'`, and AC6 row 4 exists precisely because those collide.

### Project Structure Notes

**CREATE** — none. (`consentInterlock.ts` and its test are 62.3's.)

**UPDATE** — `src/plugins/apple-contacts/services/appleConsentGate.ts`; `src/plugins/apple-contacts/services/AppleContactsSyncService.ts`; `src/plugins/apple-contacts/services/AppleContactsWriteBack.ts`; `src/plugins/apple-contacts/index.ts`; `src/services/kg/privacy/ConsentService.ts` (mutex comment only); `tests/unit/plugins/apple-contacts/services/appleConsentGate.test.ts`; `tests/unit/plugins/apple-contacts/services/AppleContactsSyncService.consentGate.test.ts`; `tests/unit/plugins/apple-contacts/services/AppleContactsWriteBack.test.ts`; `tests/unit/plugins/apple-contacts/AppleContactsPlugin.test.ts`; `tests/unit/architecture/composition-root-gate.test.ts`; `tests/unit/services/integrations/AppleContactsSyncService.import.test.ts`; `tests/unit/services/integrations/AppleContactsSyncService.import-behaviors.test.ts`; `tests/integration/apple-contacts-sync-flow.test.ts`; `tests/integration/apple-contacts-edge-cases.test.ts`; `tests/integration/apple-contacts-writeback-queue.test.ts`; `tests/integration/plugins/consent-revoke-gate.test.ts`; `_bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md`

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md#Story-62.4] — FR7, FR9, FR10, FR11, FR25, FR32, FR33, NFR3 (three of its ten ACs corrected above)
- [Source: docs/superpowers/specs/2026-08-13-consent-on-activation-design.md:195-226] — the seal interlock and why duplicating it per gate is the designed-against failure
- [Source: docs/superpowers/specs/2026-08-13-consent-on-activation-design.md:108-120] — Enforcement; its Apple line does not distinguish read from write (pre-dates FR32)
- [Source: docs/superpowers/specs/2026-08-13-consent-on-activation-design.md:148-155] — the plugin-boundary rule that names `AppleContactsSyncService`'s `new ConsentService(...)` as the anti-pattern AC14 removes
- [Source: _bmad-output/implementation-artifacts/62-3-gmail-data-access-requires-consent.md] — the shared interlock this story consumes; its AC5 pre-announces the Apple inversion, and its Dev Notes defer the Apple routing assertion here
- [Source: _bmad-output/implementation-artifacts/62-1-grandfather-existing-integrations-without-claiming-a-click.md] — the seal `privacy.consentBackfill.v1` and the allowlist fix that made Consent lookups discriminate
- [Source: _bmad-output/project-context.md:59] — ADR-011 as enforced: relative service imports are normal; **constructing** a core service is the smell

## Open Questions for Architect

Placement, naming and code casing are **decided in the AC text** — a dev agent has no architect to ask. Three questions genuinely need a human.

1. **The engine pass uploads to Apple without consulting `writeBackEnabled`, and this story cannot close it without breaking FR33.** `runEngineOnce` (`index.ts:426-480`) gates on consent only, then runs `runAppleSyncOnce`, whose connector exposes `upload` (`sync/AppleSyncConnector.ts:472`) and `deleteRemote` (`:518`). The pass is bidirectional — the plugin's own comment says the gate skips *"both the Apple pull and the connector upload"* (`:430-433`). So under FR32 the engine's upload half authorises writing to the user's real Contacts on read consent alone. **In practice the exposure is narrow**: nothing new reaches `contact_source_records` while the toggle is off, because `AppleWriteBackTap` re-checks `writeBackEnabled` per edit (`AppleWriteBackTap.ts:170`). But records projected *before* the user turned write-back off will still upload on the next pass, and a `prefer_local` conflict policy can push local state remotely independent of the tap. **Adding `isWriteBackEnabled` to `runEngineOnce` is the wrong fix** — the pass is bidirectional, so it would also stop *reads*, violating FR33's "disabling write-back leaves read operations running". The right fix is inside the engine composition, on the upload side only, which is a materially larger change than this story. **Decide before release**: accept the narrow exposure and document it, or fund an upload-side gate as its own story.
2. **Is `macContacts.writeBackEnabled` really "consent per direction", or a feature toggle wearing a consent hat?** FR32 asserts it *"already exists and already means exactly this"*. It is written from the Settings panel toggle (`useAppleSync.ts:517-521`) with no disclosure, no audit entry, and no `Consent` entity — so revoking write-back leaves nothing in the audit log, while revoking read consent does. That asymmetry is invisible today and becomes visible the moment 62.6 surfaces consent state. Either the toggle needs an audit trail, or the epic should stop calling it consent. **This is a product decision, not an engineering one.**
3. **Carried from 62.3 and still open:** should `event_type` and `integration` be allowlisted in `EntityQueryBuilder.ALLOWED_JSON_PATHS`? FR38 promises an inspectable audit log; `getConsentHistory` still returns every `AuditLog` row and relabels it. Out of scope here, still true, and it is the reason this story may not verify anything through the audit surfaces.

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List

## Change Log

- 2026-08-18 — Story 62.4 created on `docs/story-62-4` (baseline `736886da`). 14 ACs / 5 tasks / 25 subtasks. Eight preparation findings verified against code, **five contradicting the epic or the design spec**: (1) the epic's "three entrypoints" inventory is wrong in both directions — "import from Apple" funnels through `syncFromApple` and is not a separate gate, while `syncToApple`, `syncContactToApple` and the engine pass are separate gates it omits (five consultations total); (2) `runEngineOnce` returns `{ success: boolean }`, not a `ServiceResult`, so the epic's `CONSENT_UNAVAILABLE` AC is **unsatisfiable at the engine entrypoint** — the code is logged, not returned; (3) the epic's "granting consent must not modify `writeBackEnabled`" AC is **vacuous** — `ConsentService`'s constructor holds no settings port, so no consent write can reach that key; replaced with a static sweep plus a revoke-side behavioural assertion; (4) `syncToApple` is gated on consent but not on `writeBackEnabled` and reads as an FR32 violation, but `importSync.syncToApple` performs **no Apple write** at all — recorded and filed rather than "fixed"; (5) the design spec's Apple enforcement line pre-dates FR32 and does not distinguish read from write. Also determined: the fail-open **doc comment** at `appleConsentGate.ts:22-31` must be rewritten alongside the code or the next reader reverts it; the signature must become `evaluateMacContactsConsent → ConsentDecision` and the **rename is mandatory** because `'allow'` is truthy and every existing call site refuses on truthy, with `vi.fn()`-typed mocks hiding the inversion from TypeScript; **seven** passing assertions across two unit files invert (62.3 announced two); the existing harness's settings fake returns `true` for every key, collapsing "sealed" and "write-back enabled" into one variable; and `AppleWriteBackTap` correctly stays ungated because it writes only to `contact_source_records` and reaches Apple solely through the gated engine run. AC14 **fixes** the ADR-011 `new ConsentService(` at `AppleContactsSyncService.ts:133` (the site CLAUDE.md and the design spec both name as the real smell) and widens 62.3's gmail-scoped sweep to `src/plugins/**` — but a **global** `GUARDED_CONSTRUCTORS` entry remains impossible: `privacyHandlers.ts:66` sits in `src/electron/handlers/`, which `ALLOWED_CONSTRUCTION_PATHS` does not permit. Three Open Questions raised, one new and material: the engine pass uploads to Apple on read consent alone, and the obvious fix would break FR33.
