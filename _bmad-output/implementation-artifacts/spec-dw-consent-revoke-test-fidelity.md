---
title: 'Consent-revoke gate test fidelity (DW-170, DW-171, DW-173)'
type: 'chore'
created: '2026-10-06'
status: 'done'
baseline_revision: '0bd7fca9b701e32baeb7633d2990e3aa78e4451e'
review_loop_iteration: 0
followup_review_recommended: false
context: []
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Problem:** The Story 62.5 block of `tests/integration/plugins/consent-revoke-gate.test.ts` asserts against mirrors: AC10 Gmail builds `GmailService` via `Object.create(prototype)` with a stub `oauth`, AC9(c) hand-copies the LinkedIn/Opik Consent property bags, and FR22 is an "insurance only" comment. Drift in production code would leave these green.

**Approach:** Construct `GmailService` through its real constructor (stub only the Electron `OAuthRedirectHandler` module, keychain = in-memory `SecureStorage`, Google token endpoint = stubbed `fetch`), and cover `refreshTokens` refuse/resume too. Extract the LinkedIn/Opik Consent bags into exported pure builders that the private writers and the test both call. Replace the insurance comment with real negative assertions on a seeded gmail Integration entity row and its stored keychain credential.

## Boundaries & Constraints

**Always:** Real SQLite + real `EntityServiceFacade`/`ConsentService`/`GmailService`/`GmailOAuthService`; production writer behavior byte-identical (same property keys/values); test file stays in the `node-db-isolated` vitest project (already isolated, so a per-file `vi.mock` of `OAuthRedirectHandler` is safe); prior describe blocks untouched.

**Never:** Edit the deferred-work ledger; change `ConsentService.revokeConsent` behavior; wire token cleanup into revoke; access private methods via `as any` for the bag builders; touch non-62.5 blocks.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Granted | sealed, gmail granted, valid token in keychain | `getValidAccessToken` → stored access token; `refreshTokens` → POST once, new token stored | none |
| Revoked | `revokeConsent('gmail')` | both return `{success:false, code:'CONSENT_REQUIRED'}`; no fetch, no keychain read/write | gate refusal |
| Re-granted | `grantConsent('gmail')` again | both succeed again from the preserved keychain blob — no OAuth start | none |
| FR22 | Integration row + keychain blob seeded, then revoke | Integration `properties`/`is_current` byte-identical; keychain blob identical; no `deletePassword` | none |

</intent-contract>

## Code Map

- `tests/integration/plugins/consent-revoke-gate.test.ts:1067-1265` -- Story 62.5 block: AC5 (insurance comment ~L1095), AC9(c) mirror bags L1119-1141, AC10 Gmail `Object.create` L1158-1204.
- `src/plugins/gmail/services/GmailService.ts:67-88,157-205` -- real ctor (entityService, settingsService, secureStorage, consentGate) builds `GmailOAuthService`; gated `refreshTokens` / `getValidAccessToken`.
- `src/plugins/gmail/services/oauth/GmailOAuthService.ts:30,106,429-480,599-650` -- imports `OAuthRedirectHandler.js` and calls `getInstance()` in ctor (only Electron-heavy dep; `electron` itself is globally mocked by `tests/setup/vitest.setup.base.ts`); `refreshTokens` reads Integration entity `client_id`, keychain `personalflow-gmail-oauth`/`personalflow-gmail-client-secret`, then `fetch` POST via `oauth-core/oauthHttp.ts:performTokenRefresh` (expects `ok` + json `{access_token, expires_in, ...}`).
- `tests/integration/GmailService.token-lifecycle.test.ts:41-52` -- reuse pattern for `vi.mock('.../electron/oauth/OAuthRedirectHandler', ...)`.
- `src/plugins/oauth-core/OAuthTokenStore.ts` -- keychain blob is JSON under service `personalflow-gmail-oauth`, account = integration id.
- `src/plugins/linkedin/services/LinkedInService.ts:437-446` -- private `createConsentEntity(scopes)` bag.
- `src/services/kg/integrations/OpikService.ts:36,171-192` -- private `createConsentEntity()` bag (`OPIK_OPT_IN_SETTING`).
- `vitest.config.*:227,248` -- file is excluded from `node-db`, included in `node-db-isolated`.
- `scripts/diff-coverage.cjs:24` -- diff coverage uses UNIT lcov only → builders need unit tests.

## Tasks & Acceptance

