---
title: '62.4 Apple Contacts access requires consent'
type: 'feature'
created: '2026-09-10'
status: 'done'
review_loop_iteration: 1
followup_review_recommended: true
baseline_revision: '63193fae1b8d5b5eb4cf13fcc8347f7ab1d4e34f'
final_revision: '3da87031f255372bf081fc5dccdb67aebf011a85'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/62-4-apple-contacts-access-requires-consent.md'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-62-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-62-3-gmail-data-access-requires-consent.md'
warnings: ['oversized']
---

<intent-contract>

## Intent

**Problem:** `appleConsentGate` ships fail-open: absent or unreadable consent allows Apple Contacts reads/writes. After the seal and Gmail interlock land, Apple still treats missing consent as permission.

**Approach:** Invert the gate onto 62.3's shared `classifyConsentAccess` + seal reader. Rename boolean APIs to decision returns with `CONSENT_REQUIRED` / `CONSENT_UNAVAILABLE`. Thread codes through ServiceResult entrypoints; log-only at `runEngineOnce`. Leave WriteBackTap and syncToApple shape alone.

## Boundaries & Constraints

**Always:**

- Route through `consentInterlock` — no local four-branch copy under apple-contacts
- Import `CONSENT_REQUIRED_CODE` / `CONSENT_UNAVAILABLE_CODE` / `CONSENT_BACKFILL_SEAL_KEY` from interlock (not string literals, not electron/)
- Rename `isPrivacyConsentRevoked` → `checkMacContactsConsent` returning ConsentDecision
- Fail closed on unreadable consent OR seal (`success === false` → UNAVAILABLE)
- Seal present + absent → refuse; seal absent + absent → allow
- Write-back evaluates `writeBackEnabled` before consent (AC6 row 4)
- Key-switching settings fixtures (seal ≠ writeBackEnabled)
- Invert seven listed assertions — never delete those inversions
- Widen composition sweep to `src/plugins/**` for `new ConsentService(`

**Block If:**

- 62.3 interlock missing on this branch (AC0) — satisfied at baseline `63193fae1`

**Never:**

- Gate AppleWriteBackTap with consent
- Add writeBackEnabled to syncToApple
- Widen interlock return type to include UNAVAILABLE
- Surfacing/UI/i18n (62.6)
- Re-add ConsentService constructor DI (already done)
- Add ConsentService to GUARDED_CONSTRUCTORS globally

## I/O & Edge-Case Matrix

| Scenario                          | Input / State              | Expected                                     | Error Handling        |
| --------------------------------- | -------------------------- | -------------------------------------------- | --------------------- |
| Sealed + absent                   | seal true, no consent      | CONSENT_REQUIRED at syncFromApple / engine   | —                     |
| Unsealed + absent                 | seal false                 | allow                                        | —                     |
| Explicit revoke                   | granted false + revoked_at | CONSENT_REQUIRED both seal branches          | —                     |
| Unreadable consent/seal           | success false              | CONSENT_UNAVAILABLE                          | never map to REQUIRED |
| Write-back granted+enabled        | both true                  | proceeds                                     | —                     |
| Write-back granted+disabled       | writeBack false            | 'Write-back is not enabled', no consent code | —                     |
| Write-back sealed-absent+enabled  | consent refuse, WB true    | CONSENT_REQUIRED                             | —                     |
| Write-back sealed-absent+disabled | WB first                   | 'Write-back is not enabled'                  | —                     |
| Seal flip mid-session             | absent; seal false→true    | allow then refuse                            | same instance         |
| Engine refuse                     | sealed absent              | {success:false}, code logged                 | no ServiceResult      |

</intent-contract>

## Code Map

- `src/plugins/apple-contacts/services/appleConsentGate.ts` -- invert to evaluateMacContactsConsent
- `src/services/kg/privacy/consentInterlock.ts` -- REUSE (62.3)
- `src/plugins/gmail/services/gmailConsentGate.ts` -- template for fail-closed wrapper
- `src/plugins/apple-contacts/services/AppleContactsSyncService.ts` -- checkMacContactsConsent + codes
- `src/plugins/apple-contacts/services/AppleContactsWriteBack.ts` -- dep rename + codes
- `src/plugins/apple-contacts/index.ts` -- runEngineOnce log code
- `tests/unit/architecture/composition-root-gate.test.ts` -- widen plugins/\*\* sweep
- `_bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md` -- amend (a)–(e)

