---
baseline_commit: e797ada786af6a1ef88d8339c649ceeec86f3801
---

# Story 62.3: Gmail data access requires consent

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a privacy-conscious user,
I want the app itself to refuse Gmail data access when consent is missing or withdrawn,
so that my consent is a condition on access rather than a record of a click.

**Epic context:** Third story of Epic 62. Story 62.1 (merged as `801de86c9`) wrote the seal this story reads and made Consent lookups discriminate. Story 62.2 (`ready-for-dev`, **not yet implemented**) writes the `user_granted` record this story gates on. This is the story that turns consent from a record into a condition — and the first one that can lock a real user out.

**Audience:** Main process only. No renderer, no UI, no i18n. Refusal *surfacing* is Story 62.6; this story only has to produce the codes honestly.

### ⚠️ Read this before writing any code

Six verified facts. Four contradict the epic or the design spec.

**Fact 1 — `GmailService.getValidAccessToken` is NOT the sole funnel it is claimed to be.** The design spec says it covers "every remote Gmail and Calendar call" (`docs/superpowers/specs/2026-08-13-consent-on-activation-design.md:125-131`). Two live paths bypass it:

- **Inside the class.** `getMessages` (`GmailService.ts:143`) and `getContacts` (`:185`) call `this.oauth.getValidAccessToken(...)` directly, not the public method at `:124-126`. `GmailConnector.fetchData` (`GmailConnector.ts:114-131`) calls `getMessages`, and `connector:sync` reaches it over IPC (`src/electron/handlers/migrated/connectorHandlers.ts:198-214`). A gate on the public method alone leaves that path open. **AC7 closes it.**
- **Calendar.** `GoogleCalendarConnector` never touches `GmailService`. The calendar plugin builds its own `OAuthTokenProvider` (`src/plugins/calendar/index.ts:96`, `:109-111`, `:359-376`) reading the *same* `personalflow-gmail-oauth` keychain blob. So a revoked `gmail` consent does **not** stop calendar reads, even though `DEFAULT_SCOPES.gmail` includes `read_calendar` (`ConsentService.ts:98`). **The epic's "no remote Gmail or Calendar request is made" cannot be satisfied by this story.** Out of scope — see Open Questions.

**Fact 2 — `PluginContext` has no `consentService`.** Both the epic (Additional Requirements) and the design spec (`:148-155`) instruct the Gmail plugin's composition point to "resolve `ConsentService` from `PluginContext`". That field does not exist: `PluginContext` is `src/plugins/core/types.ts:237-287` and its Electron-bound half is assembled in `buildElectronContext` (`src/electron/initialization/integration-services.ts:215-262`). **This story adds it** (AC10), mirroring `auditLogService`'s `| null` shape (`types.ts:252-253`, wired at `integration-services.ts:246`).

**Fact 3 — `getConsent` cannot distinguish "absent" from "not granted".** When no entity exists it *synthesises* `{ granted: false, granted_at: null, revoked_at: null }` (`ConsentService.ts:285-294`). That is the same shape a hypothetical unstamped `granted: false` record would produce. The interlock's three states must therefore be derived from `(granted, revoked_at)`, not from a null check — see AC1. This is also why `appleConsentGate.isConsentRevoked` deliberately returns `false` for `granted: false, revoked_at: null` (`appleConsentGate.ts:37`, pinned at `tests/unit/plugins/apple-contacts/services/appleConsentGate.test.ts:37-40`).

**Fact 4 — FR31 is not satisfiable through `getConsent` as written.** `findConsentEntity` passes `{ limit: 1 }` (`ConsentService.ts:431-434`) against the builder's default `ORDER BY created_at DESC` (`EntityQueryBuilder.ts:329-332`). One row comes back, so duplicates are invisible and cannot be logged, and "most recently **stamped**" (granted_at/revoked_at) is not the same ordering as newest-created. **AC12 changes `findConsentEntity`**, which is a core-service edit inside a plugin-gate story — deliberate, because both gates and the renderer read through it.

