---
title: 'Story 92.5: Connect a named assistant in one confirmation'
type: 'feature'
created: '2026-12-08'
status: 'done'
baseline_commit: '4e450d0348a9d11e63c70fa1ef6edfbae8a55aa9'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-92-context.md'
  - '{project-root}/src/electron/CLAUDE.md'
  - '{project-root}/src/renderer/CLAUDE.md'
final_revision: 'e93e46f1ee8299c6fb9e700e6278346bf04eb2e2'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The 92.4 picker lists Claude Desktop and ChatGPT desktop, but a pick only scrolls to the hand-copy snippets. Nothing grants that one assistant access or runs the 92.3 writer, so users still edit config files by hand (FR-L33, AD-30).

**Approach:** Picking a Supported or Not verified entry opens one confirm dialog (connect mode). Confirming calls a new typed IPC, `kg:settings:connectAssistant`. In one call, main writes that host's AD-25 grant through `AgentHostGrantService`, turns `mcp_enabled` on without creating the `legacy-unnamed` grant, then runs 92.3's `registerAssistant`. The guide then shows the result rows.

## Boundaries & Constraints

**Always:**

- Dialog (UX-DR30/41): Radix AlertDialog using the `RevokeHostDialog` primitives, `min(480px,100vw-48px)`. Title "Connect {name}?", primary "Connect", outline Cancel first. `AlertDialogDescription asChild` wraps a lede and an ordered list. The items, in order: rights (read and propose), configuration change, skills added, the global-switch sentence (only while `mcp_enabled` is off), the Codex sentence (ChatGPT only), "not tested" (untested only). Initial focus is on Cancel. Cancel or `Esc` writes nothing and returns focus to the entry's button.
- Grant semantics. A new `AgentHostGrantService.connectHost(hostId)` returns `created | kept | renewed`:
  - `none`, or `pending` → default row (inserted when missing; a pending row is kept as is) plus a granted Consent → `created`.
  - `enabled` → no write and no audit; the row's settings are untouched → `kept`.
  - `revoked` → the row is reset to the enabled-host defaults, then a granted Consent → `renewed`.
  - Any reset or insert happens inside `grantHostConsent`'s `prepare`, so the row and the Consent commit or roll back together. `prepare` re-reads the row and refuses when it no longer matches the branch chosen. It never wraps `runHostGrantWrite`, which would deadlock on the same lock.
  - Every write notifies the listeners, and the handler restores live sessions.
- Switch: `mcp_enabled` is written through the same audited settings write path (`consent_change` audit, ledger notify) with the legacy grant step skipped. Main decides whether the switch is off from the enforced value (`readEnforcedConsent` coercion) and writes only then. The renderer's read is used only to choose the dialog sentence.
- After a connect or Try again, the hidden Settings panel reloads `mcp_enabled` and the host grants. A stale Off switch must not lead to a later write that creates `legacy-unnamed`.
- Order in main: grant → switch → writer. If the grant or the switch fails, the writer does not run. The result is `{ consent: {status, outcome?}, access: {status}, registration: RegisterAssistantResult | null }` with codes only (snake_case).
- Results (UX-DR42/43), rendered with `SetupList`/`SetupRow`:
  - The server row: "Connected", with a restart line when `restart_required` is true.
  - The skills row: "Skills added" with the skills link, Claude's "one step left" (Customize > Skills, code execution on, the ZIP's path), or Failed with "Try again".
  - A failure in consent, access or the server step: one Failed row with the reason and "Try again" (only when retryable). Below it, the "Set up local AI instead" link. No manual steps and no red tint. Announced assertively.
  - Focus goes to the first result title.
- Picking a Connected entry (route `result`) runs `registerAssistant` only, with no dialog and no consent write, and shows the same rows.
- Rewrite `settings.integrations.mcp.consent.description`, `.changesTitle` and `.changesWrite` (en and fr) to the read-and-propose wording (UX-DR70).
- All strings go under `onboarding.assistant.confirm.*` / `onboarding.assistant.result.*` (en and fr). Stable keys.

**Never:** call `enableLegacyOnAgentAccess()` from this path; write consent from the writer or from the renderer; touch the copyable setup (92.6), approval mode (92.7), revoke/removal (92.8) or launch repair (92.9); edit `assistantHostTable.ts`, `mcpLaunchConfig.ts`, `skillPack.ts` or the 92.3 `hostConfig/*` modules.

**Decisions (made by the agent under the delegated build, 2026-12-08):**

- D1. One IPC does consent and the writer, so the writer never runs without the grant (AC order). "Try again" repeats the call, which is idempotent (`kept`, writer `up_to_date`).
- D2. If the writer fails after the grant, the grant stays. Confirming was the consent. The Failed row offers Try again, and 92.8 revoke removes it.
- D3. A pending host (a hand-set-up assistant that already called) keeps its row: same as Settings Enable.
- D4. `restart` is stated only when `restart_required` is true. A re-run that changed nothing has nothing to restart.
- D5. In Settings, the local-AI link switches to the AI Providers tab.

