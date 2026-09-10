---
title: '62.5 Withdraw consent without disconnecting'
type: 'feature'
created: '2026-09-10'
status: 'done'
review_loop_iteration: 1
followup_review_recommended: true
baseline_revision: 'bfe6be1e96634f7420ce3c4aec38936f44c87e6e'
final_revision: '650afb3d2b18532a92dd89c762336f92203e2f22'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/62-5-withdraw-consent-without-disconnecting.md'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-62-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-62-4-apple-contacts-access-requires-consent.md'
warnings: ['oversized']
---

<intent-contract>

## Intent

**Problem:** Users cannot withdraw Gmail/Mac Contacts consent from Settings without disconnecting. The consent row never renders because `useConsent` double-transforms camelCase IPC data back through snake_case keys, so every record looks absent.

**Approach:** Fix `useConsent` to consume camelCase payloads; ship `IntegrationConsentRow` (three states: revoke / review-and-allow) wired into `IntegrationDetailDialog`; reuse presentational `IntegrationConsentDialog` with grant-only `onAllow`; confirm revoke with retention copy; prove revoke≠disconnect and re-grant clears stamp in `node-db`.

## Boundaries & Constraints

**Always:**

- Delete `transformConsent`; never flip `privacyClient.transformToCamelCase`
- Row owns `useConsent()`; remove dialog's separate `useConsent` instance
- Prop type `IntegrationType` from `useConsent` (3-member union) — render row only when mapping hits
- Review-and-allow → `IntegrationConsentDialog` + `grantConsent` only — never `useConsentGatedConnect` / never `markPendingConsentGrant`
- Revoke → `revokeConsent` only — never `onDisconnect` / never `gmail:disconnect`
- Revoke `AlertDialog` + `AlertDialogDescription`; three FR39 clauses; no forbidden verbs on imported data
- New strings in en.json **and** fr.json; text (not colour-only) state label; busy disables both controls
- NFR4 sweeps: activation-scoped literal + `privacyClient.grantConsent` callers; feature writers OUT
- Append integration blocks beside 62.4; do not fold/reorder 62.4 describes
- Epic amendments (a)–(c) only on top of 62.3/62.4 text

**Block If:**

- `IntegrationConsentDialog` missing (62.2) or Gmail interlock missing (62.3) — both present on this branch tip

**Never:**

- Gate changes (62.3/62.4); consent-state surfacing on Integrations card (62.6)
- Provenance/`source` badge; invent settings-level export; use `useConsentGatedConnect` for re-grant
- Widen `IntegrationType` to ConsentService's six keys
- File-level `granted: true`+`integration_type` sweep without comment-strip / per-literal predicate

## I/O & Edge-Case Matrix

| Scenario       | Input / State                   | Expected                                                            | Error Handling                              |
| -------------- | ------------------------------- | ------------------------------------------------------------------- | ------------------------------------------- |
| Granted        | granted true                    | date + Revoke                                                       | busy disables                               |
| Revoked        | granted false + revokedAt       | revoked date + Review and allow                                     | never "Consent Granted"                     |
| Absent         | granted false, revokedAt null   | not granted + Review and allow                                      | —                                           |
| Review→Allow   | dialog allow                    | grantConsent only; pending marker unset; no OAuth/permission invoke | dialog error surface                        |
| Decline        | dialog cancel                   | no Consent write; decline audit via 62.2 path                       | —                                           |
| Revoke confirm | AlertDialog confirm             | revokeConsent; onDisconnect never                                   | —                                           |
| Re-grant stamp | grant→revoke→grant              | getConsent: granted true, revoked_at null                           | assert via getConsent not raw toMatchObject |
| Retention      | Contacts seeded then revoke     | still is_current=1, properties unchanged                            | —                                           |
| Gmail AC10     | revoke then getValidAccessToken | CONSENT_REQUIRED; oauth not called                                  | re-grant resumes                            |
| Apple AC10     | revoke then syncFromApple       | refuse (post-62.4 coded shape)                                      | re-grant proceeds                           |

</intent-contract>

## Code Map

- `src/renderer/src/hooks/useConsent.ts` -- delete transformConsent; consume camelCase
- `src/renderer/src/components/settings/privacy/IntegrationConsentRow.tsx` -- NEW row
- `src/renderer/src/components/settings/privacy/IntegrationConsentDialog.tsx` -- REUSE presentational (onAllow/onCancel)
- `src/renderer/src/hooks/privacy/pendingConsentGrant.ts` -- assert unset via consumePendingConsentGrant
- `src/renderer/src/components/settings/panels/IntegrationDetailDialog.tsx` -- replace consent line; remove own useConsent
- `src/renderer/src/components/settings/panels/integrationServiceMapping.ts` -- Record<string, IntegrationType>
- `src/renderer/src/i18n/locales/en.json` + `fr.json` -- revoke/row keys
- `src/services/kg/query/EntityQueryBuilder.ts` -- six feature paths comment
- `tests/unit/architecture/consent-single-writer.test.ts` -- extend AC9(a)(b) or sibling
- `tests/integration/plugins/consent-revoke-gate.test.ts` -- AC5/AC10 append after 62.3 AC12
- `_bmad-output/planning-artifacts/epics/epic-62-consent-on-activation.md` -- amend (a)–(c)
- `src/renderer/CLAUDE.md` -- check:components CI claim correction

