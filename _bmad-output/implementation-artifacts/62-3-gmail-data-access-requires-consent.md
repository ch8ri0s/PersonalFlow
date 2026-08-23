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

**Audience:** Main process only. No renderer, no UI, no i18n. Refusal _surfacing_ is Story 62.6; this story only has to produce the codes honestly.

### 🚧 Blocking precondition — 62.3 must not merge before 62.2

**62.3 must not merge until 62.2's consent dialog and its `GmailOnboarding.tsx:105` wiring are on `dev`.** Not sequencing preference — a correctness gate. `runConsentBackfill` seals **unconditionally** (`consent-backfill.ts:81-97`): on a fresh install `grandfatherGmail` and `grandfatherMacContacts` early-return with nothing to grandfather, then `writeSetting(CONSENT_BACKFILL_SEAL_KEY, true)` runs anyway at `:94`, so the store is sealed with **zero** Consent records. Combine that with AC2 (token refused when sealed + no consent), AC11 (`gmail:startOAuth` refused) and NFR4 (only 62.2's dialog and the backfill may ever write `granted: true`), and merging 62.3 first makes **Gmail permanently unconnectable on a fresh install** — there is no path left that can create the grant. 62.2 is `ready-for-dev` and unimplemented; check it has landed before opening this PR.

### ⚠️ Read this before writing any code

Six verified facts. Four contradict the epic or the design spec.

**Fact 1 — `GmailService.getValidAccessToken` is NOT the sole funnel it is claimed to be.** The design spec says it covers "every remote Gmail and Calendar call" (`docs/superpowers/specs/2026-08-13-consent-on-activation-design.md:125-131`). Two live paths bypass it:

- **Inside the class.** `getMessages` (`GmailService.ts:143`) and `getContacts` (`:185`) call `this.oauth.getValidAccessToken(...)` directly, not the public method at `:124-126`. `GmailConnector.fetchData` (`src/plugins/gmail/GmailConnector.ts:113-135` — note it sits at the plugin root, **not** in `connectors/`) calls `getMessages`, and `connector:sync` reaches it over IPC (`src/electron/handlers/migrated/connectorHandlers.ts:198-214`). A gate on the public method alone leaves that path open. **AC7 closes it.**
- **Calendar.** `GoogleCalendarConnector` never touches `GmailService`. The calendar plugin builds its own `OAuthTokenProvider` (`src/plugins/calendar/index.ts:96`, `:109-111`, `:359-376`) reading the _same_ `personalflow-gmail-oauth` keychain blob. So a revoked `gmail` consent does **not** stop calendar reads, even though `DEFAULT_SCOPES.gmail` includes `read_calendar` (`ConsentService.ts:98`). **The epic's "no remote Gmail or Calendar request is made" cannot be satisfied by this story.** Out of scope — see Open Questions.

**Fact 2 — `PluginContext` has no `consentService`.** Both the epic (Additional Requirements) and the design spec (`:148-155`) instruct the Gmail plugin's composition point to "resolve `ConsentService` from `PluginContext`". That field does not exist: `PluginContext` is `src/plugins/core/types.ts:237-287` and its Electron-bound half is assembled in `buildElectronContext` (`src/electron/initialization/integration-services.ts:215-262`). **This story adds it** (AC10), mirroring `auditLogService`'s `| null` shape (`types.ts:252-253`, wired at `integration-services.ts:246`).

**Fact 3 — `getConsent` cannot distinguish "absent" from "not granted".** When no entity exists it _synthesises_ `{ granted: false, granted_at: null, revoked_at: null }` (`ConsentService.ts:285-294`). That is the same shape a hypothetical unstamped `granted: false` record would produce. The interlock's three states must therefore be derived from `(granted, revoked_at)`, not from a null check — see AC1. This is also why `appleConsentGate.isConsentRevoked` deliberately returns `false` for `granted: false, revoked_at: null` (`appleConsentGate.ts:37`, pinned at `tests/unit/plugins/apple-contacts/services/appleConsentGate.test.ts:37-40`).

**Fact 4 — FR31 is not satisfiable through `getConsent` as written.** `findConsentEntity` passes `{ limit: 1 }` (`ConsentService.ts:431-434`) against the builder's default `ORDER BY created_at DESC` (`src/services/kg/query/EntityQueryBuilder.ts:329-332`). One row comes back, so duplicates are invisible and cannot be logged, and "most recently **stamped**" (granted_at/revoked_at) is not the same ordering as newest-created. **AC12 changes `findConsentEntity`**, which is a core-service edit inside a plugin-gate story — deliberate, because both gates and the renderer read through it.