## I/O & Edge-Case Matrix

| Scenario                  | Input / State               | Expected Output / Behavior                                                         | Error Handling         |
| ------------------------- | --------------------------- | ---------------------------------------------------------------------------------- | ---------------------- |
| First connect, switch off | no row, `mcp_enabled` false | default grant `created`, switch on + audited, no `legacy-unnamed` row, writer runs | N/A                    |
| Re-confirm active host    | enabled, custom modes       | `kept`, row byte-identical, no consent audit                                       | N/A                    |
| Revoked host              | revoked, custom modes       | `renewed`, row = defaults, Consent granted, `revoked_at` null                      | N/A                    |
| Switch already on         | `mcp_enabled` true          | no settings write, no global-switch sentence                                       | N/A                    |
| Grant write fails         | service error               | `consent.status:'failed'`, nothing else runs                                       | Failed row + Try again |
| Writer refuses            | CONFIG_MALFORMED            | grant kept, Failed row with the reason and path                                    | Try again (retryable)  |
| Skills fail               | server ok, skills failed    | Connected + Failed skills row                                                      | Try again              |
| Cancel / Esc              | dialog open                 | no IPC, focus on entry                                                             | N/A                    |

</frozen-after-approval>

## Code Map

- `src/services/kg/privacy/AgentHostGrantService.ts` -- add `connectHost`; reuse `loadState`, `insertDefaultRow`, `grantHostConsent({prepare})`, `repository.upsert` (reset), `notify`.
- `tests/unit/architecture/agent-host-grants-single-writer.test.ts` -- add the new named caller of `connectHost` (the connect handler only).
- `src/electron/handlers/migrated/settingsHandlers.ts` -- export the audited write (`writeSettingWithConsentAudit`) with a `createLegacyGrant` option (default true; the guided path passes false).
- NEW `src/electron/handlers/migrated/assistantConnectHandlers.ts` -- `kg:settings:connectAssistant` (factory, Zod, rate limit 10/min). It uses `resolveAssistantRegistrationEnv` from 92.3's `assistantRegistrationHandlers.ts`, `registerAssistant` (lazy import), and `restoreHost` from `../../main/agentLedger`. Register it in `registerHandlers.ts` (+ test). Widen `settings-services.types.ts` `agentHostGrantService` Pick with `connectHost`.
- `src/electron/validation/settingsSchemas.ts` -- `connectAssistant` = the `registerAssistant` shape (`REGISTRABLE_HOST_IDS`).
- `src/renderer/src/ipc/operations/settingsOperations.ts` -- `AssistantConnectResult` + `connectAssistant`; update the IPC contract snapshot.
- `src/renderer/src/components/assistant/` -- `AssistantPicker`: optional `entryStates` passed to `ChoiceRow` state, plus a forwarded handle `focusEntry(id)`. `AssistantGuide`: passes them through, with an optional `children` slot replacing the picker. NEW `AssistantConnectDialog.tsx`, `AssistantConnectResults.tsx`, `useAssistantConnect.ts` (state machine: idle → confirming → connecting → result; reads `mcp_enabled` with `settingsClient.get`), `assistantConnectResult.ts` (pure: IPC result → rows and reason keys).
- `src/renderer/src/components/settings/panels/useAssistantGuideView.tsx` -- route `confirm` → dialog, `result` → registerAssistant; `copyableSetup` keeps D1 (snippets).
- `src/renderer/src/components/settings/panels/AgentSkillView.tsx` -- `AgentSkillDialog` for the skills link.
- `src/renderer/src/i18n/locales/{en,fr}.json` -- keys above.

## Tasks & Acceptance

**Execution:**

- [x] Service `connectHost` + node tests on a real DB: the four states, defaults reset, no `legacy-unnamed`, audit counts, listener notify.
- [x] Settings write option + connect handler + schema + registration + types + snapshot + handler tests (order, short-circuits, switch skip, legacy never called, writer env).
- [x] Picker/guide hooks; dialog, results, hook, pure mapper; Settings wiring.
- [x] i18n en/fr, including the UX-DR70 rewrite.
- [x] Tests: `assistantConnectResult.test.ts` (every server/skills code → row), `AssistantConnectDialog.test.tsx` (item order and conditions, focus on Cancel, Esc/Cancel no IPC + focus return, DialogDescription), `useAssistantGuideView`/flow test (confirm → in progress → results focus; result route no dialog; Try again).

**Acceptance Criteria:**

- Given a confirm, when it finishes, then `agent_host_grants` has exactly the host's row (no `legacy-unnamed`), and `enableLegacyOnAgentAccess` was never called.
- Given any connect call, when it runs, then the writer runs only after a successful grant and switch.