**Fact 5 — the `CONSENT_REQUIRED` naming collision is not a collision.** `CAPTURE_CONSENT_REQUIRED_CODE = 'consent_required'` (`src/plugins/linkedin/server/captureConsentGate.ts:22`) is an **HTTP response body** code on the LinkedIn extension's local server, and its own comment says the Chrome extension branches on that exact string and it must not be renamed (`:14-21`). `ServiceResult.code` (`src/utils/ServiceResultBuilder.ts:5-12`) is a different transport. **Decision in AC6: uppercase `'CONSENT_REQUIRED'` / `'CONSENT_UNAVAILABLE'` for `ServiceResult`; the LinkedIn wire code is left untouched.**

**Fact 6 — the two traps flagged for this story are narrower than stated.**

- *N-6 (`ai_cloud_*` flipped to false).* The only main-process reader is `LLMProviderRegistry.loadCloudApiKeys` (`src/services/ai/LLMProviderRegistry.ts:192-194`), which is **unreachable**: the method returns `[null, null, null]` at `:177-179` because `CLOUD_AI_PROVIDERS_ENABLED = false` (`src/shared/featureFlags.ts:33`). `getConsent('linkedin')` has **no** main-process gate reader at all — LinkedIn's gates key on `consent_type`, a different store (62.1 Fact 1). So the flip is real but currently inert. Do not grandfather either; do not assume it stays inert.
- *SF-1 (`getConsentHistory` fail-open).* Confirmed, both halves: `ConsentService.ts:338-344` and `AuditLogService.buildQueryFilter` (`src/services/kg/privacy/AuditLogService.ts:363-368`) filter on `event_type` / `integration`, neither in `ALLOWED_JSON_PATHS` (`EntityQueryBuilder.ts:30-73`). `getAuditLog` is at least paginated (`:153-156`); `getConsentHistory` is not. **Never assert this story's behaviour through either.** Assert persisted rows, as `tests/integration/plugins/consent-revoke-gate.test.ts` does.

## Acceptance Criteria

1. **AC1 — One pure interlock function, three consent states (FR9, FR10, FR11, FR30).** A new pure function in `src/services/kg/privacy/consentInterlock.ts` over `(consent record, seal present)` returning `'allow' | 'CONSENT_REQUIRED'`. Classification is derived, not null-checked (Fact 3):
   - `granted === true` **and** `revoked_at == null` → allow.
   - `granted === true` **and** `revoked_at != null` → refuse on **both** seal branches (FR30, ambiguous data fails closed).
   - `granted === false` **and** `revoked_at != null` → refuse on both seal branches (FR9, an explicit "no").
   - anything else (absent record, or `granted: false` with no stamp) → **seal present: refuse; seal absent: allow** (FR11, NFR3).
   Pure, no I/O, no `ServiceResult`. *Placement rationale:* it must be shared by a gate in `src/plugins/gmail/` and one in `src/plugins/apple-contacts/`, so it cannot live in either plugin. A **relative** value import from `src/services/**` inside a plugin is explicitly permitted — `eslint.config.js:407-418` scopes the block to `**/src/services/**` module specifiers and states inline that relative file-level imports are intended to work; ~100 already exist (`_bmad-output/project-context.md:59`).
   **`CONSENT_BACKFILL_SEAL_KEY` moves here** and `consent-backfill.ts` re-exports it, so the existing importers keep compiling (`tests/unit/electron/initialization/consent-backfill.test.ts:36-39`, `tests/integration/plugins/consent-revoke-gate.test.ts:75-76`) and no core module imports `src/electron/**`.

2. **AC2 — Sealed + no consent → refuse before any network call (FR6, FR11).** `GmailService.getValidAccessToken` returns `{ success: false, code: 'CONSENT_REQUIRED' }`. The refusal is evaluated **before** delegating to `this.oauth.getValidAccessToken` (`GmailService.ts:124-126`), so neither the keychain read nor the refresh POST inside `GmailOAuthService.getValidAccessToken` (`:561-609`) runs. Assert the delegate was never called — not merely that the result failed.

3. **AC3 — Seal absent → token is returned (FR11, NFR3).** No consent record and no seal → the call proceeds unchanged. This branch must be reachable in the field, not only in tests: the backfill is scheduled *after* handler registration (`src/main/index.ts:326`, `:336-338`) while the Gmail plugin loads earlier, so a scan racing startup legitimately sees an unset seal.

4. **AC4 — An explicit revocation refuses on both seal branches (FR9).** `granted: false` + stamped `revoked_at`, seal present *and* seal absent → `CONSENT_REQUIRED` in both. The interlock softens absence only.