**Fact 5 — the `CONSENT_REQUIRED` naming collision is not a collision.** `CAPTURE_CONSENT_REQUIRED_CODE = 'consent_required'` (`src/plugins/linkedin/server/captureConsentGate.ts:22`) is an **HTTP response body** code on the LinkedIn extension's local server, and its own comment says the Chrome extension branches on that exact string and it must not be renamed (`:14-21`). `ServiceResult.code` (`src/utils/ServiceResultBuilder.ts:5-12`) is a different transport. **Decision in AC6: uppercase `'CONSENT_REQUIRED'` / `'CONSENT_UNAVAILABLE'` for `ServiceResult`; the LinkedIn wire code is left untouched.**

**Fact 6 — the two traps flagged for this story are narrower than stated.**

- _N-6 (`ai*cloud*_`flipped to false).* The only main-process reader is`LLMProviderRegistry.loadCloudApiKeys` (`src/services/ai/LLMProviderRegistry.ts:192-194`), which is **unreachable**: the method returns `[null, null, null]`at`:177-179`because`CLOUD_AI_PROVIDERS_ENABLED = false` (`src/shared/featureFlags.ts:33`). `getConsent('linkedin')`has **no** main-process gate reader at all — LinkedIn's gates key on`consent_type`, a different store (62.1 Fact 1). So the flip is real but currently inert. Do not grandfather either; do not assume it stays inert.
- _SF-1 (`getConsentHistory` fail-open)._ Confirmed, both halves: `ConsentService.ts:338-344` and `AuditLogService.buildQueryFilter` (`src/services/kg/privacy/AuditLogService.ts:363-368`) filter on `event_type` / `integration`, neither in `ALLOWED_JSON_PATHS` (`src/services/kg/query/EntityQueryBuilder.ts:30-73`). `getAuditLog` is at least paginated (`:153-156`); `getConsentHistory` is not. **Never assert this story's behaviour through either.** Assert persisted rows, as `tests/integration/plugins/consent-revoke-gate.test.ts` does.

## Acceptance Criteria

> **AC0 (blocking, not a code change):** every criterion below assumes 62.2 is already on `dev`. Merging this PR first bricks Gmail activation on fresh installs — see the Blocking precondition above.

1. **AC1 — One pure interlock function, three consent states (FR9, FR10, FR11, FR30).** A new pure function in `src/services/kg/privacy/consentInterlock.ts` over `(consent record, seal present)` returning `'allow' | 'CONSENT_REQUIRED'`. Classification is derived, not null-checked (Fact 3):
   - `granted === true` **and** `revoked_at == null` → allow.
   - `granted === true` **and** `revoked_at != null` → refuse on **both** seal branches (FR30, ambiguous data fails closed).
   - `granted === false` **and** `revoked_at != null` → refuse on both seal branches (FR9, an explicit "no").
   - anything else (absent record, or `granted: false` with no stamp) → **seal present: refuse; seal absent: allow** (FR11, NFR3).
     The fourth branch also absorbs a `null`/`undefined` record. **That input is unreachable through `getConsent`**, which synthesises `{ granted: false, granted_at: null, revoked_at: null }` for absence (Fact 3) and therefore always hands the interlock an object; the nullable parameter exists only for direct callers and for parity with `isConsentRevoked`'s signature (`appleConsentGate.ts:33-38`). Do **not** add a separate null-handling path — it would be dead code, and 62.4's Apple-side conversion needs the same single branch.
     Pure, no I/O, no `ServiceResult`. _Placement rationale:_ it must be shared by a gate in `src/plugins/gmail/` and one in `src/plugins/apple-contacts/`, so it cannot live in either plugin. A **relative** value import from `src/services/**` inside a plugin is explicitly permitted — `eslint.config.js:407-418` scopes the block to `**/src/services/**` module specifiers and states inline that relative file-level imports are intended to work; ~100 already exist (`_bmad-output/project-context.md:59`).
     **`CONSENT_BACKFILL_SEAL_KEY` moves here** and `consent-backfill.ts` re-exports it, so the existing importers keep compiling (`tests/unit/electron/initialization/consent-backfill.test.ts:36-39`, `tests/integration/plugins/consent-revoke-gate.test.ts:75-76`) and no core module imports `src/electron/**`.

2. **AC2 — Sealed + no consent → refuse before any network call (FR6, FR11).** `GmailService.getValidAccessToken` returns `{ success: false, code: 'CONSENT_REQUIRED' }`. The refusal is evaluated **before** delegating to `this.oauth.getValidAccessToken` (`GmailService.ts:124-126`), so neither the keychain read nor the refresh POST inside `GmailOAuthService.getValidAccessToken` (`:561-609`) runs. Assert the delegate was never called — not merely that the result failed.

3. **AC3 — Seal absent → token is returned (FR11, NFR3).** No consent record and no seal → the call proceeds unchanged. This branch must be reachable in the field, not only in tests: the backfill is scheduled _after_ handler registration (`src/main/index.ts:326`, `:336-338`) while the Gmail plugin loads earlier, so a scan racing startup legitimately sees an unset seal.

