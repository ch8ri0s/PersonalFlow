---
title: 'Story 69.9 — fix PR #965 review findings (AI Agent Access panel)'
type: 'bugfix'
created: '2026-10-16'
status: 'review'
baseline_commit: '87fc4b8627948ebc6aed82535ab9ce27e8f5d45b'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-69-context.md'
---

> **Recovered 2026-10-24.** First written as `spec-69-9-ai-agent-access-review-fixes.md` on commit `91f66a557`, which was pushed to the PR #965 branch just before that PR merged and so never reached `dev`. Recovered by cherry-pick and renamed to the tracker key so it is Story 69.9's artifact in `sprint-status.yaml` (status `review` until the recovery PR merges). Its deferred-work entry, first numbered DW-217, is now DW-288.

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** PR #965 (branch `fix/e2e-modal-button-state-narrowing`, head `87fc4b8627948ebc6aed82535ab9ce27e8f5d45b`) ships an AI Agent Access panel whose copy promises behaviour the MCP server does not have (`MCP_DISABLED` on next call, no email/phone/notes), deletes the only UI for still-enforced `mcp_allow_*` keys, audits consent on only one of four write channels, has a broken audit deep-link, and its "pinning" tests pin copies of themselves. 41 review findings: `scratchpad/pr965-review-findings.json` (session scratchpad).

**Approach:** Make every panel claim true or remove it, close the audit gaps on all settings writers, fix navigation so the link lands on the audit entry, and replace self-referential tests with tests that read the shipped locale files and real MCP tool output. Commit on top of the PR branch, worked in worktree `../pr965-fixes` (the shared `pr954-verify` tree is in use by another agent).

**Decisions (2026-10-16, Olivier):**

- **D1 Visibility — truthful copy now.** Consent dialog and demystifier list what assistants actually receive today (incl. email addresses; phone numbers and notes via `get-contact`); sample built from real `mapEntityToContact` output. The FR-12 "never email/phone/notes" promise moves to Story 72.4: amend the 69.9 AC in `epic-69-one-command-surface.md` and add a `deferred-work.md` entry.
- **D2 Disable — per-call check.** Every MCP tool checks `mcp_enabled` per call (single wrap at the `registerTool` hook) and returns an `isError` result whose JSON carries code `MCP_DISABLED`; read failure fails closed. Story 70.6 later carries it to the dispatcher.
- **D3 Toggles — restore interim.** The read/write/delete toggles return inside the panel as "What assistants may do" until 71.4 replaces them; the consent dialog states write is on by default. Amend the 69.9 AC note accordingly.
- **D4 Scope — keep full spec**, all 41 findings on PR #965 (~2,570 tokens accepted).

## Boundaries & Constraints

**Always:** backend snake_case / renderer camelCase; every string via `useTranslation()` with en/fr parity; `DialogDescription` on dialogs; status text in an `aria-live` region; no new `check:components` violation; audit write failure never blocks the setting write.

**Never:** build Story 69.3's catalog, 70.6's ledger/`notify`, 71.4's per-host matrix or 71.6's Activity view; add a new IPC channel; transform keys in `settingsClient` (it is deliberately untransformed — `src/renderer/src/ipc/clients.ts:386`); rename `MCPSettingsSection` (user-invisible churn).

## I/O & Edge-Case Matrix

| Scenario                                    | Input / State                                                                             | Expected                                                                                               | Error Handling                                         |
| ------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| Audit on change                             | `mcp_*` written via update / bulk / batchUpdate / set / delete, value differs from stored | one `consent_change` row, metadata `{key, previous, next}`; id returned where the channel returns data | audit failure → setting kept, id `null`, `logger.warn` |
| No-op save                                  | same coerced value re-sent                                                                | no audit row; `audit_entry_id: null` and panel shows plain confirmation                                | —                                                      |
| String/object value                         | `"false"`, `{value:false}`                                                                | recorded as disabled (coerced like `coerceConsentValue`)                                               | —                                                      |
| Write fails                                 | `success:false` or throw                                                                  | switch unchanged, translated error in status region                                                    | —                                                      |
| Double confirm                              | Confirm clicked twice                                                                     | exactly one update call                                                                                | —                                                      |
| Audit link from Integrations, search active | click link                                                                                | search cleared, Privacy tab, audit section open, entry row highlighted if on page 1                    | entry not on page → section open, no highlight         |

</frozen-after-approval>

## Code Map