5. **AC5 — A failed consent read refuses with `CONSENT_UNAVAILABLE` (FR25).** Distinct from `CONSENT_REQUIRED`. Both the `{ success: false }` result and a thrown read count — `getConsent` wraps in `safeExecute` (`ConsentService.ts:281`) so a store error arrives as a failed result, but the gate must also survive a throw. Never map an unreadable store onto "you declined".

6. **AC6 — Code casing decided (Fact 5).** `'CONSENT_REQUIRED'` and `'CONSENT_UNAVAILABLE'`, exported as named constants from the interlock module so 62.4 and 62.6 import rather than retype them. `CAPTURE_CONSENT_REQUIRED_CODE` (`captureConsentGate.ts:22`) is **not** renamed and **not** reused — different transport, and the shipped Chrome extension branches on its exact lowercase value. *Rejected:* lowercasing the new codes for "consistency", which would break the extension if anyone ever unified them.

7. **AC7 — The in-class bypass is closed (FR6).** `getMessages` (`GmailService.ts:143`) and `getContacts` (`:185`) call `this.getValidAccessToken(...)` instead of `this.oauth.getValidAccessToken(...)`, so `connector:sync` → `GmailConnector.fetchData` → `getMessages` is gated too (Fact 1). A test drives `GmailConnector.fetchData` with consent absent + seal present and asserts no `fetch` occurs. Without this clause the gate has a hole reachable from a registered IPC channel.

8. **AC8 — Uncached, with the revocation bound asserted (FR8, FR26).** The gate reads persisted state on **every** call; no memoisation, no instance cache. Two revocation-latency ceilings are asserted rather than implied, both verified in code:
   - **Scanner: one page.** `processMessageBatch` acquires a token per page (`src/plugins/gmail/services/gmailScan/messageProcessor.ts:162-168`), and `GmailScanAdapter.fetchPage` does the same (`GmailScanAdapter.ts:77-85`). An in-flight page completes; the next one refuses.
   - **Header stream: one stream.** `GmailHeaderEnvelopeStream.iterate` takes its token **once** at `:82-85` and reuses it for the whole pagination walk, so latency there is "next `emitHeaders` call", not next page. State this bound; do not shorten it in this story.
   A test revokes between two `getValidAccessToken` calls on the same instance and asserts the second refuses, with no restart.

9. **AC9 — Gmail status polling still tells the truth (FR27).** Verified: `gmail:getStatus` never calls `getValidAccessToken` — it uses `getGmailIntegration`, `hasStoredCredentials`, `isAuthenticated` and `refreshTokens` (`src/plugins/gmail/handlers/gmailHandlers.ts:60-176`, comment at `:108-114`). Add a regression test that a revoked `gmail` consent leaves `getStatus` reporting `connected: true`. **Recorded, not fixed:** the poll still performs a real Google token refresh at `:129-141` when `isAuthenticated` is false, so a consent-revoked integration keeps hitting Google's token endpoint. That is required by FR27 (the status must stay truthful) and is *not* a data read; say so in the PR rather than letting a reviewer find it.

10. **AC10 — Plugin boundary, honestly wired (ADR-011, Additional Requirements).** The gate lives at `src/plugins/gmail/services/gmailConsentGate.ts`, `import type`-only on `ConsentService`, taking `Pick<ConsentService, 'getConsent'>` plus a seal reader as injected parameters — the `appleConsentGate.ts:14`, `:47-55` shape exactly. Neither the gate nor its wiring calls `new ConsentService(...)`; the anti-pattern to avoid is `AppleContactsSyncService.ts:133`. Because Fact 2 makes "resolve it from `PluginContext`" impossible today, this story adds `readonly consentService: ConsentService | null` to `PluginContext` (`types.ts:237-287`) and wires it in `buildElectronContext` (`integration-services.ts:215-262`) from **one** instance constructed alongside `auditLogService` in `initializeIntegrationServices` (`:132-142`) — not one per plugin, which `buildElectronContext` would otherwise produce four of. `GmailService` takes the gate as an **optional** fourth constructor argument so the three existing `new GmailService(...)` test sites keep compiling (`tests/unit/oauth/GmailService.oauth.test.ts:98`, `tests/unit/services/gmail/GmailService.disconnectAndCleanup.test.ts:58`, `tests/integration/GmailService.token-lifecycle.test.ts:144`); absent gate = today's behaviour. `types.ts` must stay pure — `import type` only, no const (`tests/unit/plugins/core/types-purity.test.ts:18-37`). *tsyringe is prescribed by `architecture.md:247` and is **not installed** — construct plainly.*

