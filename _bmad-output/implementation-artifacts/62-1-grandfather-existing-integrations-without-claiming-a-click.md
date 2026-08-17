---
baseline_commit: 6e39395bf22b9669d6203540aec2ef6762e61238
---

# Story 62.1: Grandfather existing integrations without claiming a click

Status: in-progress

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

- [ ] **Task 1 — Make Consent lookups discriminate** (AC: 1) — _do this first; everything else is unsafe without it_
  - [ ] 1.1 Enumerate every `queryEntities` call passing `integration_type`, `consent_type`, `granted`. Record the list in the PR description.
  - [ ] 1.2 Add the three keys to `ALLOWED_JSON_PATHS` (`src/services/kg/query/EntityQueryBuilder.ts:30-62`).
  - [ ] 1.3 Test: `getExtensionCaptureConsent` returns `null` when the only Consent row is a grandfathered `mac_contacts` record.
  - [ ] 1.4 Test: `findConsentEntity('gmail')` returns the Gmail record when a `mac_contacts` record is newer.
  - [ ] 1.5 Check `getDmaConsent` and `OpikService.hasExistingConsent` for the same fail-open; fix or ticket.

- [ ] **Task 2 — Provenance and the audit union** (AC: 2, 3, 4)
  - [ ] 2.1 Add the `source` param; persist in both branches; add to `IntegrationConsent` and the returned literal.
  - [ ] 2.2 Implement the downgrade refusal (AC3).
  - [ ] 2.3 Export one `ConsentAuditAction` type; replace all three inline unions.
  - [ ] 2.4 Replace the description template — it is `` `Consent ${action}ed for …` ``, which yields "grandfathereded" and "declineed". Use a lookup map.
  - [ ] 2.5 Thread `source` through IPC: Zod schema (`featureSchemas.ts:84-87`) gains `source: z.enum([...]).optional().default('user_granted')`; handler passes it; renderer op type and `useConsent` gain the field. **No preload change** — `privacyClient` is a generic proxy and there is no `src/main/preload/privacy.ts`.

- [ ] **Task 3 — Serialise check-then-write** (AC: 12)
  - [ ] 3.1 Module-level `AsyncMutex` keyed on `integration_type`, wrapping guard **and** write (see AC12).
  - [ ] 3.2 Test two concurrent grants for one integration produce one record; and that a `grandfathered` write loses to an existing `user_granted` record.

- [ ] **Task 4 — The sealed backfill module** (AC: 5, 6, 7, 8, 9, 10, 13)
  - [ ] 4.1 Create `src/electron/initialization/consent-backfill.ts` exporting one async function taking `{ entityService, settingsService, consentService, auditLogService }`. **Its own module, not inlined** — the decisive reason is diff coverage: `ElectronAdapter.test.ts:79-85` mocks `initializeIntegrationServices` wholesale, so an inline block gets no test and cannot clear the ≥80% gate. (`max-lines-per-function` is 150 at `eslint.config.js:130-133` and the function is ~98 lines, so size is _not_ the constraint.)
  - [ ] 4.2 Seal via `settingsService.getSetting('privacy.consentBackfill.v1')` / `setSetting({key, value, category:'privacy'})`. `getSetting` returns `ServiceResult` whose `data` is `null` when absent and is **not** discriminated — guard `result.success === true && result.data === true`. Facade path: `src/services/kg/settings/SettingsServiceFacade.ts` (note the decoy shim at `src/services/kg/SettingsService.ts`).
  - [ ] 4.3 Gmail signal: `queryEntities({type:'Integration', properties:{provider:'gmail', status:'connected'}})`. `provider` and `status` are **already** allowlisted, so this works unchanged.
  - [ ] 4.4 Mac Contacts signals: `getSetting('macContacts.lastImportAt')` (validate `typeof === 'string'`; no main-process read exists today) and `getSetting('macContacts.writeBackEnabled')` (`=== true`).
  - [ ] 4.5 Per-integration guard inside the mutex (AC12).
  - [ ] 4.6 Seal written only after all writes succeed.
  - [ ] 4.7 Call it **after** `registerHandlersWithFactory` (`main/index.ts:324`) per AC14, isolated with `void … .catch(…)` following `intelligence-services.ts:215-232`. Amend Epic 62 FR12 in the same PR.

- [ ] **Task 5 — Failure surfacing** (AC: 11)
  - [ ] 5.1 Persist `privacy.consentBackfill.failureCount`; read with `typeof data === 'number' ? data : 0`; best-effort write in its own try/catch.
  - [ ] 5.2 Increment on failure, reset on success, log at error with a distinct marker on the third.

- [ ] **Task 6 — Tests** (AC: 1-14)
  - [ ] 6.1 **Test doubles must be able to fail.** The existing `ConsentService` tests stub `queryEntities` as a `vi.fn()` returning a fixed array — which is exactly why the `ALLOWED_JSON_PATHS` defect survived. Any test asserting per-integration or per-consent_type lookup must use a store that genuinely filters. Reuse `createFakeEntityStore` from `tests/unit/plugins/linkedin/extensionCaptureConsent.test.ts`.
  - [ ] 6.2 Unit: `tests/unit/electron/initialization/consent-backfill.test.ts` — seal skip, both signals, neither signal, idempotency, partial failure, counter, isolation.
  - [ ] 6.3 Unit: extend `tests/unit/services/kg/ConsentService.test.ts` for `source`, downgrade refusal, widened union, description map, mutex.
  - [ ] 6.4 Integration (`node-db`, real SQLite): extend `tests/integration/plugins/consent-revoke-gate.test.ts` for per-integration lookup and end-to-end grandfathering.
  - [ ] 6.5 Run `npm run test:integration` **locally** — the PR gate `test:ci:unit` excludes `tests/integration/**`, so a green PR does not mean these passed.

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

- **`revokeExtensionCaptureConsent` and `gmailOAuthEntities.revokeConsent` are silent no-ops.** They call `updateEntity(id, { granted: false, revoked_at })` with the fields at **top level**, but `EntityUpdateService.mergeProperties` reads only `updates.properties`. Nothing is written. Combined with Fact 3, LinkedIn capture consent is currently both fail-open and un-revokable. **Do not copy this call shape** when adding `source`.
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
- [Source: _bmad-output/planning-artifacts/implementation-readiness-report-2026-08-14.md#Addendum-1] — F9 threshold
- [Source: _bmad-output/planning-artifacts/prd.md#Privacy-Security-Consent] — FR37, FR38; NFR-S9, NFR-S10
- [Source: tests/CLAUDE.md] — vitest projects, CI split, gates

## Open Questions for Architect

1. **Should `user_id` also be allowlisted?** `SettingsServiceFacade.deleteUserData` filters Consent by `user_id` and currently matches everything — the GDPR delete path is over-broad. Out of scope here, but AC1 is the natural moment to fix it if you want it fixed.
2. **Should `'CONSENT_REQUIRED'` match the existing lowercase convention?** `captureConsentGate.ts:22` already defines `CAPTURE_CONSENT_REQUIRED_CODE = 'consent_required'`. Epic 62 specifies uppercase. Decide before 62.3.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