**Execution:**
- `src/plugins/linkedin/services/LinkedInService.ts` -- export `buildLinkedInConsentProperties(scopes: string[])` returning the exact current bag; private writer calls it -- single source for writer + test.
- `src/services/kg/integrations/OpikService.ts` -- export `buildOpikConsentProperties()` returning the exact current bag; private writer calls it.
- `tests/unit/plugins/linkedin/LinkedInService.test.ts` -- add a test pinning the LinkedIn builder's keys/values (incl. absence of `integration_type`) -- unit diff coverage.
- `tests/unit/services/kg/integrations/OpikService.consentProperties.test.ts` -- new: pin the Opik builder bag.
- `tests/integration/plugins/consent-revoke-gate.test.ts` -- (a) `vi.mock` `OAuthRedirectHandler`; (b) AC9(c) uses the two builders; (c) AC10 Gmail constructs `new GmailService(...)` with real services + in-memory SecureStorage + seeded Integration entity + stubbed `fetch`, covering `getValidAccessToken` AND `refreshTokens` grant→revoke→re-grant; (d) FR22: replace the insurance comment with assertions that the seeded Integration row and keychain blob are unchanged after revoke and no credential deletion occurred; update header/62.5 comments accordingly.

**Acceptance Criteria:**
- Given the 62.5 block, when grepping the test file, then no `Object.create(GmailService.prototype)` and no hand-written `linkedin_integration`/`opik_observability` bags remain.
- Given a revoked gmail consent, when `refreshTokens` is called on a really-constructed `GmailService`, then it returns `CONSENT_REQUIRED` and `fetch` is not called; after re-grant it succeeds and stores the refreshed token.
- Given a production change that adds `integration_type: 'gmail'` (with `granted: true`) to either builder, when AC9(c) runs, then it fails.

## Design Notes

Pure builders over `(svc as any).createConsentEntity`: constructing `LinkedInService` needs a full `PluginContext` and `OpikService` pulls `SecureConfigService`; a builder is the smallest seam that keeps writer and test from drifting. `granted_at: new Date()` stays inside the builder so the bag stays byte-identical.

## Verification

**Commands:**
- `npx vitest run --project node-db-isolated tests/integration/plugins/consent-revoke-gate.test.ts` -- expected: all pass
- `npx vitest run tests/unit/plugins/linkedin/LinkedInService.test.ts tests/unit/services/kg/integrations/OpikService.consentProperties.test.ts` -- expected: pass
- `npm run typecheck && npx eslint <changed files>` -- expected: clean

## Review Triage Log

### 2026-10-06 — Review pass
- verdicts: 19 findings — high 0, medium 4, low 7, false 8, maybe-false 0
- findings:
  - `[medium]` `[patch]` (blind) FR22 keychain assertions hold by construction; ConsentService never receives SecureStorage, and the insurance warning was lost — added a comment marking the Integration-row checks as the real negative and stating that the keychain checks only bind once revoke is wired with this SecureStorage.
  - `[low]` `[patch]` (blind) seedConnectedGmail docstring claims a production-shape mirror (prod writes scopes/user_email/authorized_at) — docstring corrected to "minimal connected shape GmailOAuthService reads".
  - `[medium]` `[patch]` (blind) OpikService writer→builder delegation untested; changed call-site lines lacked unit lcov coverage — added a unit test that drives initialize() → createConsentEntity and asserts the exact builder bag.
  - `[medium]` `[patch]` (blind) LinkedIn writer test used objectContaining, so a drifted inline bag would pass — the assertion now equals buildLinkedInConsentProperties(...) with granted_at: any(Date).
  - `[low]` `[patch]` (blind) redirect-handler not-called assertions were vacuous (neither method reaches the handler) — both assertions deleted, along with the comment clause.
  - `[low]` `[reject]` (blind) expiring-token auto-refresh branch untested under the gate — the gate runs before any GmailOAuthService branching (GmailService.ts:195), so the extra branch adds no consent-gate signal; the refresh internals are GmailService.token-lifecycle.test.ts territory.
  - `[low]` `[reject]` (blind) builders typed Record<string, unknown> lose shape — no regression: the inline literals already matched the loose createEntity overloads (EntityService.types.ts:127-134), and the runtime pins cover key drift.
  - `[low]` `[patch]` (blind) Opik "fresh granted_at" test name over-claimed (identity only) — renamed to "new Date instance per call".
  - `[false]` `[reject]` (blind) spec Code Map line refs are stale and AC3 is credited to the wrong test — the fix would edit this build's spec (rejected per rule); the AC3 behaviour was also demonstrated by the implementer's temporary mutation.
  - `[false]` `[reject]` (blind) static builder imports change module-load order — vi.mock calls hoist above all imports, the file runs in the isolated project, and neither module imports MacContactsBridge; 34/34 pass.
  - `[low]` `[reject]` (edge) readIntegrationRow returns undefined → TypeError instead of an assertion failure — the test still fails loudly; seeding is asserted successful just before, so this is unlikely to be hit; the fix adds a guard.
  - `[low]` `[patch]` (edge) token-endpoint body never asserted, so a wrong client_id or secret lookup would pass — the test now asserts refresh_token, client_id, client_secret and grant_type in the POST body.
  - `[medium]` `[patch]` (verification-gap) private writers are not pinned to the builders — grouped with the two writer-delegation rows above; fixed by the same LinkedIn and Opik unit-test changes.
  - `[medium]` `[patch]` (intent) FR22 keychain half is vacuous — grouped with blind row 1; same comment fix.
  - `[false]` `[reject]` (intent) seeded Integration row is not produced by the production writer — FR22 compares the same row before and after revoke, so its shape cannot mask a change; the docstring was corrected under blind row 2.
  - `[false]` `[reject]` (intent) drift beside the builder call inside the private writer is not caught by the integration test — now pinned by the writer unit tests (patched above), so no residual gap.
  - `[false]` `[reject]` (intent) extra seams (keychain, fetch) beyond the OAuthRedirectHandler stub — descriptive only; these stand in for external I/O, and the auditor confirmed the surface matches the intent.
  - `[false]` `[reject]` (intent) production files touched — explicitly permitted by the intent's "extract bag builders" option; behaviour is byte-identical.
  - `[false]` `[reject]` (intent) spec artifact added — a workflow artifact, not a defect.