4. **AC4 — An explicit revocation refuses on both seal branches (FR9).** `granted: false` + stamped `revoked_at`, seal present _and_ seal absent → `CONSENT_REQUIRED` in both. The interlock softens absence only.

5. **AC5 — A failed consent read refuses with `CONSENT_UNAVAILABLE` (FR25).** Distinct from `CONSENT_REQUIRED`. Both the `{ success: false }` result and a thrown read count — `getConsent` wraps in `safeExecute` (`ConsentService.ts:281`) so a store error arrives as a failed result, but the gate must also survive a throw. Never map an unreadable store onto "you declined".
   **This deliberately diverges from `appleConsentGate`, and 62.4 inherits the divergence.** `isPrivacyConsentRevoked` treats an unreadable store as _not_ revoked and proceeds (`appleConsentGate.ts:43-45`, pinned by its own test), regardless of any seal. FR25 mandates the opposite for this gate, so AC5 is correct as written — but say so in the PR: **62.4 will have to invert that pinned Apple test** when it converts `appleConsentGate` to the shared interlock, exactly as it already has to invert the seal behaviour. Two pinned behaviours change there, not one.

6. **AC6 — Code casing decided (Fact 5).** `'CONSENT_REQUIRED'` and `'CONSENT_UNAVAILABLE'`, exported as named constants from the interlock module so 62.4 and 62.6 import rather than retype them. `CAPTURE_CONSENT_REQUIRED_CODE` (`captureConsentGate.ts:22`) is **not** renamed and **not** reused — different transport, and the shipped Chrome extension branches on its exact lowercase value. _Rejected:_ lowercasing the new codes for "consistency", which would break the extension if anyone ever unified them.

7. **AC7 — The in-class bypass is closed (FR6).** `getMessages` (`GmailService.ts:143`) and `getContacts` (`:185`) call `this.getValidAccessToken(...)` instead of `this.oauth.getValidAccessToken(...)`, so `connector:sync` → `GmailConnector.fetchData` → `getMessages` is gated too (Fact 1). A test drives `GmailConnector.fetchData` with consent absent + seal present and asserts no `fetch` occurs. Without this clause the gate has a hole reachable from a registered IPC channel.
   **Side effect to record, not fix:** both methods discard the code immediately after the call — `throw new Error('Failed to get access token')` at `GmailService.ts:144-146` and `:186-188` — so `CONSENT_REQUIRED` is lost the moment it is produced there. Re-plumbing is FR36 / 62.6, but this rewiring means AC13's caller list grows from five to seven (see AC13).

8. **AC8 — Uncached, with the revocation bound asserted (FR8, FR26).** The gate reads persisted state on **every** call; no memoisation, no instance cache. Two revocation-latency ceilings are asserted rather than implied, both verified in code:
   - **Scanner: one page.** `processMessageBatch` acquires a token per page (`src/plugins/gmail/services/gmailScan/messageProcessor.ts:162-168`), and `GmailScanAdapter.fetchPage` does the same (`GmailScanAdapter.ts:77-85`). An in-flight page completes; the next one refuses.
   - **Header stream: one stream.** `GmailHeaderEnvelopeStream.iterate` takes its token **once** at `:82-85` and reuses it for the whole pagination walk, so latency there is "next `emitHeaders` call", not next page. State this bound; do not shorten it in this story.
     Two tests, both on **one** gate instance, no restart between calls:
   - **Consent flips.** Revoke between two `getValidAccessToken` calls and assert the second refuses.
   - **The seal flips.** Flip the seal absent → present between two calls (consent absent throughout) and assert the first allows and the second **refuses**. Without this case an implementation that reads consent on every call but caches the seal **at construction** passes AC1–AC5, AC7 and AC8 while being wrong exactly as AC3 documents: the backfill is fire-and-forget (`scheduleConsentBackfill`, `consent-backfill.ts:110`) and runs after handler registration (`src/main/index.ts:326` vs `:336-338`) while the Gmail plugin loaded earlier, so a session that starts unsealed would stay ungated for its entire lifetime. "Uncached" means _both_ inputs.

9. **AC9 — Gmail status polling still tells the truth (FR27).** Verified: `gmail:getStatus` never calls `getValidAccessToken` — it uses `getGmailIntegration`, `hasStoredCredentials`, `isAuthenticated` and `refreshTokens` (`src/plugins/gmail/handlers/gmailHandlers.ts:60-176`, comment at `:108-114`). Add a regression test that a revoked `gmail` consent leaves `getStatus` reporting `connected: true`. **Recorded, not fixed:** the poll still performs a real Google token refresh at `:136-144` when `isAuthenticated` is false, so a consent-revoked integration keeps hitting Google's token endpoint. That is required by FR27 (the status must stay truthful) and is _not_ a data read; say so in the PR rather than letting a reviewer find it.