## Continuity / Drift from 62.3

- Interlock + codes + seal key already exist — consume only
- `PluginContext.consentService` + Apple onLoad injection already done — skip constructor DI
- `new ConsentService(` already in GUARDED_CONSTRUCTORS; privacyHandlers injects — widen plugins sweep only
- Still invert gate policy and seven tests; repair harnesses with key-switching fixtures

## Tasks & Acceptance

**Execution:**

- [x] `appleConsentGate.ts` -- evaluateMacContactsConsent + rewrite docs + UNAVAILABLE message -- AC1,2,11
- [x] `AppleContactsSyncService.ts` -- checkMacContactsConsent + codes on syncFrom/ToApple -- AC2,3
- [x] `AppleContactsWriteBack.ts` -- rename dep + codes; preserve writeBack-first -- AC6
- [x] `index.ts` runEngineOnce -- log code, return {success:false} -- AC3,4
- [x] Invert/extend unit tests (gate, syncService, writeBack, plugin) -- AC1,4,5,8,13
- [x] Key-switching fixtures + repair harnesses Task 5.4–5.5 -- AC11
- [x] Integration consent-revoke-gate AC4/AC6/AC7 -- AC6,7,9
- [x] Widen plugins/\*\* ConsentService sweep + AC7 writeBack static sweep -- AC7,14
- [x] Epic amendments (a)–(e) on top of 62.3 text -- AC3,6,7,14
- [x] Run integration tests locally

**Acceptance Criteria:**

- Given sealed store and no mac_contacts grant, when syncFromApple or runEngineOnce, then refuse (REQUIRED / logged)
- Given unsealed store and no grant, when syncFromApple, then allow
- Given explicit revocation, when any gated entrypoint, then CONSENT_REQUIRED regardless of seal
- Given unreadable consent or seal, when gated, then CONSENT_UNAVAILABLE
- Given write-back four-combination table, when processWriteBackQueue/syncContactToApple, then exact error/code per AC6
- Given seal flips false→true with absent consent on one instance, when two syncFromApple calls, then allow then refuse
- Given AppleWriteBackTap, when KG edit with revoked consent, then local source_records only; engine path still gated

## Spec Change Log

- 2026-09-10 — Implemented fail-closed Apple gate via shared interlock; seven assertions inverted; epic amendments (a)–(e) + FR32b.
- 2026-09-10 — Review patch: stale fail-open prose in `consentInterlock` / `gmailConsentGate`; FR coverage map FR32 wording; revoke-gate comment rename.

## Review Triage Log

- **patch_now:** Stale `isConsentRevoked` / Apple fail-open comments; epic FR map FR32 claiming full satisfaction; revoke-gate test comment naming deleted API.
- **patch_later:** AutoSyncWriteBackDrain drops `code`; never-granted uses REVOKED message; Gmail seal I/O still fail-open; seal TOCTOU + mid-batch privacy recheck; FR32 engine leak / getStatus / ConflictDetection / syncToApple misname (already deferred).
- **reject:** Mid-batch OS-style privacy recheck as in-scope AC — gate-once-per-call matches Gmail; engine FR32 already amendment (d).
- **decision_needed:** None for merge of 62.4; FR32 engine story still needed before Epic 62 release claim.

## Design Notes

**Import `CONSENT_*_CODE` names** from interlock — story prose uses bare identifiers.

**Skip AC14 constructor deletion** — already injected. Still assert plugins/\*\* sweep and missing-settings → UNAVAILABLE if optional settings path exists.

**Engine FR32 leak** — document in epic amend; do not gate AppleSyncConnector here.

## Verification

**Commands:**

- `npm run typecheck` -- expected: clean
- `npm run lint` -- expected: 0 warnings
- `vitest run --project node tests/unit/plugins/apple-contacts/` -- expected: pass
- `vitest run --project node-db-isolated tests/integration/plugins/consent-revoke-gate.test.ts` -- expected: pass
