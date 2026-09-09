---
title: '62.3 Gmail data access requires consent'
type: 'feature'
created: '2026-09-09'
status: 'done'
review_loop_iteration: 0
followup_review_recommended: true
baseline_revision: '21a40abede40974c9e1a681a102bb9d891078766'
final_revision: 'd2b3f31fe0fcc56f202c00af4e3d5e1a893c3975'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/62-3-gmail-data-access-requires-consent.md'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-62-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-62-2-see-what-an-integration-reads-before-connecting-it.md'
warnings: ['oversized']
---

<intent-contract>

## Intent

**Problem:** Gmail token acquisition and OAuth start ignore consent. After 62.2 records grants, the main process still reads Gmail without checking them — consent is a click record, not a condition.

**Approach:** Add a shared pure consent interlock and a Gmail gate consulted on every `getValidAccessToken` and `gmail:startOAuth`. Close in-class OAuth bypasses. Produce `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE` codes; do not surface them in UI (62.6).

## Boundaries & Constraints

**Always:**

- Pure interlock in `src/services/kg/privacy/consentInterlock.ts`; seal key lives there and is re-exported from consent-backfill
- Gate before any keychain/network in `getValidAccessToken`; assert delegate never called on refuse
- Fail closed on unread consent → `CONSENT_UNAVAILABLE` (diverges from Apple fail-open)
- Uppercase ServiceResult codes; leave LinkedIn `consent_required` HTTP code untouched
- Rewire `getMessages`/`getContacts` through gated public method
- Gate `gmail:startOAuth` in main process before `startOAuthFlow`
- No memoisation of consent or seal — re-read every call
- Type-only ConsentService import in plugins; inject Pick; no `new ConsentService(` under `src/plugins/gmail/**`
- Assert codes on failures, not merely `success === false`

**Block If:**

- 62.2 not present on this branch (AC0) — already satisfied at baseline `21a40abed`

**Never:**

- Renderer/i18n/error surfacing (62.6)
- appleConsentGate conversion (62.4)
- Calendar gate (separate OAuthTokenProvider — out of scope honesty gap)
- Fix getConsentHistory fail-open
- Re-plumb callers that discard codes (enumerate only for 62.6)
- Make PluginContext.consentService nullable

## I/O & Edge-Case Matrix

| Scenario              | Input / State                        | Expected Output / Behavior                    | Error Handling                              |
| --------------------- | ------------------------------------ | --------------------------------------------- | ------------------------------------------- |
| Granted               | granted true, revoked_at null        | allow → token path                            | —                                           |
| Sealed + absent       | seal true, synthesised absent        | CONSENT_REQUIRED before oauth                 | —                                           |
| Unsealed + absent     | seal false, no consent               | allow (startup race)                          | —                                           |
| Explicit revoke       | granted false + revoked_at           | CONSENT_REQUIRED both seal branches           | —                                           |
| Ambiguous             | granted true + revoked_at            | CONSENT_REQUIRED both branches                | —                                           |
| Store unread          | getConsent fails/throws              | CONSENT_UNAVAILABLE                           | never map to REQUIRED                       |
| Seal flip mid-session | absent consent; seal false then true | first allow, second refuse                    | same gate instance                          |
| startOAuth sealed     | no consent + sealed                  | CONSENT_REQUIRED; startOAuthFlow never called | —                                           |
| getStatus revoked     | consent revoked, still connected     | connected: true                               | refresh may still hit Google token endpoint |

</intent-contract>

## Code Map

- `src/services/kg/privacy/consentInterlock.ts` -- CREATE: pure classify + code constants + seal key
- `src/plugins/gmail/services/gmailConsentGate.ts` -- CREATE: injected gate + seal reader
- `src/plugins/gmail/services/GmailService.ts` -- optional 4th gate arg; gate getValidAccessToken; rewire getMessages/getContacts
- `src/plugins/gmail/handlers/gmailHandlers.ts` -- gate startOAuth; getStatus regression
- `src/plugins/gmail/handlers/handler-services.types.ts` + `src/plugins/gmail/index.ts` -- consentService on adapter; wire gate in onLoad
- `src/electron/initialization/consent-backfill.ts` -- re-export seal key from interlock
- `src/services/kg/privacy/ConsentService.ts` -- findConsentEntity newest-stamp (AC12)
- `src/plugins/core/types.ts` / `integration-services.ts` / `ElectronAdapter.ts` -- ALREADY have non-null consentService (consume only)
- `_bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md` -- amend startOAuth as enforcement point

## Continuity from 62.2 (done)

- Renderer gate + dialog live; `consentGate.ts` deleted
- `PluginContext.consentService` already non-null and host-wired — skip Task 4.1–4.2 create/wire; only consume in Gmail plugin
- `GUARDED_CONSTRUCTORS` already lists ConsentService — add gmail-scoped sweep only
- Mutex comment already refreshed — touch only if stale again

