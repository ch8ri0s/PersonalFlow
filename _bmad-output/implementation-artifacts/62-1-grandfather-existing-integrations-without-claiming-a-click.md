---
baseline_commit: 6e39395bf22b9669d6203540aec2ef6762e61238
---

# Story 62.1: Grandfather existing integrations without claiming a click

Status: review

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a PersonalFLOW user who already connected Gmail or Mac Contacts,
I want my existing setup recorded as consented without the app pretending I clicked Allow,
so that the audit log tells the truth about how my consent was obtained.

**Epic context:** First story of Epic 62. It is the **safety prerequisite for the whole epic** — Stories 62.3/62.4 make the consent gates strict, and strictness is conditional on the seal this story writes. Ship the gates without this and every already-connected user is refused; ship a broken backfill and the interlock disables enforcement forever with no signal.

**Audience:** Backend / Electron main process only. No renderer, no UI, no i18n. (See AC10 for the one place this boundary was previously ambiguous — it is now resolved in favour of logging only.)

### ⚠️ Read this before writing any code

This story writes `Consent` entities on the user's behalf. Three verified facts make that dangerous in ways the epic did not anticipate. **All three must be handled in this story.**

**Fact 1 — `Consent` is two stores wearing one entity type.** `ConsentService` keys on `integration_type` (`gmail`, `mac_contacts`, …). Five other production paths key on **`consent_type`**: `gmailOAuthEntities.ts:59` (`gmail_integration`), `extensionCaptureConsent.ts:136` (`linkedin_extension_capture`), `dmaConsent.ts:91` (`linkedin_dma`), `LinkedInService.ts:438` (`linkedin_integration`), `OpikService.ts:172` (`opik_observability`). Different property key, same `type: 'Consent'`.

**Fact 2 — none of the discriminating keys are queryable.** `integration_type`, `consent_type`, `granted` and `user_id` are all absent from `ALLOWED_JSON_PATHS` (`src/services/kg/query/EntityQueryBuilder.ts:30-62`). The filter loop at `:200-206` drops unknown keys with only a `logger.warn`, and the builder's own comment names the hazard: _"A dropped filter widens the result set — callers relying on it would silently match wrong rows."_ So every Consent lookup in the codebase reads across **all** Consent rows of **all** purposes, ordered `created_at DESC`.

**Fact 3 — this makes the LinkedIn capture gate fail open, and minting any Consent row triggers it.** `getExtensionCaptureConsent` (`extensionCaptureConsent.ts:82-90`) filters on `consent_type` + `granted`, gets everything, takes the newest, and returns **hardcoded `granted: true`** (`:110`). `enforceCaptureConsent` is the sole authorisation for the extension's local HTTP routes (`GET /lookup`, `POST /contact`, `POST /contacts/batch`, `PUT /contact/:id`). **A naive implementation of this story would open remote-write capture to users who never granted it.** Same mechanism affects `getDmaConsent` and `OpikService.hasExistingConsent`; `ConsentService.hasConsent('gmail')` today returns `true` for a user whose only Consent row is a telemetry opt-in.

**Therefore AC1 is not an optional cleanup — it is the precondition that makes the rest of this story safe.**

## Acceptance Criteria

1. **AC1 — Make Consent lookups actually discriminate (precondition for FR15, FR30, FR31).** Add `'integration_type'`, `'consent_type'` and `'granted'` to `ALLOWED_JSON_PATHS`. Before adding each key, **enumerate every `queryEntities` call site that passes it** — adding a key _narrows_ previously-widened queries, which is a behaviour change, not a no-op. Two consequences must be verified, not assumed:
   - `getExtensionCaptureConsent` returns `null` when the only Consent row is a grandfathered `mac_contacts` record. **Test this explicitly** — it is the regression this story would otherwise cause.
   - `ConsentService.findConsentEntity('gmail')` returns the Gmail record when a `mac_contacts` record is newer.

   Note this **closes an existing fail-open** in the LinkedIn capture gate. Say so in the PR description; it is a security-relevant behaviour change that reviewers must see.