11. **AC11 — `gmail:startOAuth` is gated in the main process. This is the decision the story exists to make.** 62.2 gates the Integrations card and `GmailOnboarding.tsx:105`; it leaves `useGmailStatus.ts:60` and `GmailSyncPanel.tsx:146` optional ("adopt the gate, or file one issue"), and deliberately exempts `handleGmailReauth` (`useIntegrationStatus.ts:300-316`). Once this story makes the token gate strict, **anyone who connects through an ungated path becomes connected-but-blocked**, with the backfill already sealed and therefore unable to grandfather them. **Decision:** the `gmail:startOAuth` handler (`gmailHandlers.ts:186-224`) consults the same interlock and returns `{ success: false, code: 'CONSENT_REQUIRED', error: … }` when it refuses. *Rationale:* the epic's own principle is that enforcement is "effective regardless of which handler or background job initiates the work" (design spec `:110-111`); a main-process gate covers all four call sites and every future one, and both ungated call sites already render `response.error` in their own UI (`useGmailStatus.ts:66-71`, `GmailSyncPanel.tsx:152-156`), so the failure is visible rather than silent even before 62.6. Reauth is unaffected in practice: an already-consented integration passes the gate, and `handleGmailReauth` only fires on an `OAUTH_REAUTH_REQUIRED` substring match (`useIntegrationStatus.ts:404-410`), which a consent refusal never produces — so there is no refuse/reauth loop. *Rejected alternatives, recorded:* (i) gate the two remaining renderer call sites here — wrong audience for a main-process story, and still leaves the next call site ungated; (ii) accept connected-but-blocked and file an issue — ships a Gmail that looks connected and silently returns nothing until 62.6; (iii) grandfather at OAuth completion — forbidden, NFR4 restricts `granted: true` writers to the dialog and the backfill.

12. **AC12 — Duplicate Consent records: newest stamp wins, condition logged (FR31).** `findConsentEntity` drops `{ limit: 1 }`, and when more than one `Consent` row matches an `integration_type` it logs a distinct, greppable warning including the count, then returns the record with the greatest `max(revoked_at, granted_at, created_at)`. Ties break on `id` **string comparison**, not `localeCompare` — locale-sensitive ordering is not deterministic. Every existing `getConsent` / `hasConsent` / `grantConsent` / `revokeConsent` caller inherits this; assert the single-record case is byte-identical to today.

13. **AC13 — Nothing that reads a token today starts throwing differently.** The five enumerated callers keep working: `gmailDataHandlers.ts:111`, `:156`, `GmailScanAdapter.ts:246`, `GmailScanService.ts:432`, `GmailHeaderEnvelopeStream` via `src/plugins/gmail/index.ts:66`. Note that `requireAccessToken` in both scan paths **throws a generic `Error`** on failure (`GmailScanService.ts:430-436`, `GmailScanAdapter.ts:242-252`), so the code is lost there today. **Do not fix that here** — enumerating and re-plumbing those callers is FR36, owned by 62.6. This story's obligation is only that `getValidAccessToken` returns the code faithfully and no caller regresses.

## Tasks / Subtasks

- [ ] **Task 1 — The shared interlock** (AC: 1, 6, 12)
  - [ ] 1.1 Create `src/services/kg/privacy/consentInterlock.ts`: the pure decision function, the two exported code constants, and `CONSENT_BACKFILL_SEAL_KEY` (moved here); re-export the key from `consent-backfill.ts` so its two existing test importers keep compiling.
  - [ ] 1.2 Unit-test all four classifications × both seal branches (8 cases) plus the `granted: false, revoked_at: null` case that `getConsent` synthesises for absence (Fact 3).
  - [ ] 1.3 `findConsentEntity`: drop `limit: 1`, log the duplicate condition, pick by newest stamp with a deterministic `id` tiebreak (AC12).

