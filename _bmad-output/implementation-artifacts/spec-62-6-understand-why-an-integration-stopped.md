---
title: '62.6 Understand why an integration stopped'
type: 'feature'
created: '2026-09-10'
status: 'done'
review_loop_iteration: 1
followup_review_recommended: true
baseline_revision: '9576f5bc56f48f5e0f4d1e06b0691b315dd56e0a'
final_revision: 'ff25d5be9a6817959e42d4c85a2ae3bed663fbd1'
context:
  - '{project-root}/_bmad-output/implementation-artifacts/62-6-understand-why-an-integration-stopped.md'
  - '{project-root}/_bmad-output/implementation-artifacts/epic-62-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-62-5-withdraw-consent-without-disconnecting.md'
warnings: ['oversized', 'multiple-goals']
---

<intent-contract>

## Intent

**Problem:** When Gmail/Mac Contacts stop due to withdrawn or unreadable consent, the Integrations UI still looks merely “connected” or fails generically — users hunt for a broken connection. Audit Log filters for consent events are decorative because `event_type`/`integration` are not allowlisted.

**Approach:** Add `consentBlocked` to status; render connected+blocked on the Integrations card with a sibling affordance into the detail consent row; preserve `CONSENT_*` codes through seven Gmail token callers (and distinguish header-stream refuse from null); allowlist audit filters; surface backfill ≥3 failures in Diagnostics.

## Boundaries & Constraints

**Always:**

- Import `CONSENT_REQUIRED_CODE` / `CONSENT_UNAVAILABLE_CODE` from `consentInterlock` — no string literals
- Derive `consentBlocked` from `useConsent()` records (granted false + revokedAt, or sealed-absent if already exposed — prefer revoked/required states that match gates); never via `error` or `OAUTH_REAUTH_REQUIRED`
- Mount/test `IntegrationCard` for AC1/AC4 — not toasts alone
- Affordance **sibling** of `ConnectedIntegrationButton` root `<button>` — never nested interactive
- Enumerate all **seven** token sites by name in one AC6 test; three failure shapes
- Prefer smallest header-stream change that leaves `plugins/core/types.ts` untouched
- Shape B: throw coded error (or ServiceResult) that preserves `code` through catch flatteners
- AC7: allowlist both keys; node-db proves getConsentHistory + getAuditLog list + total
- en+fr parity; text (not colour-only) blocked label; check:components delta identical
- Epic FR36 amendment: seven call sites / five modules / three shapes

**Block If:**

- 62.2–62.5 symbols missing on tip (dialog, interlock, Apple gate, IntegrationConsentRow)

**Never:**

- Unify LinkedIn lowercase `consent_required` HTTP code with CONSENT\_\*
- Pretend Apple engine run carries a consent code
- Gate Calendar OAuth
- Use dead `IntegrationStatus.error` / `consentLine` as the blocked slot
- Nest affordance inside ConnectedIntegrationButton
- Expand exportAuditLog tests
- Surfacing FR38 connect confirmation (62.2)

## I/O & Edge-Case Matrix

| Scenario                | Input / State                | Expected                                                                         | Error Handling                     |
| ----------------------- | ---------------------------- | -------------------------------------------------------------------------------- | ---------------------------------- |
| Connected + revoked     | consent record revoked       | card: connected + consentBlocked + message + affordance                          | no notConnectedTo                  |
| Connected + OK          | granted true                 | no consent copy/affordance                                                       | —                                  |
| UNAVAILABLE vs REQUIRED | two messages                 | pairwise distinct from each other and connectionFailed/notConnectedTo            | read en.json values                |
| Affordance              | click Manage consent         | opens detail → consent row for that integration; grant → loadAllStatuses refresh | no nested button                   |
| Header stream refuse    | gmail emitHeaders + REQUIRED | distinguishable refusal (not silent null)                                        | not required on Integrations card  |
| Token site B/C          | gate returns code            | code preserved to ServiceResult/IPC                                              | not generic token message alone    |
| Audit filter            | seeded multi-type logs       | history + getAuditLog + total filtered                                           | removing allowlist keys fails test |
| Backfill failures ≥3    | diagnostics setting          | panel entry present; count 0 → absent                                            | i18n                               |

</intent-contract>

## Code Map

- `src/services/kg/privacy/consentInterlock.ts` -- REUSE code constants
- `src/services/kg/query/EntityQueryBuilder.ts` -- allowlist event_type, integration
- `src/services/kg/privacy/ConsentService.ts` / `AuditLogService.ts` -- consumers (tests)
- `src/renderer/src/components/settings/types.ts` -- consentBlocked?: boolean
- `src/renderer/src/hooks/app/useIntegrationStatus.ts` -- populate from useConsent
- `src/renderer/src/components/settings/panels/IntegrationCard.tsx` -- ConnectedIntegrationButton + sibling affordance
- `src/plugins/gmail/index.ts` + `GmailHeaderEnvelopeStream.ts` -- refuse ≠ null
- `GmailScanService` / `GmailScanAdapter` / `GmailService` getMessages/getContacts / `gmailDataHandlers` -- preserve code
- `AutoSyncWriteBackDrain.ts` -- optional log code (diagnostic only; say in PR)
- `DiagnosticsPanel` + settings for backfill failure count (62.1 key)
- i18n en.json / fr.json
- Epic FR36 amendment

## Continuity / Drift from 62.5

- `useConsent` camelCase fixed — safe to derive consentBlocked
- `IntegrationConsentRow` exists under detail dialog — affordance opens detail for that service
- Apple: derive blocked from consent record only (AC5 preferred: node-db getConsent + renderer mapping)

## Tasks & Acceptance

**Execution:**