2. **AC2 — `grantConsent` records provenance (FR18).** `grantConsent(integrationType, scopes?, source = 'user_granted')` persists `source` on the Consent entity in both the create and update branches, and on the returned `IntegrationConsent`.

3. **AC3 — `grantConsent` refuses to downgrade provenance (FR17, FR28, NFR2).** A call with `source: 'grandfathered'` against an existing record **leaves that record untouched and reports success without writing**. Only `user_granted` may overwrite. Without this, the update branch — which unconditionally sets `granted: true, granted_at: now` — would restamp a genuine user grant as grandfathered. This is what makes AC8 achievable rather than aspirational.

4. **AC4 — The audit action union widens honestly (FR19).** From `'grant' | 'revoke'` to include `'grandfather'` and `'decline'`, via a **single exported type** replacing the three inline unions in `ConsentService` (`ConsentAuditEntry.action`, `getConsentHistory`'s local, `createAuditEntry`'s param).

5. **AC5 — Gmail is grandfathered when connected (FR13, FR17).** Integration entity with `provider:'gmail', status:'connected'` and no `gmail` Consent → create one, `granted: true`, `source: 'grandfathered'`.
   **Accepted limitation:** that flag can be stale — `GmailService.isConnected` follows it with a keychain check precisely because it outlives the credentials. A stale-flag user gets consent for a non-working integration. Harmless (consent alone grants no access) and recorded in Epic 62's risks. **Do not** add a keychain probe.

6. **AC6 — Mac Contacts is grandfathered on either signal (FR14, FR17).** `macContacts.lastImportAt` present **or** `macContacts.writeBackEnabled` true, and no `mac_contacts` Consent → create one. Mac Contacts has no Integration entity; connectedness is settings plus OS permission.

7. **AC7 — An unconnected user is grandfathered into nothing (FR13, FR14).** Neither signal → no Consent entity for either, **and the seal is still set**. This is NFR-S10 "silent until activated": a fresh install must not acquire records it never earned. Given Fact 3, it is also what stops a fresh install from opening the capture gate.

8. **AC8 — The seal short-circuits (FR12).** When `privacy.consentBackfill.v1` is `true`, the backfill performs **no work beyond the single seal read** — no entity queries, no writes.

9. **AC9 — Idempotency (FR15).** Given a Consent entity exists for an integration **and the seal is unset** (so a retry is reachable), a second run leaves exactly one record and writes nothing. The pre-existing record is **skipped, not rewritten** — guaranteed by AC3, not merely by the caller's pre-check.

10. **AC10 — Partial failure leaves the seal unset (FR16).** `gmail` write succeeds, `mac_contacts` write throws → seal remains unset, next startup retries.

11. **AC11 — Repeated failure is surfaced (FR29).** A persisted consecutive-failure count increments per failed run, resets to zero on success, and survives restarts. On the **third** consecutive failure the condition is logged at error with a distinct, greppable marker. Below three it retries quietly.
    **Scope resolution:** surfacing is **log-only in this story**. The epic's "exposed in diagnostics" implies a renderer panel, which contradicts this story's backend-only audience and has no main-process channel today. Renderer surfacing is deferred to Story 62.6, which owns consent-state presentation.
    **Edge case:** if the _settings write_ is what failed, the counter cannot increment. Write the counter best-effort in its own try/catch and treat a settings-write failure as out of scope for the threshold.

12. **AC12 — Concurrent writes cannot both pass the guard (FR28).** Two concurrent consent writes for one `integration_type` produce exactly one record.
    **The critical section must span guard _and_ write.** A mutex inside `grantConsent` alone does not satisfy this, because the backfill's "already exists?" check happens in the backfill module — outside it. Either the backfill acquires the lock around its own check-then-write, or `grantConsent` gains a skip-if-exists mode so the whole sequence lives in one critical section. AC3 is the second line of defence.
    **Constraint:** `IDatabaseAccess.withTransaction` takes a **synchronous** callback and `grantConsent` is async, so a transaction cannot serialise this. Use `AsyncMutex` (`src/utils/AsyncMutex.ts` — written, unit-tested, no production importer) keyed on `integration_type`, at **module level**: `ConsentService` is constructed in three independent places, so an instance field would serialise only the IPC path.

