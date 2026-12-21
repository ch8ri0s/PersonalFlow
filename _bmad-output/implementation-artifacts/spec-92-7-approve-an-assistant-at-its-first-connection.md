---
title: 'Story 92.7: Approve an assistant at its first connection'
type: 'feature'
created: '2026-12-09'
status: 'done'
baseline_commit: '36aa6288477c4a2617dfd3bffac60f4e4c28c458'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-92-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/src/electron/CLAUDE.md'
final_revision: '791c477e6a36a0a72df063db1ff5b9adac10da6f'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** An assistant set up by hand already gets a disabled pending grant at its first call (71.3), but nothing tells the user while the copyable setup is open. The setup's status stays "Not connected yet". Settings' Enable grants at once, with no approval dialog and no switch handling. "Other assistant" connects as `legacy-unnamed`, which never goes pending, so it can never wait for approval (DW-1030).

**Approach:** Give Other its own closed-set host id, `other-assistant`, through a main-rendered snippet. Broadcast every committed grant change to the renderer. The copyable setup's status then follows its host's grant live. Approve (setup) or Enable on a pending host (Settings) opens `AssistantConnectDialog` in approval mode. Confirming calls a new `kg:settings:approveAssistant`: grant → switch, with no config write.

## Boundaries & Constraints

**Always:**

- Gate order and caches stay as they are (AD-30). Approval goes through `AgentHostGrantService.connectHost` (default grant: read and propose, default redaction). It turns `mcp_enabled` on only through `ensureAgentAccessOn`, which creates no `legacy-unnamed` grant.
- `kg:settings:approveAssistant {host_id}` accepts any `AssistantHostId` except `legacy-unnamed`. It returns `{ consent, access }` codes the way `connectAssistant` does, restores live sessions after a write, and never runs the host-config writer. Add the allowlist, preload, typed client and contract snapshot entries in the same change.
- New event `app:agent-host-grants-changed` (no payload). Main sends it after every committed grant change (`AgentHostGrantService.onChange`), fire and forget. The copyable setup and `AgentHostMatrix` re-read on it.
- Host each setup watches: Other → `other-assistant`; Manual `codex-cli` / `claude-desktop` → that id.
- Status per grant state:
  - `none` → "Not connected yet";
  - `pending` → "Needs your approval" plus an Approve button;
  - `enabled` → "Connected";
  - `revoked` → "Ignored", with a hint to turn it on in "What assistants may do". There is no Approve here: a revoked host is re-enabled in Settings.
- The status line is announced through a polite live region, once per state change, never on a re-read with the same state.
- Approval-mode dialog: title "Approve {name}?", items in order: rights (propose-only wording), the global-switch sentence (switch off), the Codex sentence (`codex-cli`), "not tested" (Other / untested entry). No configuration or skills items. The primary button reads "Approve". Initial focus on Cancel.
- After a confirmed approval, focus goes to the resulting status: the setup's status line, or the host row's state badge in Settings. Both are `tabIndex=-1`.
- Settings: Enable on a `pending` row opens the approval dialog. Ignore stays revoke (71.4). Enable on a `revoked` row stays direct.
- en and fr keys for every new string; stable React keys; `DialogDescription` (AlertDialogDescription) present.

**Never:**