- `src/electron/handlers/migrated/settingsHandlers.ts` -- `auditMcpConsentChange` (:59) truthiness bug, no previous-value check; `kg:settings:update` single (:180-199) and bulk (:200-235) audit; `batchUpdate` (:241), `delete` (:266), `set` (:449) unaudited. Reuse `getSharedAuditLogService`.
- `src/mcp/consent.ts` -- `readMcpEnabled` (:91, throws on failure — fail closed), `coerceConsentValue` (:71, unexported), `checkGate` (:173), `CONSENT_DEFAULTS` (:37 write=true).
- `src/mcp/server.ts:138-172` -- boot gate; `installAuditLogging` wraps `registerTool` before plugins register (D2 hook).
- `src/mcp/utils.ts` -- `errorResponse` (:21), `baseContact`/`mapEntityToContact` (:37/:67) = real `find-contacts` shape.
- `src/mcp/skill/SKILL.template.md:34-48` -- points agents at Settings → AI Agent Access toggles; regen `npm run mcp:skill:gen`; `skillSync.test.ts` guards drift.
- `src/renderer/src/components/settings/panels/MCPSettingsSection.tsx` -- `applyMcpEnabled` (:102) silent failure, bogus revert (:140), disable branch ignores null audit (:135); `confirmEnable` (:159) no re-entry guard; status `<p>` (:251) no `aria-live`.
- `.../MCPSettingsSection.parts.tsx` -- `SETTINGS_NAVIGATE_EVENT`/`navigateToPrivacyAudit` (:25-33, no entry id); consent lists (:35-52); "mcp.json"/server-path labels (:236-257).
- `.../agentAccessDemystifierFixture.ts` -- invented shape; request uses `tool` not MCP `name`.
- `git show dev:src/renderer/src/components/settings/panels/MCPPermissionToggles.tsx` (+ its deleted test) -- restore source for D3.
- `src/renderer/src/pages/settings/useSettingsNavigateListener.ts`, `index.tsx`, `SettingsTabs.tsx:139`, `useSettingsLogic.ts:361-366` (search effect re-switches tab; exposed `setActiveTab` is already `handleTabChange`, :487) -- `TabsContent` unmounts inactive tabs (`src/renderer/src/ui/Tabs.tsx:133`), so Privacy's own listener never hears the event.
- `PrivacySettingsPanel.tsx`, `privacy/AuditLogView.tsx`, `privacy/AuditLogRow.tsx:48` -- accept initial section / highlighted entry id.
- `src/renderer/src/ipc/operations/settingsOperations.ts:54-67` -- `void` in union.
- Tests: `tests/unit/handlers/settingsHandlers.test.ts` (`mockLogEvent` :15), `tests/unit/renderer/components/settings/panels/MCPSettingsSection.test.tsx`, `tests/unit/mcp/consent.test.ts` (hand-rolled `makeSettingsService`), `tests/setup/i18n-setup.ts:645-708`; real-locale pattern in `tests/unit/components/settings/privacy/IntegrationConsentRow.test.tsx`.

## Tasks & Acceptance

**Execution:**

- [x] `src/electron/handlers/migrated/settingsHandlers.ts` -- one `writeSettingWithConsentAudit` path used by update (single+bulk), batchUpdate, set, delete; read previous value, audit only on coerced change, metadata `{key, previous, next}` -- audit parity + no false rows
- [x] `src/mcp/consent.ts` + `src/mcp/server.ts` + `src/mcp/utils.ts` -- (D2) per-call `mcp_enabled` check on every tool, typed `MCP_DISABLED` error helper -- makes disable copy true
- [x] `src/mcp/skill/SKILL.template.md` -- point to the panel that exists; regenerate -- no dangling pointer
- [x] `MCPPermissionToggles.tsx` restored + wired (D3) -- enforced keys stay reachable
- [x] `agentAccessDemystifierFixture.ts` + consent lists + en/fr -- (D1) truthful receives/never lists, MCP `tools/call` request shape, response = real `mapEntityToContact` shape
- [x] `MCPSettingsSection.tsx` -- error status on failure, no bogus revert, disable-path audit-failed copy, confirm re-entry guard, `role="status" aria-live="polite"`, human label (time) instead of raw UUID
- [x] navigation (`pages/settings/settingsNavigation.ts` new home for event; listener clears search, sets tab + pending section/entry; Privacy/AuditLogView consume via props) -- link lands on entry
- [x] `.parts.tsx` + en/fr -- plain labels outside `<pre>` ("Configuration for Claude Code"); "MCP"/"mcp.json" only inside snippets
- [x] `settingsOperations.ts` -- drop `void`, keep snake_case `audit_entry_id`; amend epic 69.9 AC wording `auditEntryId` → `audit_entry_id`
- [x] tests -- see Acceptance; `toMatchInlineSnapshot`; trim `i18n-setup.ts` copy drift

**Acceptance Criteria:**

- Given en.json and fr.json, when the test reads them directly, then `settings.integrations.mcp.dataFlowSentence` equals the exact AC strings in both.
- Given a seeded entity through real `mapEntityToContact`, then the demystifier response's contact keys equal the real output keys (fails on drift).
- Given `logEvent` resolves `{success:false}` or no id, when an `mcp_*` key changes on any channel, then the setting is saved and `audit_entry_id` is `null`.
- Given `mcp_enabled` turned off while the server runs (D2), when any tool is called, then it returns `isError` with code `MCP_DISABLED`.
- Given the Settings page on Integrations with an active search, when the audit link is clicked, then Privacy → Audit Log is open and the entry row is marked `aria-current`.
- Given the panel, then no text outside `<pre>`/`<code>` contains "MCP" except the literal `MCP_DISABLED`.

## Implementation Notes