- [ ] **Task 2 — The Gmail gate** (AC: 2, 3, 4, 5, 8, 10)
  - [ ] 2.1 `src/plugins/gmail/services/gmailConsentGate.ts`: `import type { ConsentService }` (relative), inject `Pick<ConsentService, 'getConsent'>` + a seal reader over `SettingsService.getSetting`. Guard the seal read exactly as the backfill does — `result?.success === true && result.data === true` (`consent-backfill.ts:124-129`); `getSetting` is not a discriminated union.
  - [ ] 2.2 Wrap the gate's own read in try/catch → `CONSENT_UNAVAILABLE` (AC5).
  - [ ] 2.3 `GmailService`: optional 4th constructor arg; call the gate at the **top** of `getValidAccessToken` before delegating (AC2).

- [ ] **Task 3 — Close the bypasses** (AC: 7, 11)
  - [ ] 3.1 Point `getMessages` (`:143`) and `getContacts` (`:185`) at `this.getValidAccessToken`.
  - [ ] 3.2 Gate `gmail:startOAuth` (`gmailHandlers.ts:186-224`) through the same function; add `consentService` to `GmailHandlerServices` **and** to `buildServicesAdapter` (`src/plugins/gmail/index.ts:240-251`) — the type file's own header requires both to move together.

- [ ] **Task 4 — Plugin context wiring** (AC: 10)
  - [ ] 4.1 `PluginContext.consentService: ConsentService | null` in `types.ts` (type-only import; purity test at `tests/unit/plugins/core/types-purity.test.ts:18-37`).
  - [ ] 4.2 Construct **one** `ConsentService` in `initializeIntegrationServices` beside the `auditLogService` block (`:132-142`), thread it through `buildElectronContext`'s deps (`:215-262`).
  - [ ] 4.3 `GmailPlugin.onLoad` (`src/plugins/gmail/index.ts:84-88`) passes the composed gate into `GmailService`. Check the 17 test files referencing `PluginContext` for literal-shaped mocks that a new required key breaks.

- [ ] **Task 5 — Tests** (AC: 1-13)
  - [ ] 5.1 `tests/unit/plugins/gmail/services/gmailConsentGate.test.ts` — structural template: `tests/unit/plugins/apple-contacts/services/appleConsentGate.test.ts:19-74` (policy tests + a `vi.fn()` reader + an explicit "re-reads on every call" case at `:60-73`).
  - [ ] 5.2 `GmailService` unit: refuses before the OAuth delegate is touched (AC2); allows unsealed (AC3); revoked refuses on both branches (AC4); read failure → `CONSENT_UNAVAILABLE` (AC5); revoke-between-calls (AC8).
  - [ ] 5.3 `GmailConnector.fetchData` refuses with no `fetch` (AC7); `gmail:startOAuth` refuses and `startOAuthFlow` is never called (AC11).
  - [ ] 5.4 `gmail:getStatus` regression: consent revoked → still `connected: true` (AC9). Reuse the harness in `tests/unit/handlers/gmailHandlers.test.ts:76`.
  - [ ] 5.5 Extend `tests/integration/plugins/consent-revoke-gate.test.ts` (`node-db`, real SQLite — its Story 62.1 blocks at `:488-620` are the pattern): grant → token succeeds; revoke → `CONSENT_REQUIRED`; two Consent rows for `gmail` → newest stamp wins and the duplicate warning fires (AC12).
  - [ ] 5.6 Run `npm run test:integration` **locally** — `test:ci:unit` excludes `tests/integration/**`.

## Dev Notes

### Existing infrastructure to REUSE (do not reinvent)

| Need                                        | Reuse                                                                       | Source                                                                     |
| ------------------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Gate shape (type-only + injected `Pick<>`)  | `isPrivacyConsentRevoked(consentService)`                                    | `src/plugins/apple-contacts/services/appleConsentGate.ts:47-55`             |
| Revocation policy predicate                 | `isConsentRevoked` — the `granted:false + revoked_at` rule                   | `src/plugins/apple-contacts/services/appleConsentGate.ts:33-38`             |
| Seal key + fail-closed seal read            | `CONSENT_BACKFILL_SEAL_KEY`, `isSealed`'s two-part guard                     | `src/electron/initialization/consent-backfill.ts:36`, `:124-129`            |
| Consent read (already discriminating)       | `ConsentService.getConsent(integrationType)`                                 | `src/services/kg/privacy/ConsentService.ts:278-303`                         |
| Result code channel (no type change needed) | `ServiceResult.code?: number \| string`                                      | `src/utils/ServiceResultBuilder.ts:5-12`                                    |
| Nullable host service on the plugin context | `auditLogService: AuditLogService \| null` — declaration + wiring            | `src/plugins/core/types.ts:252-253`, `integration-services.ts:246`          |
| Gate unit-test structure                    | policy cases + `vi.fn()` reader + "never caches" case                        | `tests/unit/plugins/apple-contacts/services/appleConsentGate.test.ts:19-74` |
| Real-SQLite consent harness                 | the Story 62.1 blocks (fresh service instance reads back persisted consent)  | `tests/integration/plugins/consent-revoke-gate.test.ts:488-620`             |