10. **AC10 — Plugin boundary, honestly wired (ADR-011, Additional Requirements).** The gate lives at `src/plugins/gmail/services/gmailConsentGate.ts`, `import type`-only on `ConsentService`, taking `Pick<ConsentService, 'getConsent'>` plus a seal reader as injected parameters — the `appleConsentGate.ts:14`, `:47-55` shape exactly. Neither the gate nor its wiring calls `new ConsentService(...)`; the anti-pattern to avoid is `AppleContactsSyncService.ts:133`. **That prohibition is asserted, not just stated:** a static sweep test asserts no file under `src/plugins/gmail/**` contains the string `new ConsentService(` — the ADR-011 property this AC exists for, and the same mechanism 62.2 uses for its NFR4 single-writer sweep. Extend `tests/unit/architecture/composition-root-gate.test.ts` (which already walks `src/` and matches `new ClassName(`) with a gmail-scoped case; do **not** add `'new ConsentService('` to its global `GUARDED_CONSTRUCTORS` list, which would go red on arrival against the pre-existing `AppleContactsSyncService.ts:133` — a violation this story does not own.

    Because Fact 2 makes "resolve it from `PluginContext`" impossible today, this story adds `readonly consentService: ConsentService` to `PluginContext` (`types.ts:237-287`) and wires it in `buildElectronContext` (`integration-services.ts:215-262`) from **one** instance constructed alongside `auditLogService` in `initializeIntegrationServices` (`:132-142`) — not one per plugin, which `buildElectronContext` would otherwise produce four of.

    **Non-nullable — do not copy `auditLogService`'s `| null`.** That field is nullable for a real reason: `getSharedAuditLogService()` _throws_ until the privacy handlers are registered, and `initializeIntegrationServices` catches it (`:132-142`). `ConsentService` has no such dependency — its constructor takes `(db, entityService, auditLogService?)` (`ConsentService.ts:107-113`) and `buildElectronContext` already holds both required arguments in its deps (`kgEntityService`, `db`), so it can never legitimately be null. Typing it `| null` is silently **fail-open**: `ctx.consentService == null` → no gate constructed → `GmailService` runs ungated with every test still green. If a reviewer insists on `| null`, the fallback is not optional — `onLoad` must assert it explicitly and refuse to construct an ungated `GmailService`, plus a test asserting `buildElectronContext` yields a non-null `consentService`.

    **On instance count:** this makes a **fifth** live `ConsentService` (`ElectronAdapter.ts:71`, `AppleContactsSyncService.ts:133`, `privacyHandlers.ts:66`, `consent-backfill-wiring.ts:57`, and now this one) while the mutex comment at `ConsentService.ts:59-65` still says three — it was already stale by one before this story. **This is safe**, and say so in the PR rather than letting a reviewer flag it: `consentWriteMutex` is _module_-scoped (`:66`) precisely so instance count does not matter. Refresh the comment's list while you are there; it costs nothing and stops the next reader re-deriving this.

    `GmailService` takes the gate as an **optional** fourth constructor argument so the three existing `new GmailService(...)` test sites keep compiling (`tests/unit/oauth/GmailService.oauth.test.ts:98`, `tests/unit/services/gmail/GmailService.disconnectAndCleanup.test.ts:58`, `tests/integration/GmailService.token-lifecycle.test.ts:144`); absent gate = today's behaviour. That optionality is for **test sites only** — with `ctx.consentService` non-nullable, `onLoad` has no excuse to construct a `GmailService` without one, and Task 5.7 is what proves it. `types.ts` must stay pure — `import type` only, no const (`tests/unit/plugins/core/types-purity.test.ts:18-37`). _tsyringe is prescribed by `architecture.md:247` and is **not installed** — construct plainly._