## Auto Run Result

Status: done

**Summary:** The Story 62.5 assertions in `consent-revoke-gate.test.ts` now run against production code rather than mirrors:
- **AC10 (DW-170):** a really-constructed `GmailService` covers `getValidAccessToken` and `refreshTokens` through grant, revoke and re-grant. The only stubs are the OAuthRedirectHandler, an in-memory keychain and the token endpoint.
- **AC9(c) (DW-171):** the LinkedIn and Opik Consent bags come from new exported builders that the production writers delegate to. Unit tests pin both the builders and the writer delegation.
- **FR22 (DW-173):** the insurance comment is replaced by a real negative assertion that the gmail Integration row is byte-identical after revoke. Keychain checks sit alongside it, with an honest note on when they bind.

**Files changed:**
- `src/plugins/linkedin/services/LinkedInService.ts`: exports `buildLinkedInConsentProperties`; the private writer delegates to it.
- `src/services/kg/integrations/OpikService.ts`: exports `buildOpikConsentProperties`; the private writer delegates to it.
- `tests/integration/plugins/consent-revoke-gate.test.ts`: real GmailService for AC10, builder-fed AC9(c), and a new FR22 test.
- `tests/unit/plugins/linkedin/LinkedInService.test.ts`: builder pin, plus the writer bag asserted equal to the builder output.
- `tests/unit/services/kg/integrations/OpikService.consentProperties.test.ts` (new): builder pin, plus the writer delegation through initialize().

**Review findings:** 19 total.
- 7 entries patched (4 medium, 3 low): writer delegation unpinned, which grouped 4 rows; FR22 keychain vacuity, which grouped 2 rows; the docstring; the vacuous redirect asserts; the test rename; and the fetch body.
- 0 deferred.
- Rejected: 4 low (auto-refresh branch, Record type, the readIntegrationRow guard) and 8 false. The reasons are recorded in the Review Triage Log.

**Follow-up review recommended:** false. Patched counts by verdict: high 0, medium 2 entries (writer delegation, FR22 keychain), low 4. The only candidate risk I could name was the Opik unit test's `SecureConfigService.prototype` stub leaking across the shared `node` project. That is ruled out: it is a `vi.spyOn` restored by `vi.restoreAllMocks()` in `afterEach`.

**Verification:**
- `npx vitest run --project node-db-isolated tests/integration/plugins/consent-revoke-gate.test.ts`: 34/34 pass.
- The two unit files: 37/37 pass.
- `npm run typecheck`: clean.
- `tsc -p tsconfig.test.json`: no errors in the changed tests.
- eslint on the changed src files: 0 errors. It exits 2 only because of a pre-existing stale `prefer-readonly` suppression for OpikService.ts, which reproduces on the baseline revision.
- prettier --check: clean.

**Residual risks:**
- I did not run the full unit or integration suites, diff-coverage, or Stryker locally.
- The stale OpikService eslint suppression may trip a `--prune-suppressions` pre-commit check. It was not introduced by this change.