## Tasks & Acceptance

**Execution:**

- [x] `src/services/kg/privacy/consentInterlock.ts` -- create pure interlock + constants + move seal key -- AC1, AC6
- [x] `consent-backfill.ts` -- re-export CONSENT_BACKFILL_SEAL_KEY -- keep importers compiling
- [x] `ConsentService.findConsentEntity` -- drop limit:1; newest stamp; log duplicates -- AC12
- [x] `src/plugins/gmail/services/gmailConsentGate.ts` -- create gate -- AC2-5, AC8, AC10
- [x] `GmailService.ts` -- optional gate ctor; top-of-method check; rewire getMessages/getContacts -- AC2, AC7
- [x] `gmailHandlers.ts` + handler types + `gmail/index.ts` -- startOAuth gate + onLoad wiring -- AC11, AC10
- [x] Epic amendment: startOAuth as third enforcement point -- AC11
- [x] Tests: interlock, gmailConsentGate, GmailService, fetchData, startOAuth, getStatus, composition sweep, consent-revoke-gate AC12, buildElectronContext non-null -- AC1-13
- [x] Run `npm run test:integration` locally for Task 5.5

**Acceptance Criteria:**

- Given sealed store and no gmail grant, when getValidAccessToken called, then CONSENT_REQUIRED and oauth delegate never invoked
- Given unsealed store and no grant, when getValidAccessToken called, then token path proceeds
- Given explicit revocation, when getValidAccessToken called, then CONSENT_REQUIRED regardless of seal
- Given consent read failure, when gated, then CONSENT_UNAVAILABLE not CONSENT_REQUIRED
- Given seal flips false→true with absent consent on one gate instance, when two calls made, then allow then refuse
- Given sealed + no consent, when gmail:startOAuth invoked, then CONSENT_REQUIRED and startOAuthFlow never called
- Given revoked consent, when gmail:getStatus invoked, then connected remains true
- Given duplicate Consent rows with inverted created vs stamp order, when getConsent, then newest stamp identity wins and warning logged

## Spec Change Log

## Review Triage Log

### 2026-09-09 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 4: (high 1, medium 2, low 1)
- defer: 3: (high 1, medium 2)
- reject: 6
- addressed_findings:
  - `[high]` `[patch]` Failed Consent query no longer synthesises absent → CONSENT_REQUIRED; findConsentEntity throws so gate emits CONSENT_UNAVAILABLE
  - `[medium]` `[patch]` Unparseable revoked_at preserved as sentinel when granted (FR30)
  - `[medium]` `[patch]` stampMillis Invalid Date → -Infinity
  - `[low]` `[patch]` ConsentAccessDecision no longer claims UNAVAILABLE from pure interlock
  - `[high]` `[defer]` Calendar OAuth bypass — deferred-work.md
  - `[medium]` `[defer]` completeOAuth/refreshTokens ungated — deferred-work.md
  - `[medium]` `[defer]` Code discard on getMessages/header stream — AC13/62.6

## Auto Run Result

**Status:** done

**Summary:** Main-process Gmail consent gate on `getValidAccessToken` and `gmail:startOAuth`, shared pure interlock, AC12 newest-stamp duplicates, review patches for AC5/FR30.

**Branch:** `feature/story-62-3-gmail-consent-gate` (stacked on 62.2 `21a40abed`)

**Verification:** typecheck:main clean; ConsentService 44 tests; interlock/gate/GmailService consent suites green; consent-revoke-gate 18 integration tests green; lint clean (prior pass).

**Follow-up review recommended:** true (AC5 query-failure patch is security-relevant; worth a second pass).

**Note:** Concurrent epic-64 WIP was stashed as `stash@{0}` / `stash@{1}` — restore on `feature/epic-64-review-patches` when resuming that work.

## Verification

**Skip already-done wiring.** Do not re-add `PluginContext.consentService` or construct a second host instance — ElectronAdapter + integration-services already provide one. Gmail `onLoad` must pass a composed gate into `GmailService`.

**AC12 fixture.** `grantConsent` updates in place — create two Consent entities via `entityService.createEntity` with stamp order opposite created_at DESC, assert chosen `id`.

**Calendar honesty gap.** Document in PR; do not gate Calendar here.

## Verification

**Commands:**

- `npm run typecheck` -- expected: clean
- `npm run lint` -- expected: 0 warnings
- `vitest run --project node tests/unit/services/kg/privacy/consentInterlock.test.ts tests/unit/plugins/gmail/services/gmailConsentGate.test.ts` -- expected: pass
- `vitest run --project node tests/unit/handlers/gmailHandlers.test.ts tests/unit/architecture/composition-root-gate.test.ts` -- expected: pass
- `npm run test:integration -- tests/integration/plugins/consent-revoke-gate.test.ts` -- expected: pass