11. **AC11 — `gmail:startOAuth` is gated in the main process (⚠️ EPIC AMENDMENT).** **Decision:** the `gmail:startOAuth` handler (`gmailHandlers.ts:186-224`) consults the same interlock and returns `{ success: false, code: 'CONSENT_REQUIRED', error: … }` when it refuses, before `startOAuthFlow` is reached. **Two tests:** (a) consent absent + seal present → the handler returns `code: 'CONSENT_REQUIRED'` and `gmailService.startOAuthFlow` is **never called**; (b) consent granted → the handler behaves exactly as today.

    **This is a third enforcement point that neither the epic's 62.3 AC list nor the design spec's Enforcement section names** — `startOAuth` appears in neither document (verified by grep). Amend the epic in the same PR, as 62.1 did for FR12. It also **moots 62.2's AC13 option to "adopt the gate or file one issue"** for `useGmailStatus.ts:60` and `GmailSyncPanel.tsx:146`: with the channel itself gated, those call sites are covered whether or not 62.2 wired them, and no issue needs filing.

    _Why it is needed:_ 62.2 gates the Integrations card and `GmailOnboarding.tsx:105`, leaves `useGmailStatus.ts:60` and `GmailSyncPanel.tsx:146` optional, and deliberately exempts `handleGmailReauth` (`useIntegrationStatus.ts:300-316`). Once this story makes the token gate strict, **anyone who connects through an ungated path becomes connected-but-blocked** — and the backfill is already sealed, so nothing can grandfather them. The epic's own principle is that enforcement must be "effective regardless of which handler or background job initiates the work" (design spec `:110-111`); a main-process gate covers all **five** `kg.invoke('gmail:startOAuth')` sites in `src/renderer` (`useGmailStatus.ts:60`, `GmailSyncPanel.tsx:146`, `useIntegrationStatus.ts:210`, `useIntegrationStatus.ts:306`, `GmailOnboarding.tsx:105` — verified by grep; a sixth match is a Storybook mock) and every future one. Both ungated sites already render `response.error` in their own UI (`useGmailStatus.ts:66-71`, `GmailSyncPanel.tsx:152-156`), so the failure is visible rather than silent even before 62.6. **No refuse/reauth loop:** an already-consented integration passes the gate, and `handleGmailReauth` only fires on an `OAUTH_REAUTH_REQUIRED` substring match (`useIntegrationStatus.ts:404-410`), which a consent refusal never produces. Rejected alternatives are recorded in Dev Notes.

12. **AC12 — Duplicate Consent records: newest stamp wins, condition logged (FR31).** `findConsentEntity` drops `{ limit: 1 }`, and when more than one `Consent` row matches an `integration_type` it logs a distinct, greppable warning including the count, then returns the record with the greatest `max(revoked_at, granted_at, created_at)`. Ties break on `id` **string comparison**, not `localeCompare` — locale-sensitive ordering is not deterministic. Every existing `getConsent` / `hasConsent` / `grantConsent` / `revokeConsent` caller inherits this; assert the single-record case is byte-identical to today.

    **The duplicate test must not be tautological.** `findConsentEntity` returns `entities[0]` under the builder's default `ORDER BY created_at DESC` (`ConsentService.ts:428-437`), so an implementation that drops `limit: 1` and _still_ takes `entities[0]` passes any fixture whose newest-**created** row is also its newest-**stamped**. The fixture must therefore make **created order ≠ stamp order** — insert the row with the newer `revoked_at`/`granted_at` **first**, so `created_at DESC` puts the wrong record at index 0 — and the assertion must pin the **chosen record's identity** (its `id`, or a value unique to it), not merely that some record came back.

    **`revoked_at` can be present while `granted_at` is null.** `revokeConsent` writes `{ integration_type, granted: false, scopes: [], revoked_at }` with **no** `granted_at` (`ConsentService.ts:241-252`), so `max(revoked_at, granted_at, created_at)` will legitimately see a null on revoked rows. Coalesce; this is not a bug to go fix.

    **The obvious objection is already answered:** dropping `limit: 1` cannot surface superseded entity versions and spuriously fire the duplicate warning — `buildWhereClause` unconditionally pushes `is_current = 1` and `deleted_at IS NULL` (`src/services/kg/query/EntityQueryBuilder.ts:194-195`) before any caller filter. Only genuinely distinct live `Consent` rows can produce a count > 1.

13. **AC13 — Nothing that reads a token today starts throwing differently.** **Seven** callers, not five — AC7 adds two by rewiring `getMessages` and `getContacts` onto the gated method. They keep working, and they do **not** behave alike; the list hands 62.6 four distinct failure shapes:
    - _Generic throw, code discarded:_ `requireAccessToken` in both scan paths throws a bare `Error` (`GmailScanService.ts:430-437`, `GmailScanAdapter.ts:242-253`), reached from `GmailScanService.ts:432` and `GmailScanAdapter.ts:246`.
    - _Generic throw, code discarded (new in this story):_ `getMessages` (`GmailService.ts:144-146`) and `getContacts` (`:186-188`) throw `new Error('Failed to get access token')` the instant the gate refuses.
    - _Structured failure, code still dropped:_ `gmailDataHandlers.ts:111`, `:156` return `{ success: false, error: 'Failed to get access token' }` — a `ServiceResult`, but with a hardcoded string and no `code`. Cheapest of the three for 62.6 to re-plumb; still not done here.
    - _Silent no-op:_ `GmailHeaderEnvelopeStream` via `src/plugins/gmail/index.ts:62-70` maps any failed token to `null`, and `iterate` returns immediately on a null token (`src/plugins/gmail/GmailHeaderEnvelopeStream.ts:85-86`) — **yielding nothing and raising nothing**. A refusal there is invisible to the caller, not merely uncoded.

    **Do not fix any of that here** — enumerating and re-plumbing those callers is FR36, owned by 62.6. This story's obligation is only that `getValidAccessToken` returns the code faithfully and no caller regresses.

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
  - [ ] 3.3 Amend the epic: `startOAuth` is a third enforcement point named in neither `epic-62-consent-on-activation.md` nor the design spec's Enforcement section. Record it in the epic in this PR (62.1's FR12 precedent), and note that 62.2's AC13 "adopt the gate or file one issue" option for `useGmailStatus.ts` / `GmailSyncPanel.tsx` is now moot.

