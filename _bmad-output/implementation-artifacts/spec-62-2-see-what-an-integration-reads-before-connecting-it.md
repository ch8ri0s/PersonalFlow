---
title: '62.2 See what an integration reads before connecting it'
type: 'feature'
created: '2026-09-09'
status: 'done'
review_loop_iteration: 0
followup_review_recommended: false
baseline_revision: 'ba3be6c96e063949fab642a949f5a4157dd72e85'
final_revision: ''
context:
  - '{project-root}/_bmad-output/implementation-artifacts/62-2-see-what-an-integration-reads-before-connecting-it.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/src/electron/CLAUDE.md'
warnings: ['oversized']
---

<intent-contract>

## Intent

**Problem:** Gmail and Mac Contacts connect without showing what data PersonalFLOW reads. Users cannot give informed consent or decline without connecting. No decline audit trail exists.

**Approach:** Add a consent disclosure dialog gated at connect call sites via `useConsentGatedConnect`. Grant writes `granted: true` before connect; decline writes audit-only via new `kg:privacy:declineConsent`. Success confirmation correlates to this flow's grant via a pending marker on `gmail:oauth:completed` / macContacts invoke completion.

## Boundaries & Constraints

**Always:**

- Gate only `gmail` and `macContacts` at call sites (IntegrationsPanel, GmailOnboarding, useGmailStatus, GmailSyncPanel)
- Fresh `privacyClient.hasConsent` at click — never mount-time cache
- Single renderer grant writer: `useConsentGatedConnect` → `useConsent().grantConsent`
- Manifest from `useIntegrationManifest`; render via restored `IntegrationDataAccess`
- All strings via i18n keys in en.json + fr.json
- DialogDescription + aria-labels on icon buttons
- Assert decline via persisted AuditLog rows, not `getConsentHistory`

**Block If:**

- App cannot add `kg:privacy:declineConsent` (two tests must update: privacyHandlers channel list + IPC contract snapshot)

**Never:**

- Gate inside `connectIntegration` only (misses 4 direct `gmail:startOAuth` paths)
- Key FR38 confirmation off `gmail:startOAuth` invoke resolution
- Re-mount `IntegrationDataAccess` in PrivacySettingsPanel
- Touch strict gates (62.3/62.4), IntegrationDetailDialog consent row (62.5/62.6)
- Keep `consentGate.ts`

## I/O & Edge-Case Matrix

| Scenario               | Input / State              | Expected Output / Behavior                               | Error Handling                                             |
| ---------------------- | -------------------------- | -------------------------------------------------------- | ---------------------------------------------------------- |
| Already granted        | hasConsent true            | Connect runs, no dialog                                  | —                                                          |
| Absent / false consent | Connect click              | Dialog opens with manifest                               | —                                                          |
| Allow                  | User clicks Allow          | grantConsent then connect                                | Grant fail: dialog stays open, no connect, no panel banner |
| Decline                | User clicks Cancel/Decline | declineConsent audit, no Consent entity, no connect      | —                                                          |
| Gmail abandoned OAuth  | Allow then close browser   | Consent granted, no confirmation; reconnect skips dialog | —                                                          |
| Gmail reauth           | handleGmailReauth          | No dialog; no consent confirmation on oauth:completed    | —                                                          |
| macContacts connect    | Allow + permission granted | Confirmation after invoke resolves                       | Same marker guard as Gmail                                 |

</intent-contract>

## Code Map

- `src/renderer/src/utils/integrationServiceMapping.ts` -- shared `serviceIdToIntegrationType`
- `src/renderer/src/hooks/privacy/useConsentGatedConnect.ts` -- gate hook + pending-grant marker
- `src/renderer/src/components/settings/privacy/IntegrationConsentDialog.tsx` -- disclosure dialog
- `src/renderer/src/components/settings/privacy/IntegrationDataAccess.tsx` -- restored manifest UI
- `src/services/kg/privacy/ConsentService.ts` -- `recordDecline` public method
- `src/electron/handlers/migrated/privacyHandlers.ts` -- declineConsent handler
- `src/electron/validation/featureSchemas.ts` -- declineConsent Zod schema
- `src/renderer/src/ipc/operations/miscOperations.ts` -- PrivacyOperations.declineConsent
- `src/renderer/src/components/settings/panels/IntegrationsPanel.tsx` -- wire gate
- `src/renderer/src/pages/onboarding/GmailOnboarding.tsx` -- wire gate (AC13)
- `src/renderer/src/hooks/app/useIntegrationStatus.ts` -- guarded oauth:completed confirmation
- `src/renderer/src/components/ContactIntelligence/hooks/useGmailStatus.ts` -- wire gate
- `src/renderer/src/components/AIAssistant/GmailSyncPanel.tsx` -- wire gate

## Tasks & Acceptance

**Execution:**

- [x] `src/renderer/src/utils/integrationServiceMapping.ts` -- export serviceIdToIntegrationType -- shared mapping
- [x] `src/renderer/src/components/settings/privacy/IntegrationDataAccess.tsx` -- restore from 0e8eb9ad5^ -- manifest rendering
- [x] `src/renderer/src/components/settings/privacy/IntegrationConsentDialog.tsx` -- create dialog -- AC2-4,10,12
- [x] `src/renderer/src/hooks/privacy/useConsentGatedConnect.ts` -- create hook -- AC1,5,6,8,9
- [x] `src/services/kg/privacy/ConsentService.ts` -- add recordDecline -- AC7
- [x] `src/electron/validation/featureSchemas.ts` + `privacyHandlers.ts` + `miscOperations.ts` -- decline IPC -- AC7
- [x] Wire gate: IntegrationsPanel, GmailOnboarding, useGmailStatus, GmailSyncPanel -- AC13
- [x] `useIntegrationStatus.ts` -- guarded confirmation on oauth:completed -- AC8,9
- [x] `src/renderer/src/utils/consentGate.ts` -- delete -- AC14
- [x] i18n en.json + fr.json -- consent dialog keys -- AC3,4,10
- [x] Tests: IntegrationDataAccess, dialog, gate, decline backend, NFR4 sweep, IPC snapshot -- AC1-14

**Acceptance Criteria:**

- Given no granted consent for gmail/macContacts, when Connect clicked, then disclosure dialog opens before any connect channel
- Given user clicks Allow, when grant succeeds, then connect runs and confirmation fires only after OAuth/permission completes with pending marker set
- Given user declines, when dialog closes, then audit decline row exists and no Consent entity was created
- Given grant fails, when error shown, then dialog stays open and connect never invoked
- Given abandoned Gmail OAuth after Allow, when Connect clicked again, then no dialog and no prior confirmation was shown

## Spec Change Log

## Review Triage Log

### 2026-09-09 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 0
- defer: 1: (low 1)
- reject: 0
- addressed_findings:
  - none

## Verification

**Commands:**

- `npm run typecheck` -- expected: clean
- `npm run lint` -- expected: 0 warnings
- `vitest run --project happy-dom tests/unit/components/settings/privacy/` -- expected: all pass
- `vitest run --project node tests/unit/handlers/privacyHandlers.test.ts tests/unit/services/kg/ConsentService.test.ts` -- expected: all pass
- `vitest run --project node tests/unit/architecture/locale-parity.test.ts` -- expected: pass