- No writes from the copyable setup except the confirmed approval. Never flip `mcp_enabled` from the setup without that confirmation.
- No change to the generic `mcp_config_json` output (92.6 pinned it) or to `CopyableSnippet`.
- No `privacyClient.grantConsent` + `settingsClient.update` composition in the renderer.
- No Ignore button in the copyable setup; no onboarding route (Epic 93); no revoke cleanup (92.8).

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- |
| Other first call | Setup open; proxy `--host other-assistant` calls | Gate writes a pending row; status changes live to "Needs your approval" + Approve, announced once; Settings lists it pending with Enable / Ignore; the call gets no data | N/A |
| Approve, switch on | Pending; Approve → Approve | Default grant; status "Connected", focused | N/A |
| Approve, switch off | Pending row, `mcp_enabled` off | Dialog carries the global-switch sentence; confirm grants and turns access on | N/A |
| ChatGPT manual | Watched host `codex-cli` | Dialog carries the Codex sentence | N/A |
| Approval fails | `consent.status: 'failed'` or channel rejects | Status stays pending; a "Couldn't approve. Try again." line takes focus | logged at warn |
| Cancel / Esc | Dialog open | Nothing written; focus returns to Approve / Enable | N/A |
| Ignore in Settings | Pending row, Ignore | Host revoked; an open setup shows "Ignored" | N/A |
| Agent access off at first call | `mcp_enabled` off | Gate refuses `MCP_DISABLED` before the grant step: no pending row, status stays "Not connected yet" | DW entry; the assistant relays the refusal (92.10) |

</frozen-after-approval>

## Code Map

- `src/shared/agentSurface/agentSurfaceTypes.ts` -- add `other-assistant` to `ASSISTANT_HOST_IDS` (before `legacy-unnamed`) and `ASSISTANT_HOST_IS_CLOUD` (`true`).
- `src/electron/mcp/assistantHostTable.ts:35` -- the no-row id union gains `other-assistant`; its snapshot test also changes.
- `src/electron/main/agentNotice/firstCallNoticeMessages.ts`, `src/renderer/src/components/suggestions/SuggestionSourceLine.tsx` -- host-id records; tsc lists any others.
- `src/electron/mcp/mcpLaunchConfig.ts` -- reuse `buildMcpClientConfigJson({ host: 'other-assistant', profile: 'full' })`.
- `src/electron/handlers/migrated/settingsHandlers.ts` (`getDatabaseInfo`) + `src/services/kg/settings/SettingsServiceFacade.ts` (`McpLaunchInfo`, `DatabaseInfo`) + `src/renderer/src/ipc/operations/settingsOperations.ts` -- new `mcp_other_snippet` (null while refused, like the others).
- `src/renderer/src/components/assistant/copyableSetupContent.ts` -- Other → `mcp_other_snippet`; export `copyableSetupHostId(entry)`.
- `src/electron/handlers/migrated/assistantConnectHandlers.ts` -- widen `grantHost` / `restoreLiveSessions` to `AssistantHostId`; register `kg:settings:approveAssistant` (grant → `ensureAgentAccessOn`).
- `src/electron/validation/settingsSchemas.ts` -- `approveAssistant` schema (`z.enum(ASSISTANT_HOST_IDS)` minus `legacy-unnamed`).
- Allowlist / preload / typed client / contract snapshot -- follow how 92.5 added `connectAssistant` (grep `connectAssistant` under `src/shared`, `src/electron/preload`, `src/renderer/src/ipc`, `tests`).
- `src/shared/ipcChannelAllowlist.ts` (`AGENT_ACTIVITY_RECORDED_EVENT` pattern) + `src/renderer/src/ipc/events/appEvents.ts` -- `AGENT_HOST_GRANTS_CHANGED_EVENT`.
- NEW `src/electron/main/agentDispatcher/agentHostGrantsBroadcast.ts` -- `broadcastAgentHostGrantsChanged()` (copy `agentActivityBroadcast.ts`).
- `src/electron/main/agentDispatcher/installAgentDispatcher.ts` -- subscribe `privacy.agentHostGrantService.onChange` → broadcast (option `onAgentHostGrantsChanged` for tests). Replace any earlier subscription on re-install.
- `src/renderer/src/components/assistant/AssistantConnectDialog.tsx` -- `mode?: 'connect' | 'approve'` (default `connect`); approve drops two items and uses `onboarding.assistant.approve.*` keys for the title, lede and confirm.
- NEW `src/renderer/src/components/assistant/useHostGrantState.ts` -- reads `privacyClient.listAgentHostGrants()` for one host, re-reads on the event (`useIPCEvent(appEvents, …)`, as in `useAgentActivity.ts`).
- NEW `src/renderer/src/components/assistant/useAssistantApprove.ts` -- reads the switch the way `useAssistantConnect.readSwitchOff` does (export and reuse that helper), then dialog state and the `settingsClient.approveAssistant` call.
- `src/renderer/src/components/assistant/AssistantCopyableSetup.tsx` -- `CopyableSetupStatus` becomes live (watched host, states, Approve, dialog, failure line, announcer). The Other heading uses `name`.
- `src/renderer/src/components/settings/panels/useAssistantGuideView.tsx` -- Other's name = `agentHostLabel('other-assistant')`, so the dialog and heading read "Other assistant".
- `src/renderer/src/components/settings/panels/AgentHostMatrix.tsx` + `.parts.tsx` -- reload on the event. `pending` + Enable → approval dialog → `approveAssistant`, then replace the row (reload) and focus that row's badge (`tabIndex=-1`, ref by host id).
- `src/renderer/src/hooks/privacy/useAgentHostGrants.ts` -- add `approve(hostId)` that goes through `runWrite` with `settingsClient.approveAssistant` and reloads.
- `src/renderer/src/i18n/locales/{en,fr}.json` -- host labels for `other-assistant` (`settings…hostLabels`, `suggestions.agentSource.hosts`), `onboarding.assistant.approve.*`, `onboarding.assistant.copyable.status.*`.
- `_bmad-output/implementation-artifacts/deferred-work.md` -- close DW-1030; log DW-1070 onward.