> ⚠️ **Do not verify anything through `getConsentHistory` or `AuditLogService.getAuditLog`.** Both still filter on unallowlisted keys and return every row (Fact 6). 62.1's Dev Agent Record hit this live.

### Architecture decisions and known discrepancies

- **`architecture.md:247` prescribes tsyringe. Do not use it.** Not in `package.json`, zero imports in `src`. Construct plainly; inject as arguments.
- **`architecture.md:408-427` describes `errors/ServiceErrorFactory.ts`. That file does not exist** — 62.1 flagged it as relevant here. Return the code on the `ServiceResult` literal; no factory.
- **The epic is wrong that the gate can resolve `ConsentService` from `PluginContext`** (Fact 2) and wrong that a Gmail token gate stops Calendar (Fact 1). Both corrected above.
- **The epic's 62.3 AC "a test asserts the routing per gate" overreaches.** `appleConsentGate` has no seal awareness today and converting it is Story 62.4's first AC. This story asserts the interlock's own branches plus the Gmail gate's routing; the Apple-side routing assertion belongs to 62.4 and must not be silently dropped there.
- **`revokeConsent` still does not take the module mutex** that `grantConsent` does (`ConsentService.ts:218` vs `:133-135`), so a grant/revoke race is unserialised. Pre-existing; not this story's.
- **The IPC integration-type enum has 3 members** (`src/electron/validation/featureSchemas.ts:80`) while `IntegrationType` has 6 (`ConsentService.ts:22-28`). Irrelevant here — this story adds no channel — but do not assume it is complete.
- **`tests/CLAUDE.md` lists three vitest projects; there are four** (`node`, `node-db`, `node-db-isolated`, `happy-dom` — `vitest.config.ts:144`, `:196`, `:232`, `:250`). `node-db-isolated` has an explicit two-file include list; a new integration test lands in `node-db`.
- **`tests/CLAUDE.md:29` is stale** about where translation keys go — irrelevant here, this story adds none.
- **Watch `check:circular` / the sentrux cycle cap (21).** Moving the seal key into `src/services/kg/privacy/` is what keeps a core module from importing `src/electron/**`; do not shortcut it by importing `consent-backfill.ts` from the gate.

### What this story does NOT do