- [ ] **Task 4 — Plugin context wiring** (AC: 10)
  - [ ] 4.1 `PluginContext.consentService: ConsentService` — **non-nullable** in `types.ts` (type-only import; purity test at `tests/unit/plugins/core/types-purity.test.ts:18-37`). Do not mirror `auditLogService`'s `| null`; a null there is a silent fail-open (AC10).
  - [ ] 4.2 Construct **one** `ConsentService` in `initializeIntegrationServices` beside the `auditLogService` block (`:132-142`), thread it through `buildElectronContext`'s deps (`:215-262`). Both constructor arguments (`db`, `kgEntityService`) are already in scope there, so no try/catch and no null path.
  - [ ] 4.3 `GmailPlugin.onLoad` (`src/plugins/gmail/index.ts:84-88`) passes the composed gate into `GmailService`. Check the 17 test files referencing `PluginContext` for literal-shaped mocks that a new required key breaks.
  - [ ] 4.4 Refresh the stale `consentWriteMutex` comment (`ConsentService.ts:59-65`): it names three construction sites, the tree already has four, and this story adds a fifth (AC10).

- [ ] **Task 5 — Tests** (AC: 1-13)
  - [ ] 5.1 `tests/unit/plugins/gmail/services/gmailConsentGate.test.ts` — structural template: `tests/unit/plugins/apple-contacts/services/appleConsentGate.test.ts:19-74` (policy tests + a `vi.fn()` reader + an explicit "re-reads on every call" case at `:60-73`).
  - [ ] 5.2 `GmailService` unit: refuses before the OAuth delegate is touched (AC2); allows unsealed (AC3); revoked refuses on both branches (AC4); read failure → `CONSENT_UNAVAILABLE` (AC5); revoke-between-calls **and seal-flip-between-calls, both on one instance** (AC8 — the second is what kills a construction-time seal cache).
  - [ ] 5.3 `GmailConnector.fetchData` refuses with no `fetch` (AC7); `gmail:startOAuth` refuses and `startOAuthFlow` is never called (AC11).
  - [ ] 5.4 `gmail:getStatus` regression: consent revoked → still `connected: true` (AC9). Reuse the harness in `tests/unit/handlers/gmailHandlers.test.ts:76`.
  - [ ] 5.5 Extend `tests/integration/plugins/consent-revoke-gate.test.ts` (`node-db`, real SQLite — its Story 62.1 blocks at `:488-620` are the pattern): grant → token succeeds; revoke → `CONSENT_REQUIRED`; two Consent rows for `gmail` → newest stamp wins **by identity** and the duplicate warning fires (AC12).
        **How to get two rows:** `grantConsent` updates the existing entity in place (`ConsentService.ts:181-184`), so it can never produce a duplicate. The fixture must bypass `ConsentService` entirely and call `entityService.createEntity('Consent', {...})` **twice** with distinct properties. Order the two creates so `created_at DESC` ranks them **opposite** to their `granted_at`/`revoked_at` stamps, then assert on the chosen record's `id` — otherwise the test passes against an unchanged `entities[0]` implementation (AC12).
  - [ ] 5.6 Static sweep (AC10): assert no file under `src/plugins/gmail/**` contains `new ConsentService(`. Extend `tests/unit/architecture/composition-root-gate.test.ts` with a gmail-scoped case — **not** a new entry in its global `GUARDED_CONSTRUCTORS`, which would fail on the pre-existing `AppleContactsSyncService.ts:133`.
  - [ ] 5.7 Assert `buildElectronContext` yields a non-null `consentService` (AC10) — the one test that distinguishes "wired" from "silently ungated".
  - [ ] 5.8 Run `npm run test:integration` **locally** — `test:ci:unit` excludes `tests/integration/**`.

## Dev Notes

### Existing infrastructure to REUSE (do not reinvent)