## Tasks & Acceptance

**Execution:**

- [x] Host id + labels + Other snippet (main → facade → renderer type → mapper) -- DW-1030.
- [x] `approveAssistant` channel, schema, allowlist, preload, client, contract snapshot; handler tests (pending → granted, switch off → turned_on, grant failure → access skipped, `legacy-unnamed` rejected by the schema, writer never called).
- [x] Grants-changed broadcast + install subscription; test that a `notify` sends the event.
- [x] Dialog approve mode + tests (title, items, no configuration or skills items, conditional sentences).
- [x] Live setup status + approve hook + tests: each state, announce once, Approve → dialog → call → focus on status, failure line, Cancel writes nothing, event triggers re-read.
- [x] Matrix: event reload, pending Enable → dialog → `approveAssistant` → focus badge; Ignore → revoke; revoked Enable stays direct.
- [x] i18n en + fr; `deferred-work.md` updates.

**Acceptance Criteria:**

- Given a hand-set-up assistant calling for the first time, when it calls, then it shows pending in Settings with Enable and Ignore and gets no data, and the open setup changes live to "Needs your approval" with Approve, announced once.
- Given Approve or Enable on a pending host, when I confirm the approval-mode dialog, then that host gets the default grant (and agent access is on), and focus goes to the resulting status.
- Given Ignore, when I choose it, then the host is revoked.

## Implementation Notes

- Above the 1600-token guide. The full spec is kept: one user goal across main and renderer, and no human is reachable in this delegated build. Checkpoint 1 is recorded as approved, as in 92.3 to 92.6.

## Spec Change Log

## Review Triage Log