## Continuity / Drift from 62.2–62.4

- Dialog already prop-driven (`onAllow`/`onCancel`) — no decoupling needed
- `consentGate.ts` already deleted; `consent-single-writer` already pins `privacyClient.grantConsent` → `useConsent` only — extend expected grantConsent( callers to include IntegrationConsentRow via import+mention proxy OR drop third set
- Apple gate is post-62.4: AC10 Mac asserts coded refusal, not deleted `isConsentRevoked`
- Seal must be present for post-62.4 Mac re-grant leg

## Tasks & Acceptance

**Execution:**

- [x] `useConsent.ts` -- delete transformConsent; cast camelCase IntegrationConsent[] -- AC1
- [x] `IntegrationConsentRow.tsx` -- three states, busy, AlertDialog revoke, open IntegrationConsentDialog grant-only -- AC1–4,6,7
- [x] `IntegrationDetailDialog.tsx` + mapping -- wire row; remove parent useConsent -- AC1,8
- [x] en.json + fr.json -- row/revoke keys; forbidden-verb review -- AC4,6
- [x] Unit tests: IntegrationConsentRow + rewrite DetailDialog consent cases + useConsent real-hook test -- AC1,2,4,8
- [x] Architecture sweeps AC9(a)(b); EntityQueryBuilder comment; epic + CLAUDE.md amend -- AC7,9
- [x] consent-revoke-gate AC5/AC9(c)/AC10 append; run integration locally -- AC5,10
- [x] check:components delta identical -- AC7

**Acceptance Criteria:**

- Given snake_case IPC fixture through privacyClient, when useConsent loads, then integrationType/revokedAt populated
- Given granted/revoked/absent fixtures, when row renders, then Revoke / Review-and-allow / not-granted as AC1 table
- Given Review-and-allow → Allow, when grant succeeds, then grantConsent only; consumePendingConsentGrant false; no startOAuth/requestPermission
- Given Revoke confirm, when complete, then revokeConsent; onDisconnect never; no gmail:disconnect
- Given en.json revoke body keys, when read in test, then three FR39 clauses and no forbidden verbs
- Given grant→revoke→re-grant in node-db, when getConsent, then granted true and revoked_at null; contacts retained
- Given revoke then Gmail getValidAccessToken / Apple syncFromApple, when gated, then refuse; re-grant resumes
- Given activation grant sweeps, when run, then only ConsentService.writeGrant literals + expected callers

## Spec Change Log

- 2026-09-10 — Review patch: interlock-parity deriveState; gate row to gmail/macContacts; loading/error surfaces; busy-locked revoke dialog; source default restored; DetailDialog onDisconnect + linkedin negative tests.

## Review Triage Log

### 2026-09-10 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 5: (high 2, medium 3, low 0)
- defer: 4: (high 1, medium 3, low 0)
- reject: 4
- addressed_findings:
  - `[high]` `[patch]` deriveState treats granted+revokedAt as granted → fail-closed revoked
  - `[high]` `[patch]` LinkedIn detail showed Epic 62 row → gate via isConsentGatedService
  - `[medium]` `[patch]` loading flash / loadError ignored; revoke dialog closable while busy; source default dropped
  - `[medium]` `[patch]` AC3 onDisconnect vacuous in row-only test → DetailDialog prop assertion
  - `[low]` `[patch]` expect(true) insurance → documented comment

## Design Notes

**Reuse LinkedInCaptureConsentRow** layout (badge text + busy + disclosure). Place revoke AlertDialog in the row file (own-file AC7).

**AC9(b) third set:** prefer import+mention proxy `{ useConsentGatedConnect.ts, IntegrationConsentRow.tsx }` labeled as proxy in test comment — never `useConsent().grantConsent` string sweep.

**AC9(c):** six writers — `createConsentEntity` (gmailOAuth), `grantExtensionCaptureConsent`, `createDmaConsentEntity`, LinkedInService.createConsentEntity, OpikService.createConsentEntity, GdprConsentService via UserServiceHelpers.recordConsent.

## Verification

**Commands:**

- `npm run typecheck` -- expected: clean
- `npx vitest run --project happy-dom tests/unit/components/settings/privacy/IntegrationConsentRow.test.tsx tests/unit/components/settings/panels/IntegrationDetailDialog.test.tsx` -- expected: pass
- `npx vitest run --project node tests/unit/architecture/consent-single-writer.test.ts` -- expected: pass
- `npx vitest run --project node-db-isolated tests/integration/plugins/consent-revoke-gate.test.ts` -- expected: pass
- `npm run check:components` -- expected: no new violations vs pre-capture