| Need                                                                          | Reuse                                                                               | Source                                                                      |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Gate shape (type-only + injected `Pick<>`)                                    | `isPrivacyConsentRevoked(consentService)`                                           | `src/plugins/apple-contacts/services/appleConsentGate.ts:47-55`             |
| Revocation policy predicate                                                   | `isConsentRevoked` — the `granted:false + revoked_at` rule                          | `src/plugins/apple-contacts/services/appleConsentGate.ts:33-38`             |
| Seal key + fail-closed seal read                                              | `CONSENT_BACKFILL_SEAL_KEY`, `isSealed`'s two-part guard                            | `src/electron/initialization/consent-backfill.ts:36`, `:124-129`            |
| Consent read (already discriminating)                                         | `ConsentService.getConsent(integrationType)`                                        | `src/services/kg/privacy/ConsentService.ts:278-303`                         |
| Result code channel (no type change needed)                                   | `ServiceResult.code?: number \| string`                                             | `src/utils/ServiceResultBuilder.ts:5-12`                                    |
| Host service on the plugin context — **wiring shape only, not the `\| null`** | `auditLogService` declaration + wiring; `consentService` is **non-nullable** (AC10) | `src/plugins/core/types.ts:252-253`, `integration-services.ts:246`          |
| Gate unit-test structure                                                      | policy cases + `vi.fn()` reader + "never caches" case                               | `tests/unit/plugins/apple-contacts/services/appleConsentGate.test.ts:19-74` |
| Real-SQLite consent harness                                                   | the Story 62.1 blocks (fresh service instance reads back persisted consent)         | `tests/integration/plugins/consent-revoke-gate.test.ts:488-620`             |

> ⚠️ **Do not verify anything through `getConsentHistory` or `AuditLogService.getAuditLog`.** Both still filter on unallowlisted keys and return every row (Fact 6). 62.1's Dev Agent Record hit this live.

### AC11 — rejected alternatives, recorded

1. **Gate the two remaining renderer call sites here instead.** Wrong audience for a main-process story, and it still leaves the next call site anyone adds ungated.
2. **Accept connected-but-blocked and file an issue.** Ships a Gmail that looks connected and silently returns nothing until 62.6 lands.
3. **Grandfather at OAuth completion.** Forbidden — NFR4 restricts `granted: true` writers to 62.2's dialog and the backfill.

### Architecture decisions and known discrepancies

- **Gating before delegation suppresses `reconcileMissingCredentials` — benign, but say it in the PR.** `GmailOAuthService.getValidAccessToken` calls it when the keychain blob is gone but the entity still reads `connected` (`src/plugins/gmail/services/oauth/GmailOAuthService.ts:573-577`), and `gmailHandlers.ts:108-114` explicitly relies on that reconciliation having already happened. A consent refusal returns before the delegate runs, so a consent-revoked integration whose credentials also vanished will not self-reconcile until consent is restored. Harmless — the user is blocked either way, and AC9 keeps `getStatus` truthful through its own `hasStoredCredentials` check — but a reviewer will spot the interaction.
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