| # | Layer | Finding | Verdict | Route / evidence |
| --- | --- | --- | --- | --- |
| 1 | blind, edge-case | `approveAssistant` grants whatever the state; a dialog left open across an Ignore renews a revoked host, and a `none` host gets an enabled grant | medium | patch: main reads `loadState` and approves only `pending` or `enabled` (`kept`); `revoked`, `none` and an unreadable grant are refused as a failed consent; handler tests per state |
| 2 | blind, edge-case | The approve schema and `ApprovableHostId` accept the label-only `chatgpt-desktop` | low | patch: excluded in the schema, the type and `isApprovableHostId`; schema test updated |
| 3 | blind, edge-case | The failure line stays after the host leaves pending; the dialog stays open across an Ignore | low | patch: `reset()` when the state leaves `pending`; two tests |
| 4 | edge-case | Cancel after Approve unmounted drops focus to the body | low | patch: falls back to the status line (covered by the Ignore-while-open test) |
| 5 | blind | `callApprove` and `approveWrite` duplicate the call, check and logging | low | patch: one exported `requestAssistantApproval` |
| 6 | edge-case | Enable on a pending `legacy-unnamed` row would go to an approval the schema rejects | low | patch: only approvable ids open the dialog; others stay direct (the gate never makes that row pending, so unreachable today) |
| 7 | verification-gap | No panel-level test that approving from the copyable setup makes the hidden panel re-read the switch and grants | medium | patch: `IntegrationsPanel.assistantConnect.test.tsx` case |
| 8 | blind | The matrix's Codex sentence on the "Codex" row reads oddly | low | rejected: the spec says the Codex sentence goes with `codex-cli`, and it is true (approving it lets ChatGPT desktop in too) |
| 9 | blind | The matrix "not tested" applies only to `other-assistant`, not to Goose etc. | low | rejected: the spec scopes "not tested" to Other / untested picker entries; other hosts have no verification data in the matrix |
| 10 | blind | Focus race after a failed approval in the setup | false | Radix closes the dialog and runs `onCloseAutoFocus` synchronously on the Approve click, before the IPC answer, so the failure effect always focuses last; the failure test asserts it |
| 11 | blind | The matrix moves focus to the badge after a failed approval | low | rejected: the badge still reads Pending (the resulting status), and the polite note says the update failed |
| 12 | blind | One approval re-reads the grants several times | low | rejected: local IPC reads of a few rows; coalescing adds state for no visible effect |
| 13 | blind | `named` entries are never watched | false | picker rows come only from `ASSISTANT_HOST_TABLE` (`claude-desktop`, `codex-cli`), so `named` is unreachable (92.6 triage #3) |
| 14 | blind | The grant subscription runs before the build and has no teardown | low | rejected: a broadcast is wanted even if the dispatcher build fails; it is replaced on re-install (tested) and dies with the process |
| 15 | blind | "Other assistant wants to use PersonalFLOW" reads like a product name | low | rejected: it matches the Settings row label the notice sends the user to |
| 16 | blind | `badgeRef(hostId)` is a new callback per render | low | rejected: React re-attaches the same element; no user effect |
| 17 | blind | The handler test's stub never modelled a pending host | low | patch: the stub now has `loadState` with a state option (finding 1) |
| 18 | edge-case | A failed first grant read shows "Not connected yet" | low | rejected: a local IPC read; the next grant event re-reads |
| 19 | edge-case | A host-id change carries over the old state | false | the setup unmounts on Back to the list; one mount shows one entry |
| 20 | edge-case | Grant written but switch failed reads "update failed" in the matrix | low | already logged as DW-1073 |

## Design Notes

- **One shared Other id.** Every hand-set-up "other" tool that pastes this snippet shares `other-assistant` and its grant. Approving one approves any other tool using the same snippet. That is still strictly better than `legacy-unnamed` (no approval at all); per-tool ids are logged as a DW.
- **Broadcast, not the activity event.** Refused calls go through the refusal coalescer, so `app:agent-activity-recorded` can lag. `onChange` fires right after `ensurePendingGrant` commits.
- **AI Agent Access snippet** (`MCPSettingsSection`) still hands out the host-less config (decision A of 71.3: turning access on enables `legacy-unnamed`). It is out of scope and logged as a DW.

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run tests/unit/components/assistant tests/unit/components/settings tests/unit/electron/mcp tests/unit/electron/main/agentDispatcher tests/unit/shared/agentSurface tests/unit/handlers` -- expected: all pass
- the IPC contract snapshot test -- expected: updated only for `approveAssistant` and the event