No renderer code, no i18n, no error surfacing — `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE` are produced but not presented (62.6, which also owns FR36's five-caller audit and the `requireAccessToken` throw that discards the code). No `appleConsentGate` change and no per-direction Mac Contacts split (62.4). No revocation UI (62.5). No Calendar gate (Fact 1) and no `calendar` `IntegrationType`. No fix for `getConsentHistory` / `AuditLogService` fail-open (Fact 6), no `user_id` allowlisting (#788), no grandfathering of `linkedin` or `ai_cloud_*`. No migration — `Consent` is a KG entity with JSON properties.

### Testing standards summary

- Main-process unit tests → **`node`** project (`tests/unit/**/*.test.ts`); real-SQLite → **`node-db`** (`tests/integration/**`, sequential).
- Unit tests are native-module-free: `better-sqlite3` and `electron` are mocked **globally** (`tests/setup/vitest.setup.node.ts`, `vitest.setup.base.ts`) — never `vi.mock('better-sqlite3')` in a unit test; integration tests `vi.unmock(...)` before importing `Database`.
- **PR CI's `test:ci:unit` excludes `tests/integration/**`** — a green PR does not mean Task 5.5 passed. Run `npm run test:integration` locally.
- Blocking gates: `test:ci:unit`, typecheck, lint `--max-warnings=0`, `check:repo-coverage`, `npm audit`, and diff coverage ≥80% on changed `src/**` lines (`scripts/diff-coverage.cjs`). `check:components` / `check:circular` run in no workflow and `check:components` is already red on `dev` — local signal, not a bar.
- Assert on actual values. A test that only checks `success === false` cannot tell `CONSENT_REQUIRED` from `CONSENT_UNAVAILABLE` from a keychain miss — always assert `code`.

### Project Structure Notes

**CREATE** — `src/services/kg/privacy/consentInterlock.ts`; `src/plugins/gmail/services/gmailConsentGate.ts`; `tests/unit/services/kg/privacy/consentInterlock.test.ts`; `tests/unit/plugins/gmail/services/gmailConsentGate.test.ts`

**UPDATE** — `src/plugins/gmail/services/GmailService.ts` (gate + the two in-class bypasses); `src/plugins/gmail/handlers/gmailHandlers.ts` (`startOAuth`); `src/plugins/gmail/handlers/handler-services.types.ts`; `src/plugins/gmail/index.ts`; `src/plugins/core/types.ts`; `src/electron/initialization/integration-services.ts`; `src/electron/initialization/consent-backfill.ts` (re-export the seal key); `src/services/kg/privacy/ConsentService.ts` (`findConsentEntity`); `tests/unit/handlers/gmailHandlers.test.ts`; `tests/unit/services/kg/ConsentService.test.ts`; `tests/integration/plugins/consent-revoke-gate.test.ts`

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md#Story-62.3] — FR6, FR8–FR11, FR25–FR27, FR30, FR31
- [Source: docs/superpowers/specs/2026-08-13-consent-on-activation-design.md:108-166] — Enforcement, and the Plugin boundary for the Gmail gate (its "sole funnel" claim corrected in Fact 1)
- [Source: docs/superpowers/specs/2026-08-13-consent-on-activation-design.md:195-226] — The seal interlock
- [Source: _bmad-output/implementation-artifacts/62-1-grandfather-existing-integrations-without-claiming-a-click.md#Dev-Agent-Record] — the `getConsentHistory` verification trap and the boolean-bind fix, both confirmed live
- [Source: _bmad-output/implementation-artifacts/62-2-see-what-an-integration-reads-before-connecting-it.md] — AC13's four `gmail:startOAuth` call sites, which AC11 above disposes of
- [Source: _bmad-output/project-context.md:59] — ADR-011 as actually enforced: relative service imports are normal; constructing a core service is the smell
- [Source: tests/CLAUDE.md] — vitest projects and the CI split (two stale claims corrected above)

## Open Questions for Architect

All placement and naming questions are **decided in the AC text** — a dev agent has no architect to ask. Two genuine questions remain, both needing a human:

1. **Calendar reads Gmail's grant and this story cannot gate it (Fact 1).** `GoogleCalendarConnector` obtains tokens from the calendar plugin's own `OAuthTokenProvider` over the same `personalflow-gmail-oauth` keychain blob, so revoking `gmail` consent stops mail but not calendar — while `DEFAULT_SCOPES.gmail` names `read_calendar` as covered. Either the epic's Gmail promise is narrower than written, or Epic 62 needs a calendar gate (and possibly a `calendar` `IntegrationType`). **File this before release**; it is the largest honesty gap left in the epic.
2. **Should `event_type` and `integration` be allowlisted now?** Carried from 62.2. FR38 promises an inspectable audit log; `getConsentHistory` still returns every `AuditLog` row and relabels it, and this story adds `grandfather`/`decline`-adjacent entries nobody can filter. Still out of scope, still true.

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List

## Change Log

- 2026-08-18 — Story 62.3 created on `docs/story-62-3` (baseline `e797ada7`). Six preparation findings reshaped the ACs: `GmailService.getValidAccessToken` is not the sole funnel (`getMessages`/`getContacts` bypass it and are reachable from `connector:sync`, and Calendar never routes through Gmail at all); `PluginContext` has no `consentService`, so the epic's prescribed wiring does not exist yet; `getConsent` synthesises the absent record, so the interlock must classify on `(granted, revoked_at)`; `findConsentEntity`'s `limit: 1` makes FR31's duplicate logging unsatisfiable as written; the `CONSENT_REQUIRED` casing "collision" is two different transports and is resolved in favour of uppercase; and the `ai_cloud_*` half of the N-6 trap is currently unreachable behind `CLOUD_AI_PROVIDERS_ENABLED = false`. AC11 decides the connected-but-blocked exposure that 62.2's renderer-only gating creates: `gmail:startOAuth` is gated in the main process.