No renderer code, no i18n, no error surfacing — `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE` are produced but not presented (62.6, which also owns FR36's caller audit — **seven** callers after AC7, in four different failure shapes — and the `requireAccessToken` throw that discards the code). No `appleConsentGate` change and no per-direction Mac Contacts split (62.4). No revocation UI (62.5). No Calendar gate (Fact 1) and no `calendar` `IntegrationType`. No fix for `getConsentHistory` / `AuditLogService` fail-open (Fact 6), no `user_id` allowlisting (#788), no grandfathering of `linkedin` or `ai_cloud_*`. No migration — `Consent` is a KG entity with JSON properties.

### Testing standards summary

- Main-process unit tests → **`node`** project (`tests/unit/**/*.test.ts`); real-SQLite → **`node-db`** (`tests/integration/**`, sequential).
- Unit tests are native-module-free: `better-sqlite3` and `electron` are mocked **globally** (`tests/setup/vitest.setup.node.ts`, `vitest.setup.base.ts`) — never `vi.mock('better-sqlite3')` in a unit test; integration tests `vi.unmock(...)` before importing `Database`.
- **PR CI's `test:ci:unit` excludes `tests/integration/**`** — a green PR does not mean Task 5.5 passed. Run `npm run test:integration` locally.
- Blocking gates: `test:ci:unit`, typecheck, lint `--max-warnings=0`, `check:repo-coverage`, `npm audit`, and diff coverage ≥80% on changed `src/**` lines (`scripts/diff-coverage.cjs`). `check:components` / `check:circular` run in no workflow and `check:components` is already red on `dev` — local signal, not a bar.
- Assert on actual values. A test that only checks `success === false` cannot tell `CONSENT_REQUIRED` from `CONSENT_UNAVAILABLE` from a keychain miss — always assert `code`.

### Project Structure Notes

**CREATE** — `src/services/kg/privacy/consentInterlock.ts`; `src/plugins/gmail/services/gmailConsentGate.ts`; `tests/unit/services/kg/privacy/consentInterlock.test.ts`; `tests/unit/plugins/gmail/services/gmailConsentGate.test.ts`

**UPDATE** — `src/plugins/gmail/services/GmailService.ts` (gate + the two in-class bypasses); `src/plugins/gmail/handlers/gmailHandlers.ts` (`startOAuth`); `src/plugins/gmail/handlers/handler-services.types.ts`; `src/plugins/gmail/index.ts`; `src/plugins/core/types.ts`; `src/electron/initialization/integration-services.ts`; `src/electron/initialization/consent-backfill.ts` (re-export the seal key); `src/services/kg/privacy/ConsentService.ts` (`findConsentEntity` + the stale mutex comment); `tests/unit/handlers/gmailHandlers.test.ts`; `tests/unit/services/kg/ConsentService.test.ts`; `tests/unit/architecture/composition-root-gate.test.ts` (gmail-scoped `new ConsentService` sweep); `tests/integration/plugins/consent-revoke-gate.test.ts`; `_bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md` (AC11 enforcement-point amendment)

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md#Story-62.3] — FR6, FR8–FR11, FR25–FR27, FR30, FR31
- [Source: docs/superpowers/specs/2026-08-13-consent-on-activation-design.md:108-166] — Enforcement, and the Plugin boundary for the Gmail gate (its "sole funnel" claim corrected in Fact 1)
- [Source: docs/superpowers/specs/2026-08-13-consent-on-activation-design.md:195-226] — The seal interlock
- [Source: _bmad-output/implementation-artifacts/62-1-grandfather-existing-integrations-without-claiming-a-click.md#Dev-Agent-Record] — the `getConsentHistory` verification trap and the boolean-bind fix, both confirmed live
- [Source: _bmad-output/implementation-artifacts/62-2-see-what-an-integration-reads-before-connecting-it.md] — AC13's `gmail:startOAuth` call sites (it enumerates four besides the Integrations card; `src/renderer` holds five `kg.invoke` sites in total), which AC11 above disposes of by gating the channel itself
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
- 2026-08-18 — Validation pass applied (13 ACs, unchanged, plus a blocking non-code precondition; 5 tasks, 17 → 21 subtasks). Citation quality was found unusually high — 50+ references verified, all 8 load-bearing claims confirmed — so nothing was rewritten; the fixes are targeted. **Five critical gaps closed.** (1) A **blocking precondition** now leads the story: `runConsentBackfill` seals _unconditionally_ (`consent-backfill.ts:81-97`), so on a fresh install the seal lands with zero Consent records; merging 62.3 before 62.2's dialog exists makes Gmail permanently unconnectable. That was sequencing colour in the Epic-context paragraph; it is now a gate. (2) **AC8 had a mutation hole** — an implementation caching the seal at construction passed AC1–AC5/AC7/AC8 while staying ungated for a whole session, exactly the race AC3 documents; AC8 now requires a seal-flip-between-calls test on one instance. (3) **AC10's `ConsentService | null` was silently fail-open** — the nullability was cargo-culted from `auditLogService`, which is nullable because `getSharedAuditLogService()` throws pre-registration, while `ConsentService` needs only `(db, entityService)`, both already in `buildElectronContext`'s deps; the field is now non-nullable, with a test that the context yields it. (4) **AC12's duplicate test was tautological** — `findConsentEntity` returns `entities[0]` under `ORDER BY created_at DESC`, so a fixture whose newest-created row is also newest-stamped passes an unchanged implementation; the fixture must now invert created order vs stamp order and assert the chosen record's identity. (5) **AC10's central prohibition had no assertion** — a gmail-scoped static sweep for `new ConsentService(` now covers it, deliberately _not_ via `composition-root-gate.test.ts`'s global list, which would go red on the pre-existing `AppleContactsSyncService.ts:133`. **Also:** AC11 is relabelled an **epic amendment** (`startOAuth` is named in neither the epic nor the design spec's Enforcement section), restructured to lead with its decision and two tests with rejected alternatives moved to Dev Notes, corrected from four call sites to five, and noted as mooting 62.2's AC13 "adopt or file an issue" option; AC5 flags that 62.4 must invert `appleConsentGate`'s pinned fail-open-on-unreadable test; AC13 grows from five callers to seven in four failure shapes, including `GmailHeaderEnvelopeStream`'s silent no-op; AC12 records that `revokeConsent` writes no `granted_at` and that `is_current`/`deleted_at` already prevent superseded versions from firing the duplicate warning; AC1 marks the interlock's `null` input unreachable through `getConsent` so no dead branch gets added; Task 5.5 says how to create two Consent rows (`grantConsent` updates in place — use `createEntity` twice); a Dev Note records that gating before delegation suppresses `reconcileMissingCredentials`; and paths/citations were corrected (`src/services/kg/query/EntityQueryBuilder.ts`, `src/plugins/gmail/GmailConnector.ts:113-135`, the `getStatus` refresh block `:129-141` → `:136-144`, `ConsentService` construction-site count 3 → 5 with the module-scoped mutex making it safe).