13. **AC13 — The backfill can never abort startup.** A throw inside `initializeIntegrationServices` propagates to `main/index.ts:303-308`, aborting the whole service bootstrap and leaving **every IPC handler unregistered**. Isolate internally.

14. **AC14 — Grandfathered grants are audited (FR19, NFR2).** Each grandfathered grant writes a `consent_change` entry with action `grandfather`, distinguishable from a user grant.
    **Placement decision (resolves the epic's FR12):** the backfill runs **after** `registerHandlersWithFactory` (`main/index.ts:324`), not inside `initializeIntegrationServices`. Verified: `getSharedAuditLogService()` throws pre-registration, `integration-services.ts:135-142` catches it and yields `null`, and `createAuditEntry` early-returns without it — so the epic's stated hook point cannot audit at all. FR12's constraint was "not from `ConsentService.initializeService()`" (which would run it three times); running later still honours that, and the seal only needs to exist before the gates read it, two stories away. **Epic FR12 is amended accordingly — update the epic in the same PR.**
    **Verification trap:** asserting this through `getConsentHistory` will not work — it filters on `event_type` and `integration`, neither of which is allowlisted and neither of which AC1 adds. Assert against the audit entity write directly, or allowlist those keys too and say so.

## Tasks / Subtasks

- [x] **Task 1 — Make Consent lookups discriminate** (AC: 1) — _do this first; everything else is unsafe without it_
  - [x] 1.1 Enumerate every `queryEntities` call passing `integration_type`, `consent_type`, `granted`. Record the list in the PR description.
  - [x] 1.2 Add the three keys to `ALLOWED_JSON_PATHS` (`src/services/kg/query/EntityQueryBuilder.ts:30-62`).
  - [x] 1.3 Test: `getExtensionCaptureConsent` returns `null` when the only Consent row is a grandfathered `mac_contacts` record.
  - [x] 1.4 Test: `findConsentEntity('gmail')` returns the Gmail record when a `mac_contacts` record is newer.
  - [x] 1.5 Check `getDmaConsent` and `OpikService.hasExistingConsent` for the same fail-open; fix or ticket.

- [x] **Task 2 — Provenance and the audit union** (AC: 2, 3, 4)
  - [x] 2.1 Add the `source` param; persist in both branches; add to `IntegrationConsent` and the returned literal.
  - [x] 2.2 Implement the downgrade refusal (AC3).
  - [x] 2.3 Export one `ConsentAuditAction` type; replace all three inline unions.
  - [x] 2.4 Replace the description template — it is `` `Consent ${action}ed for …` ``, which yields "grandfathereded" and "declineed". Use a lookup map.
  - [x] 2.5 Thread `source` through IPC: Zod schema (`featureSchemas.ts:84-87`) gains `source: z.enum([...]).optional().default('user_granted')`; handler passes it; renderer op type and `useConsent` gain the field. **No preload change** — `privacyClient` is a generic proxy and there is no `src/main/preload/privacy.ts`.

- [x] **Task 3 — Serialise check-then-write** (AC: 12)
  - [x] 3.1 Module-level `AsyncMutex` keyed on `integration_type`, wrapping guard **and** write (see AC12).
  - [x] 3.2 Test two concurrent grants for one integration produce one record; and that a `grandfathered` write loses to an existing `user_granted` record.

- [x] **Task 4 — The sealed backfill module** (AC: 5, 6, 7, 8, 9, 10, 13)
  - [x] 4.1 Create `src/electron/initialization/consent-backfill.ts` exporting one async function taking `{ entityService, settingsService, consentService, auditLogService }`. **Its own module, not inlined** — the decisive reason is diff coverage: `ElectronAdapter.test.ts:79-85` mocks `initializeIntegrationServices` wholesale, so an inline block gets no test and cannot clear the ≥80% gate. (`max-lines-per-function` is 150 at `eslint.config.js:130-133` and the function is ~98 lines, so size is _not_ the constraint.)
  - [x] 4.2 Seal via `settingsService.getSetting('privacy.consentBackfill.v1')` / `setSetting({key, value, category:'privacy'})`. `getSetting` returns `ServiceResult` whose `data` is `null` when absent and is **not** discriminated — guard `result.success === true && result.data === true`. Facade path: `src/services/kg/settings/SettingsServiceFacade.ts` (note the decoy shim at `src/services/kg/SettingsService.ts`).
  - [x] 4.3 Gmail signal: `queryEntities({type:'Integration', properties:{provider:'gmail', status:'connected'}})`. `provider` and `status` are **already** allowlisted, so this works unchanged.
  - [x] 4.4 Mac Contacts signals: `getSetting('macContacts.lastImportAt')` (validate `typeof === 'string'`; no main-process read exists today) and `getSetting('macContacts.writeBackEnabled')` (`=== true`).
  - [x] 4.5 Per-integration guard inside the mutex (AC12).
  - [x] 4.6 Seal written only after all writes succeed.
  - [x] 4.7 Call it **after** `registerHandlersWithFactory` (`main/index.ts:324`) per AC14, isolated with `void … .catch(…)` following `intelligence-services.ts:215-232`. Amend Epic 62 FR12 in the same PR.

- [x] **Task 5 — Failure surfacing** (AC: 11)
  - [x] 5.1 Persist `privacy.consentBackfill.failureCount`; read with `typeof data === 'number' ? data : 0`; best-effort write in its own try/catch.
  - [x] 5.2 Increment on failure, reset on success, log at error with a distinct marker on the third.

- [x] **Task 6 — Tests** (AC: 1-14)
  - [x] 6.1 **Test doubles must be able to fail.** The existing `ConsentService` tests stub `queryEntities` as a `vi.fn()` returning a fixed array — which is exactly why the `ALLOWED_JSON_PATHS` defect survived. Any test asserting per-integration or per-consent_type lookup must use a store that genuinely filters. Reuse `createFakeEntityStore` from `tests/unit/plugins/linkedin/extensionCaptureConsent.test.ts`.
  - [x] 6.2 Unit: `tests/unit/electron/initialization/consent-backfill.test.ts` — seal skip, both signals, neither signal, idempotency, partial failure, counter, isolation.
  - [x] 6.3 Unit: extend `tests/unit/services/kg/ConsentService.test.ts` for `source`, downgrade refusal, widened union, description map, mutex.
  - [x] 6.4 Integration (`node-db`, real SQLite): extend `tests/integration/plugins/consent-revoke-gate.test.ts` for per-integration lookup and end-to-end grandfathering.
  - [x] 6.5 Run `npm run test:integration` **locally** — the PR gate `test:ci:unit` excludes `tests/integration/**`, so a green PR does not mean these passed.

## Dev Notes

### Existing infrastructure to REUSE (do not reinvent)

| Need                                          | Reuse                                                                      | Source                                                              |
| --------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Per-key async locking                         | `AsyncMutex.acquire(key)` — written, unit-tested, no production importer   | `src/utils/AsyncMutex.ts:21`                                        |
| Fire-and-forget startup work                  | `void x().catch(err => logger.warn(...))` + a "scheduled" info log         | `src/electron/initialization/intelligence-services.ts:215-232`      |
| Per-subsystem error isolation                 | `try { … } catch { logger.warn(…); x = null }`                             | `src/electron/initialization/intelligence-services.ts:94-115`       |
| Settings read, fail-closed                    | `result.success === true && result.data === true`                          | `src/plugins/apple-contacts/sync/AppleWriteBackTap.ts:253-262`      |
| Settings write                                | `setSetting({ key, value, category })`                                     | `src/plugins/apple-contacts/handlers/macContactHandlers.ts:268-272` |
| Gmail connected query                         | `queryEntities({type:'Integration', properties:{provider, status}})`       | `GmailService.isConnected`                                          |
| Entity-store double that genuinely filters    | `createFakeEntityStore(seed)`                                              | `tests/unit/plugins/linkedin/extensionCaptureConsent.test.ts`       |
| Backfill test with real idempotency semantics | fake repo whose status flip removes rows, so the loop terminates naturally | `tests/unit/services/kg/embedding/EmbeddingBackfillService.test.ts` |
| Real-SQLite harness                           | `createTestDatabase({mode:'memory'})`; `db.instance` = raw handle          | `tests/helpers/test-database.ts`                                    |

> ⚠️ **`consent_type` call sites are a different schema, not reuse candidates.** `extensionCaptureConsent.ts`, `dmaConsent.ts`, `LinkedInService.ts`, `gmailOAuthEntities.ts` and `OpikService.ts` all write `type:'Consent'` keyed on **`consent_type`**, not `integration_type`. Read them to understand Fact 3; do **not** copy their property shape for `ConsentService` work.

### The precedent that already encodes this story's central risk

`tests/unit/plugins/linkedin/extensionCaptureConsent.test.ts` asserts that nothing may ever write `granted: true` except an explicit `grant()`, reasoning that _"a helper that lazily initializes consent on first use … is exactly the fabricated audit trail this feature exists to prevent."_ This story writes `granted: true` on the user's behalf by design — legitimate **only** because `source: 'grandfathered'` makes it honest and AC3 stops it overwriting real grants. Read that test first.

### Architecture decisions and known discrepancies

- **`architecture.md:247` prescribes tsyringe. Do not use it.** Not in `package.json`, zero imports in `src`. Construct plainly, pass dependencies as arguments.
- **`architecture.md:408-427` describes `errors/ServiceErrorFactory.ts`. That file does not exist.** Informational here (this story adds no error codes) but relevant to 62.3/62.4.
- **`ConsentService` is not a singleton** — `privacyHandlers.ts:66`, `ElectronAdapter.ts:71`, `AppleContactsSyncService.ts:133`. Hence AC12's module-level mutex.
- **`ElectronAdapter.ts:71-75` already builds a `ConsentService`** and passes it only to intelligence services (`:87`). Reusing it avoids a fourth construction — but it has **no** `auditLogService`, which is part of why AC14 moves the call site.
- **The audit action lives only inside `metadata_json`.** No queryable column; history filtering parses JSON client-side.
- **`appleConsentGate` semantics are unaffected** — its rule is that an _absent_ Consent entity is not a revocation. The backfill only ever grants, never revokes.
- **`Consent` has no `extractEntityName` case**, so backfilled entities get `name: 'Unknown Entity'`. Harmless; noted so it is not reported as a bug.
- **The Zod integration enum is narrower than the type** — `gmail | mac_contacts | linkedin` vs six `IntegrationType` members including three `ai_cloud_*`. Not needed here; do not assume it is complete.

### Adjacent defects found during story preparation (NOT this story's scope)

Both verified, both pre-existing, both worth tickets:

- **~~`revokeExtensionCaptureConsent` and `gmailOAuthEntities.revokeConsent` are silent no-ops.~~ CORRECTED 2026-08-17 — this claim was false.** The original reasoning checked `EntityUpdateService.mergeProperties` (which does read only `updates.properties`) but not the layer above it: `EntityServiceFacade.updateEntity` auto-wraps top-level fields — `updateData = updates!.properties ? updates! : { properties: updates as any }` (`EntityServiceFacade.ts:241-243`) — and the facade is what these call sites receive at runtime. The write always landed.
  **The real defect is the inverse and worse:** because `consent_type` and `granted` were dropped from the allowlist, those revoke loops iterated **every `Consent` row in the database** and stamped `granted: false, revoked_at` onto all of them — so disconnecting Gmail revoked LinkedIn capture consent _and_ every `ConsentService` record, which then made `appleConsentGate.isPrivacyConsentRevoked` return `true` and refuse Apple Contacts sync. **AC1 fixes this**, which makes it a larger win than this story originally claimed. Issue #787 has been retitled and corrected.
- **`SettingsServiceFacade.deleteUserData` queries Consent by `user_id`**, which is dropped — so the GDPR delete path currently matches **every** Consent entity in the database. AC1 adding `granted` does not fix this; `user_id` would need allowlisting too.

### What this story does NOT do

No UI, renderer code, or i18n. No gate becomes strict (62.3/62.4). No `CONSENT_REQUIRED`/`CONSENT_UNAVAILABLE` codes. No revocation UI, no per-direction Mac Contacts split (62.4), no error surfacing (62.6). No keychain verification of Gmail's flag. No database migration — `Consent` is a KG entity with JSON properties and settings are `Setting` entities.

### Testing standards summary

- `better-sqlite3` and `electron` are mocked **globally** (`tests/setup/vitest.setup.node.ts:144-145`, `vitest.setup.base.ts:45-119`). No unit test writes `vi.mock('better-sqlite3')` itself. Integration tests opt out with `vi.unmock(...)` before importing `Database`.
- Routing: main-process unit → `node` (`tests/unit/**/*.test.ts`); real-SQLite → `node-db` (`tests/integration/**/*.ts`, sequential).
- Gates: diff coverage ≥80% (ADR-014, enforcing), `check:repo-coverage`, `check:components`, `check:circular`, typecheck, lint `--max-warnings=0`. Stryker `mutation:diff` observe-only.
- There is **no existing test** for any `src/electron/initialization/*` module.

### Project Structure Notes

**CREATE** — `src/electron/initialization/consent-backfill.ts`; `tests/unit/electron/initialization/consent-backfill.test.ts`

**UPDATE** — `src/services/kg/query/EntityQueryBuilder.ts` (allowlist); `src/services/kg/privacy/ConsentService.ts`; `src/main/index.ts` (call site, per AC14); `src/electron/validation/featureSchemas.ts`; `src/electron/handlers/migrated/privacyHandlers.ts`; `src/renderer/src/ipc/operations/miscOperations.ts` + `src/renderer/src/hooks/useConsent.ts` (types only); `tests/unit/services/kg/ConsentService.test.ts`; `tests/integration/plugins/consent-revoke-gate.test.ts`; `_bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md` (FR12 amendment)

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md#Story-62.1] — FR12–FR19, FR28–FR29
- [Source: docs/superpowers/specs/2026-08-13-consent-on-activation-design.md#Backfill] — seal rationale
- [Source: _bmad-output/planning-artifacts/reviews/implementation-readiness-report-2026-08-14.md#Addendum-1] — F9 threshold
- [Source: _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md#Privacy-Security-Consent] — FR37, FR38; NFR-S9, NFR-S10
- [Source: tests/CLAUDE.md] — vitest projects, CI split, gates

## Open Questions for Architect

1. **Should `user_id` also be allowlisted?** `SettingsServiceFacade.deleteUserData` filters Consent by `user_id` and currently matches everything — the GDPR delete path is over-broad. Out of scope here, but AC1 is the natural moment to fix it if you want it fixed.
2. **Should `'CONSENT_REQUIRED'` match the existing lowercase convention?** `captureConsentGate.ts:22` already defines `CAPTURE_CONSENT_REQUIRED_CODE = 'consent_required'`. Epic 62 specifies uppercase. Decide before 62.3.

## Dev Agent Record

### Agent Model Used

claude-opus-5[1m] (Claude Code, bmad-dev-story workflow)

### Debug Log References

**AC1 red-then-green (the security gate).** New test
`tests/unit/services/kg/EntityQueryBuilder.consentFilter.test.ts` runs the REAL
`EntityQueryBuilder` against real in-memory SQLite — a hand-rolled entity double
cannot reproduce the defect, because the defect lives in the allowlist, not in
the callers.

Before the allowlist change (3 failed / 1 passed):

```
 × getExtensionCaptureConsent returns null when the only Consent row is a grandfathered mac_contacts record
 ✓ getExtensionCaptureConsent still finds a genuine linkedin_extension_capture grant
 × getExtensionCaptureConsent ignores a revoked capture consent (granted: false)
 × ConsentService.getConsent('gmail') returns the Gmail record when a mac_contacts record is newer
 Tests  3 failed | 1 passed (4)
```

The `getConsent('gmail')` failure printed the defect verbatim — the query
returned the newest Consent row of ANY purpose:

```
-   "integration_type": "gmail",   "granted": true,  "scopes": ["read_emails"]
+   "integration_type": "mac_contacts", "granted": false, "scopes": []
```

After adding the three keys (+ the boolean bind fix): `Tests 5 passed (5)`.

**Task 1.1 — every `queryEntities` call site passing the three keys** (record in
the PR description):

| Key                          | Call site                                                                                                            | Effect of allowlisting                                                                                |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `integration_type`           | `ConsentService.findConsentEntity` (`ConsentService.ts:342`) — reached by grant/revoke/get/hasConsent/getAllConsents | Now returns the record for the requested integration instead of the newest Consent row of any purpose |
| `consent_type` + `granted`   | `getExtensionCaptureConsent`, `revokeExtensionCaptureConsent` (`extensionCaptureConsent.ts`)                         | Capture gate no longer opens on an unrelated Consent row — **the fail-open this story closes**        |
| `consent_type` + `granted`   | `getDmaConsent`, `revokeDmaConsent` (`dmaConsent.ts`)                                                                | Same fail-open closed (Task 1.5 — fixed, not ticketed; regression-tested)                             |
| `consent_type` + `granted`   | `LinkedInService.ts:449` (`linkedin_integration`)                                                                    | Now discriminates                                                                                     |
| `consent_type` + `granted`   | `gmailOAuthEntities.ts:72` (`gmail_integration`)                                                                     | Now discriminates                                                                                     |
| `consent_type` (+ `granted`) | `OpikService.hasExistingConsent` / `revokeConsent` (`OpikService.ts:157,202,412`)                                    | Same fail-open closed (Task 1.5)                                                                      |
| `consent_type`               | `GdprConsentService` (`:60,125,167,196`)                                                                             | Narrows correctly; its `user_id` filter is STILL dropped (out of scope, see below)                    |
| `granted`                    | (none besides the above)                                                                                             | —                                                                                                     |

**Undocumented trap found while implementing AC1.** Adding `granted` alone would
have made every `granted: true` query THROW: `buildWhereClause` binds the filter
value directly and better-sqlite3 cannot bind a JS boolean. `json_extract`
surfaces JSON `true`/`false` as integer 1/0, so booleans are now bound as 1/0.
Without this the story's own regression test would have passed for the wrong
reason (query throws → `getExtensionCaptureConsent` fails closed → `null`), which
is why the suite also pins the positive case ("still finds a genuine
linkedin_extension_capture grant").

**Deviation from Task 4.7 / AC14 (mechanical, not semantic).**
`buildConsentBackfillDeps` had to move to its own module
`consent-backfill-wiring.ts`. It imports `getSharedAuditLogService` from
`privacyHandlers`, which transitively constructs `KeychainService` at module load
(`PlatformSecureStorage` → `keychain.ts:57` → `app.getPath`); under the `node-db`
project that aborted collection of `consent-revoke-gate.test.ts` with
`TypeError: Cannot read properties of undefined (reading 'getPath')`. The backfill
logic module is now import-light and the call site/order is unchanged.

**Verification trap confirmed (AC14).** Asserting the grandfather audit entry
through `getConsentHistory` fails: it filters on `event_type` + `integration`,
neither allowlisted, so it returned BOTH integrations' entries
(`expected ['grandfather','grandfather'] to equal ['grandfather']`). The
integration test now asserts against the persisted `AuditLog` rows directly. Those
two keys were deliberately NOT allowlisted — AC1 scopes the change to three keys
and each addition is a behaviour change requiring its own call-site enumeration.

### Completion Notes List

- **All 14 ACs satisfied.** AC1 is the precondition and was implemented first,
  with captured red output (above) before the allowlist change.
- `grantConsent` gained a third parameter `source` (default `user_granted`) and a
  `writeGrant` body that runs the guard AND the write inside a module-level
  `AsyncMutex` keyed on `consent:<integration_type>` (AC12). A `grandfathered`
  write against an existing record returns that record untouched (AC3) — which is
  also where idempotency comes from (AC9), so the backfill deliberately has NO
  "does it exist?" pre-check that would sit outside the lock.
- `ConsentAuditAction` replaces the three inline unions and widens to
  `grandfather` / `decline`; `` `Consent ${action}ed` `` became a past-participle
  map, so the pre-existing "Consent revokeed for gmail" string changed (one
  existing assertion updated).
- The backfill never rejects (AC13), seals last (AC10), and persists a
  consecutive-failure count best-effort, logging
  `CONSENT_BACKFILL_REPEATED_FAILURE` at error on the third failure (AC11,
  log-only per the story's scope resolution).
- Epic 62 FR12 amended in three places (statement, traceability line, and the
  seal acceptance scenario, which said "no reads or writes" where AC8 says "no
  work beyond the single seal read").
- **Out of scope, still true:** `SettingsServiceFacade.deleteUserData` filters
  Consent by `user_id`, which is still dropped, so the GDPR delete path still
  matches every Consent entity (#788).
- **Out of scope, FIXED by this branch (larger than originally claimed):** the
  revoke paths were never silent no-ops — `EntityServiceFacade.updateEntity`
  auto-wraps top-level fields (`:241-243`), so the write always landed. What was
  actually broken is that the dropped `consent_type`/`granted` filters made those
  loops stamp `granted: false, revoked_at` onto **every** `Consent` row, so
  disconnecting Gmail revoked LinkedIn capture consent and every `ConsentService`
  record — which then made `appleConsentGate` refuse Apple Contacts sync. AC1
  closes it. Say so in the PR description; #787 has been corrected and should be
  closed by this PR rather than worked separately.
- **Pre-existing failures, verified by stashing:** `check:components` (two
  renderer settings functions over the size cap) and 38 unit + 14 integration
  tests that fail with `Could not locate the bindings file`
  (`better-sqlite3-multiple-ciphers` not built for this node ABI). Identical on a
  clean `origin/dev` tree.

### Test Results

| Suite               | Command                                                                                     | Result                                                    |
| ------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| AC1 regression      | `vitest run --project node tests/unit/services/kg/EntityQueryBuilder.consentFilter.test.ts` | 5 passed                                                  |
| ConsentService      | `vitest run --project node tests/unit/services/kg/ConsentService.test.ts`                   | 31 passed                                                 |
| Backfill            | `vitest run --project node tests/unit/electron/initialization/consent-backfill.test.ts`     | 23 passed                                                 |
| Consent integration | `vitest run --project node-db tests/integration/plugins/consent-revoke-gate.test.ts`        | 10 passed                                                 |
| Full unit (`node`)  | `vitest run --project node`                                                                 | 11070 passed, 38 failed (all pre-existing native-binding) |
| Full integration    | `npm run test:integration`                                                                  | 1944 passed, 14 failed (all pre-existing native-binding)  |
| Typecheck           | `npm run typecheck:main` / `:renderer`                                                      | clean                                                     |
| Lint                | `npx eslint <changed src files> --max-warnings=0`                                           | clean                                                     |
| Cycles              | `npm run check:circular`                                                                    | 3 cycles, identical to baseline                           |

### File List

**Created**

- `src/electron/initialization/consent-backfill.ts`
- `src/electron/initialization/consent-backfill-wiring.ts`
- `tests/unit/electron/initialization/consent-backfill.test.ts`
- `tests/unit/services/kg/EntityQueryBuilder.consentFilter.test.ts`
- `tests/helpers/fakeEntityStore.ts`

**Modified**

- `src/services/kg/query/EntityQueryBuilder.ts`
- `src/services/kg/privacy/ConsentService.ts`
- `src/electron/validation/featureSchemas.ts`
- `src/electron/handlers/migrated/privacyHandlers.ts`
- `src/main/index.ts`
- `src/renderer/src/hooks/useConsent.ts`
- `src/renderer/src/ipc/operations/miscOperations.ts`
- `tests/unit/services/kg/ConsentService.test.ts`
- `tests/unit/plugins/linkedin/extensionCaptureConsent.test.ts`
- `tests/integration/plugins/consent-revoke-gate.test.ts`
- `_bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md`
- `_bmad-output/implementation-artifacts/sprint-status.yaml`

## Change Log

- 2026-08-17 — Story 62.1 implemented on `feat/story-62-1-consent-backfill`
  (baseline `6e39395`). Consent lookups now discriminate (closing a fail-open in
  the LinkedIn extension capture gate), `grantConsent` records and protects
  provenance, and a sealed startup backfill grandfathers already-connected
  integrations. Epic 62 FR12 amended.