- **Working tree:** all edits, commands and tests run in `/Users/olivier/Projects/PersonalFlow_worktrees/pr965-fixes` (branch `fix/e2e-modal-button-state-narrowing`). Never edit `/Users/olivier/Projects/PersonalFlow_worktrees/pr954-verify` — another agent owns it. `npm ci` was started there at 12:40; if `node_modules` is incomplete, write code first and run checks once it is present. Do not commit or push; the orchestrator commits.

## Spec Change Log

## Review Triage Log

Pass 1 (2026-10-16) — layers: blind-hunter (BH), edge-case-hunter (ECH), verification-gap (VG).

| #              | Finding                                                                                                                                   | Verdict                    | Evidence                                                                                                                                                                   | Route  |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| BH1/ECH1       | MCP_DISABLED refusals audited as "succeeded"                                                                                              | medium                     | `src/mcp/audit.ts:201` sets outcome only from a thrown error; the gate returns an `isError` result                                                                         | patch  |
| VG1            | `installMcpEnabledGate` wiring in `server.ts` main() untested                                                                             | medium                     | pre-verified: no test runs main(); deleting/moving the line stays green                                                                                                    | patch  |
| VG2            | Leaving Privacy clears the deep-link target — untested                                                                                    | low                        | pre-verified: deleting the second effect keeps both nav tests green                                                                                                        | patch  |
| BH5/ECH3/VG-o2 | Bulk update: unchanged mcp_* key wraps result, `null` ambiguous                                                                           | low                        | `audits` holds `unchanged` outcomes, so `audits.size===0` never fires; direct fix: drop unchanged from bulk map                                                            | patch  |
| BH8            | Consent copy under-states reads: `get-network`/`get-relations` return relationships without opening a contact; search returns note titles | low                        | `mapEntitySummary` (`utils.ts:100`) returns non-contact names; direct copy fix                                                                                             | patch  |
| BH7/VG3        | Drift test checks mapper, not the `find-contacts` envelope                                                                                | medium (unverified impact) | pre-verified; envelope today is `{contacts,total}` (`findContacts.ts:66`) and matches; natural home is 69.3 catalog rebuild                                                | defer  |
| BH2/ECH8       | Highlighted entry may be off-page/filtered                                                                                                | false                      | panel remounts per visit so `useAuditLog` filters reset to `{}` and page 0; service sorts newest first (`AuditLogService.ts:160`), so the just-recorded entry is on page 1 | reject |
| BH12           | Prompts not gated                                                                                                                         | false                      | prompts in `src/mcp/plugins/*/prompts/` use no services — static templates, no data                                                                                        | reject |
| BH9            | SKILL version not bumped                                                                                                                  | false                      | `version` is the app version rendered by the generator by design                                                                                                           | reject |
| VG-o1          | Stale `.snap` file left                                                                                                                   | false                      | no `__snapshots__` dir exists under `tests/unit/renderer/components/settings/panels/`                                                                                      | reject |
| ECH2           | `user_id` write vs global gate read                                                                                                       | low                        | no caller sends `user_id` with mcp_* keys; fix adds branches                                                                                                               | reject |
| ECH4           | batchUpdate duplicate mcp_* key                                                                                                           | low                        | no caller; fix adds dedupe/schema rule                                                                                                                                     | reject |
| ECH5           | Read/write race skews previous                                                                                                            | low                        | needs concurrent writer to the same key within ms; fix needs tx/mutex                                                                                                      | reject |
| BH4/ECH6       | Toggle click before load resolves                                                                                                         | low                        | local IPC load is near-instant; fix adds load-gate state                                                                                                                   | reject |
| ECH7           | Toggle load failure shows defaults silently                                                                                               | low                        | `getSetting` failure while app runs is rare; fix adds error state                                                                                                          | reject |
| BH3            | Toggles don't surface audit outcome                                                                                                       | low                        | AC scopes audit copy to `mcp_enabled`; audit failure rare; fix adds branches                                                                                               | reject |
| BH6            | `SettingUpdateData` union collapses; duplicate status type                                                                                | low                        | developer-only, panel parses defensively; no diverging caller                                                                                                              | reject |
| BH10           | Renderer keeps own coerce/defaults copies                                                                                                 | low                        | restored from dev unchanged; renderer may not import services                                                                                                              | reject |
| BH11/ECH10     | Confirmation time from renderer clock                                                                                                     | low                        | differs from the row by milliseconds; cosmetic                                                                                                                             | reject |
| ECH9           | batchUpdate/delete don't return audit ids                                                                                                 | low                        | no renderer caller writes mcp_* via those channels; fix adds surface                                                                                                       | reject |

## Verification

**Commands:**

- `npm run typecheck && npm run lint` -- expected: clean
- `npx vitest run tests/unit/handlers/settingsHandlers.test.ts tests/unit/renderer/components/settings tests/unit/mcp tests/unit/architecture/locale-parity.test.ts tests/unit/components/settings` -- expected: pass
- `npm run check:components && npm run check:circular` -- expected: no new violation
- `npm run mcp:skill:gen && git diff --exit-code src/mcp/skill` after commit -- expected: no drift