- [x] EntityQueryBuilder allowlist + node-db AC7 + annotate ConsentService/AuditLogService unit suites -- AC7
- [x] IntegrationStatus.consentBlocked + useIntegrationStatus from useConsent -- AC4,5
- [x] IntegrationCard ConnectedIntegrationButton dual signals + sibling affordance -- AC1,3,9
- [x] i18n REQUIRED/UNAVAILABLE/affordance/diagnostics keys en+fr -- AC2,8,11
- [x] Preserve codes at seven Gmail sites + header-stream behaviour change -- AC6
- [x] DiagnosticsPanel backfill ≥3 entry -- AC11
- [x] Unit/integration tests per AC1–7,9–11; check:components delta -- AC10
- [x] Epic FR36 amendment (a) -- Task 4.5

**Acceptance Criteria:**

- Given connected+consentBlocked fixture, when IntegrationCard mounts, then connected and consent messages both in textContent; no notConnectedTo; affordance named and not nested in root button
- Given four en.json message values, when compared, then pairwise distinct
- Given affordance then grant, when statuses reload, then consentBlocked clears without restart
- Given seven named token sites, when consent refuse, then each distinguishes CONSENT\_\* from generic failure; header stream not silent null
- Given audit seed with distractors, when filtered, then history + getAuditLog + total match filtered set
- Given diagnostics count 3 vs 0, when panel mounts, then entry present vs absent

### Review Findings

- [x] [Review][Patch] Derive the renderer’s consent-block reason from persisted consent records plus the backfill seal and consent-read errors — selected decision: represent sealed+absent as `CONSENT_REQUIRED` and failed consent reads as `CONSENT_UNAVAILABLE`, without waiting for an operation refusal. [`src/renderer/src/hooks/app/useIntegrationStatus.ts:77`]
- [x] [Review][Patch] Replace the name-only/mirrored seven-site test with assertions that exercise each production caller and fail if any caller drops the code. [`tests/unit/plugins/gmail/gmail-consent-code-preservation.test.ts:24`]
- [x] [Review][Patch] Preserve `ConsentGatedError.code` in Gmail scan progress instead of reducing the asynchronous failure to `error_message`. [`src/plugins/gmail/services/GmailScanService.ts:210`]
- [x] [Review][Patch] Teach `GmailScanAdapter.classifyError` and its orchestration boundary to distinguish consent refusal from generic fatal errors. [`src/plugins/gmail/scanning/GmailScanAdapter.ts:215`]
- [x] [Review][Patch] Make Diagnostics refresh reread the backfill count independently of the LinkedIn diagnostics snapshot, and reject malformed numeric-prefix values such as `3broken`. [`src/renderer/src/components/settings/panels/DiagnosticsPanel.tsx:258`]
- [x] [Review][Patch] Make “Manage consent” target/focus the selected integration’s `IntegrationConsentRow`, rather than only opening the generic detail dialog. [`src/renderer/src/components/settings/panels/IntegrationCard.tsx:270`]
- [x] [Review][Patch] Correct the diagnostic copy: a failed backfill does not make all activation gates fail open; explicit revocations and successfully backfilled records remain enforced. [`src/renderer/src/i18n/locales/en.json:1386`]
- [x] [Review][Patch] Add an integration-level test proving grant refresh clears the card’s blocked state without remounting. [`src/renderer/src/hooks/app/useIntegrationStatus.ts:212`]
- [x] [Review][Patch] Import `CONSENT_REQUIRED_CODE` in the header-stream test instead of duplicating the forbidden string literal. [`tests/unit/plugins/gmail/GmailHeaderEnvelopeStream.test.ts:85`]
- [x] [Review][Defer] Make seal creation and failure-count reset recover atomically; a reset failure after sealing leaves a permanent warning because future launches return early — deferred, pre-existing. [`src/electron/initialization/consent-backfill.ts:95`]

## Spec Change Log

- 2026-09-10 — Review patch: revokedAt-any blocks card (interlock parity); ConnectedIntegrationButton aria-label includes blocked; runGmail absorbs ConsentGatedError so calendar continues.

## Review Triage Log

### 2026-09-10 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 3: (high 2, medium 1, low 0)
- defer: 5: (high 1, medium 4, low 0)
- reject: 2
- addressed_findings:
  - `[high]` `[patch]` granted+revokedAt / revokedAt stamp → consentBlocked
  - `[high]` `[patch]` header-stream ConsentGatedError → INTERNAL_ERROR / calendar abort
  - `[medium]` `[patch]` aria-label hid blocked badge from AT on primary control

## Design Notes

**Affordance decision:** sibling control beside `ConnectedIntegrationButton` that calls existing `onViewDetails(service)` (opens detail containing `IntegrationConsentRow`). Do not nest inside the connected button.

**Shape B decision:** introduce a small `ConsentGatedError` (or reuse if exists) with `.code`, thrown from requireAccessToken / getMessages / getContacts; catch blocks copy `error.code` onto ServiceResult when present.

**Header stream:** widen `getAccessToken` return to `string | null | { refused: true; code: string }` locally on stream deps, or throw from iterate — leave `IEmailHeaderEmittingPlugin` untouched if possible.

**AC5:** prefer (i) node-db revoke mac_contacts + renderer mapping test.

**Drop AutoSyncWriteBackDrain from required scope** unless cheap — log `code` only if touching the file; no AC requires user surfacing.

## Verification

**Commands:**

- `npm run typecheck` -- clean
- `npx vitest run --project happy-dom` IntegrationCard / useIntegrationStatus / Diagnostics related -- pass
- `npx vitest run --project node-db` (or isolated) audit allowlist + Apple consentBlocked derivation -- pass
- `npx vitest run --project node` Gmail code-preservation / seven-site audit -- pass
- `npm run check:components` -- no new violations