## Implementation Notes

- Spec about 2100 tokens, above the 1600 guide. The full spec was kept: one cohesive user goal across layers, and no human is reachable in this delegated build (checkpoint recorded as approved and continued, as 92.3/92.4 did).

## Spec Change Log

## Review Triage Log

| #   | Layer                              | Finding                                                                                                                   | Verdict | Route / evidence                                                                                                                                                                                                                                                                   |
| --- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | blind, edge-case, verification-gap | `prepareConnect` checks row existence only, not the Consent state its docstring claims                                    | low     | patch: the realistic race (ledger `ensurePendingGrant` inserting a row) is caught by `insertDefaultRow`'s false return; a concurrent revoke or enable needs Settings open beside the guide, which replaces the panel. Docstring narrowed to what is checked; race test added (VG3) |
| 2   | blind                              | Re-connecting a revoked host resets the user's tighter redaction                                                          | false   | the AC requires "a fresh grant with default settings"; the grant write is audited `grant`                                                                                                                                                                                          |
| 3   | blind                              | `globalSwitch` says "for {name} only", but `mcp_enabled` also re-activates every host with an enabled grant               | medium  | patch: reworded (en and fr) to say assistants approved earlier come back too                                                                                                                                                                                                       |
| 4   | blind                              | A thrown `registerAssistant` loses the consent/access codes                                                               | low     | rejected: the writer returns codes for every known failure; a throw shows the generic Failed row with Try again, and the idempotent retry repeats the call                                                                                                                         |
| 5   | blind                              | A switch failure leaves an enabled grant the copy does not mention                                                        | low     | rejected: the same reasoning as D2 (the confirmation was the consent); the host is refused until the switch is on                                                                                                                                                                  |
| 6   | blind, edge-case                   | The results view has no way back to the list; `reset` is unused; picker statuses stale after a connect                    | medium  | patch: "Back to the list" action calls `reset`; picker grants reload after each settle                                                                                                                                                                                             |
| 7   | blind, edge-case                   | Back, or an Other/Manual pick, during a connect closes the guide and drops the outcome; double picks race the switch read | medium  | patch: picks ignored while a pick or connect is pending; Back disabled while connecting                                                                                                                                                                                            |
| 8   | blind, edge-case                   | A Connected entry with `mcp_enabled` off shows "Connected" while every call is refused                                    | medium  | patch: the result route reads the switch first; when off it opens the confirm dialog instead of register-only                                                                                                                                                                      |
| 9   | blind                              | Audit cannot link the switch write to the connect                                                                         | low     | rejected: the grant's own `grant` audit names the host; the switch row is the same as a manual toggle by design                                                                                                                                                                    |
| 10  | blind                              | Enabled-host default row written twice (`insertDefaultRow`, revoked reset)                                                | low     | patch: one shared defaults builder                                                                                                                                                                                                                                                 |
| 11  | blind                              | Renderer copy of the connect result type, plus a cast in `runCall`                                                        | medium  | defer: same pattern as DW-900 (no shared main/renderer result types); recorded with it                                                                                                                                                                                             |
| 12  | blind                              | "Set up local AI" leaves focus on a hidden button                                                                         | low     | patch: focus moves to the AI Providers tab after the switch                                                                                                                                                                                                                        |
| 13  | blind                              | The connect dialog says less than today's consent (delete/end relationships off, revoke any time)                         | medium  | patch: the rights item adds both (EXPERIENCE note i)                                                                                                                                                                                                                               |
| 14  | edge-case                          | Two concurrent connects: the second reports consent failed                                                                | low     | rejected: one connect at a time from the UI (row 7 guard); Try again then returns `kept`                                                                                                                                                                                           |
| 15  | edge-case                          | State updates after unmount                                                                                               | low     | rejected: React 18 ignores them; Back is disabled while connecting (row 7)                                                                                                                                                                                                         |
| 16  | verification-gap                   | Try again on a failed register-only (Connected) run is untested                                                           | medium  | patch: test asserts a second `registerAssistant` and no `connectAssistant`                                                                                                                                                                                                         |
| 17  | verification-gap                   | "not tested" sentence never reached through the real guide                                                                | medium  | patch: panel test with a `not-verified` row                                                                                                                                                                                                                                        |
| 18  | verification-gap                   | `prepareConnect`'s refuse-and-roll-back has no test                                                                       | medium  | patch: test with `insertPending` returning false after the state read                                                                                                                                                                                                              |

## Verification

**Commands:**

- `npm run typecheck && npm run lint && node scripts/validate-ipc-contracts.cjs` -- no errors
- `npx vitest run tests/unit/components/assistant tests/unit/handlers tests/unit/architecture/agent-host-grants-single-writer.test.ts tests/unit/architecture/ipc-contract-integrity.test.ts` plus the node-db service test -- green
