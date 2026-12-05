---
title: 'Story 71.6 — Review agent activity in plain language (Agent Activity panel)'
type: 'feature'
created: '2026-11-25'
status: 'done'
baseline_commit: 'fa5427331c7e5f09b5095220e98fc500cda17a69'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-71-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/spec-71-4-revoke-a-single-agent-without-breaking-the-others.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/src/electron/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** 71.2 records every agent call in the audit log, but the only place to read it is the raw Privacy → Audit Log. The user cannot see in plain words what each assistant did or saw, and cannot stop a misbehaving one from where they notice it. The tray's "Agent Activity" entry and the settings link still open the raw log ("until 71.6").

**Approach:** Add an Agent Activity panel:

- agent calls newest first, each as a sentence from translation keys per tool and outcome, with entity names resolved at render time from `entity_ids_returned`;
- filter chips by host and outcome;
- a detail pane, "what did the agent see";
- a header with a weekly local counter;
- an inline "revoke this host" that reuses the 71.4 path.

The tray entry and the settings link open this panel instead of the raw log.

## Boundaries & Constraints

**Always:**

- **Reading.**
  - A new read-only reader returns only `agent_call` rows (`classifyAgentAuditEntry`), filtered by host and outcome on the server, newest first and paged, so a page is never thinned by hello or consent rows.
  - A second reader returns the weekly counter, computed from audit rows and grant state only. No telemetry.
  - Both readers follow the IPC ritual.
  - Raw params, `params_hash` and `describeRecord` text never reach the UI.
- **Sentences.**
  - One i18n key per tool for `succeeded`, using a count from `entity_ids_returned` where it applies ("Claude Code read 12 contacts matching a search").
  - One key per refusal reason ("Codex was refused: this tool is off").
  - One generic `failed` key.
  - A coalesced row says how many calls it stands for.
  - Host names come from the 71.4 host label map. Legacy `before_upgrade` rows read "before upgrade".
- **What the agent saw.**
  - Ids are resolved through the existing batch entity read at render time. Names are never stored.
  - An id that does not come back (deleted, or merged away) shows "no longer exists".
  - Refused and failed calls show "nothing was returned".
- **Weekly counter: the last 7 days.**
  - Questions answered = succeeded read-class calls.
  - Proposals made = succeeded write-class plus propose-only calls. Direct does not exist until 79.2, which must split this count.
  - Plus whether any cloud host is enabled.
- **Revoke.** It uses `useAgentHostGrants`' revoke (→ `kg:privacy:revokeConsent` → `AgentHostGrantService` → ledger `revokeHost`), behind a confirmation. The host's next call fails `CONSENT_REVOKED`. It is offered only for an enabled host.
- **Live refresh.** After the auditor writes a row, main broadcasts an `app:` event and the open panel reloads its first page. A refused call appears within 1 s. No polling.
- **Frontend rules.** en/fr parity, `DialogDescription`, `aria-label` on icon-only buttons, state never shown by colour alone, rows keyed on the audit entry id, new files, and no new `check:components` violation. Chips follow `AuditLogView`'s visual language.
- Leave room for a per-session action (79.1 "Undo this session").

**Decisions:**

- **Placement (Olivier, 2026-11-25).** A new Settings tab, "Agent Activity". The tray entry and the AI Agent Access link deep-link to it. Privacy keeps the raw Audit Log.
- **Cloud hosts (Olivier, 2026-11-25, conservative).** Cloud means every host except `lm-studio` and `anythingllm`. `goose`, `hermes` and `legacy-unnamed` count as cloud because they can use a cloud model.
- **Retention split off (Olivier, 2026-11-25).** It is tracked in deferred-work as the 71.6 retention half.
- **Spec size:** keep whole (Olivier, 2026-11-25), about 2,060 tokens, one PR.

**Never:**

- Retention or cleanup scheduling (split off on 2026-11-25; see deferred-work).
- Undo (79.1), rate limits (71.8), the first-call notice (71.9).
- A change to the audit row shape, the auditor's classification, or the `AuditEventType` union.
- Any write path other than the 71.4 revoke.

## I/O & Edge-Case Matrix

| Scenario       | Input / State                                                                    | Expected Output / Behavior                                      | Error Handling                                             |
| -------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------- |
| List           | 3 calls from 2 hosts, plus hello and consent rows                                | 3 sentences, newest first; hello and consent rows absent        | N/A                                                        |
| Filter         | chip `cursor` + `refused`                                                        | only Cursor's refusals; the paging total matches                | N/A                                                        |
| Coalesced      | summary row `coalesced: 7`, reason `RATE_LIMITED`                                | one sentence naming 7 calls                                     | N/A                                                        |
| Detail         | succeeded call, 3 ids, 1 since deleted                                           | 2 names + "no longer exists"                                    | batch read fails → error text in the pane, list unaffected |
| Refused detail | refused call                                                                     | "nothing was returned"                                          | N/A                                                        |
| Counter        | 5 read successes, 2 write successes, 1 refusal in 7 days; Claude Desktop enabled | 5 questions, 2 proposals, cloud host: yes                       | reader fails → counter hidden, list still shows            |
| Revoke         | enabled host, user confirms                                                      | host revoked; its next call `CONSENT_REVOKED`; others unchanged | refused write → error text, host still enabled             |
| Live           | refusal written while the panel is open                                          | new row within 1 s                                              | N/A                                                        |
| Empty          | no agent calls                                                                   | empty-state text                                                | IPC error → error text with Retry                          |

</frozen-after-approval>

## Code Map

- **Audit vocabulary** (pure, importable from the renderer): `src/shared/agentSurface/agentCallAudit.ts`. It has `AGENT_CALL_OUTCOMES` :23, `AGENT_CALL_REASONS` :40, `AgentCallAuditRecord` :70 and `classifyAgentAuditEntry` :115 (`agent_call | agent_session | before_upgrade | not_agent`). Add the cloud-host map next to `ASSISTANT_HOST_IDS` (`agentSurfaceTypes.ts` :18).
- **Writer** (do not change the row): `src/electron/main/agentDispatcher/agentCallAuditor.ts` `createAgentCallAuditor` :142, which calls `logEvent('data_access', …, {integration:'mcp', metadata_json})` at :169-177. Hook the broadcast here, after the write.
  - Coalesced summaries: `agentLedger/refusalCoalescer.ts` `writeSummary` :193 (`coalesced: n`; `session_id`, `tool` and `params_hash` are null).
- **Service:** `src/services/kg/privacy/AuditLogService.ts`. `getAuditLog` :141 is the pattern; add an agent-activity query (`json_extract` on `metadata_json` for action, host and outcome; paging; default limit 50) and the 7-day counter query. Leave `RETENTION_DAYS` :65 alone.
- **IPC:**
  - `privacyHandlers.ts` `kg:privacy:getAuditLog` :390 is the pattern (`requires`).
  - Schema `featureSchemas.ts` :207 / :382.
  - Update `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap`.
  - Broadcast channel: `src/shared/ipcChannelAllowlist.ts` (:50 / :102, next to `OPEN_AGENT_ACTIVITY_EVENT`).
- **Entity names:** `entityDirectClient.getBatch` (`ipc/clients.ts` :610 → `kg:entity:getBatch`). It returns current entities only, so a missing id means deleted or merged away.
- **Catalog:** `src/mcp/catalog/entries.ts` `AGENT_CATALOG` :460-479 has 18 tools. Read: find-contacts, get-contact, search-graph, query-entities, get-relations, find-path, common-connections, find-duplicates, crm-summary, gap-analysis, get-network. Write: add-contact, update-contact, add-note, record-interaction, link-contacts, remove-relation. Propose-only: propose-contact. The renderer must not import `src/mcp`, so mirror the class map in `src/shared/agentSurface/` with a test pinning parity.
- **Renderer:**
  - Reuse `hooks/privacy/useAgentHostGrants.ts` (revoke, `isHostBusy`, `grants[].state`) and `components/settings/panels/agentHostMatrixLabels.ts` (`agentHostLabel`, `agentToolLabel`).
  - Visual reference: `components/settings/privacy/AuditLogView.tsx`, `AuditLogRow.tsx`, `hooks/privacy/useAuditLog.ts` (offset paging, `PAGE_SIZE=50`).
  - Navigation: `pages/settings/SettingsTabs.tsx`, `pages/settings/settingsNavigation.ts`, `useSettingsNavigateListener.ts`, `hooks/app/useOpenAgentActivity.ts` (retarget it), `MCPSettingsSection.tsx` :276-284 (`agentActivityLink`).
  - Locales: `src/renderer/src/i18n/locales/{en,fr}.json`, new `agentActivity.*` keys.

## Tasks & Acceptance

**Execution:**

- [x] `src/shared/agentSurface/*` -- the tool-class mirror (with a parity test against `AGENT_CATALOG`) and the cloud-host map -- shared by service and renderer.
- [x] `AuditLogService.ts`, `privacyHandlers.ts`, `featureSchemas.ts` -- agent-activity list and weekly-counter readers, with their channels -- server-side filter and paging.
- [x] `agentCallAuditor.ts`, `refusalCoalescer.ts`, `ipcChannelAllowlist.ts`, preload -- post-write `app:` broadcast -- refusals show within 1 s.
- [x] `miscOperations.ts`, new `useAgentActivity` hook, new `AgentActivity*.tsx`, navigation files, locales -- the panel, the detail pane, the counter and inline revoke; tray and link retargeted.
- [x] Tests -- every I/O matrix row (service, handler and renderer); the counter maths; the broadcast after write; en/fr sentence-key parity across every tool and reason; IPC snapshot.

**Acceptance Criteria:**

- Given agent calls of every tool and reason, when the panel renders in en and fr, then each row is a full sentence with no missing key.
- Given the tray's Agent Activity entry, when it is chosen, then the Agent Activity panel opens, not the raw audit log.

## Verification

**Commands:**

- `CI=true npx vitest run tests/unit/services/kg/privacy tests/unit/handlers/privacyHandlers.test.ts tests/unit/renderer tests/unit/electron/main tests/unit/architecture tests/unit/shared` -- expected: green
- `npm run typecheck && npm run lint && npm run check:components && npm run check:circular` -- expected: clean

## Implementation Notes

- **Reader location.** The SQL lives in a new read-only `AgentActivityRepository` (registered in `RepositoryManager`), injected into `AuditLogService` as an optional third constructor argument; headless MCP builds `AuditLogService` without it and never reads activity. `AuditLogService` cannot name `AGENT_CALL_ACTION` (it calls `logEvent`, and `agentAuditWriter.test.ts` forbids both in one file), so the repository binds the action and the vocabulary module gained `isAgentCallEntry` / `parseAgentCallRecord`.
- **Channels.** `kg:privacy:getAgentActivity` (filters `host_id` / `outcome`, paging) and `kg:privacy:getAgentActivityCounter` (requires the grant service; counts from the audit reader, cloud flag from `listGrants`).
- **Broadcast.** Hooked once in the auditor's `write()` after a successful sink write, which covers both call rows and coalesced summaries; `refusalCoalescer.ts` needed no change. Event `app:agent-activity-recorded` (`AGENT_ACTIVITY_RECORDED_EVENT`); the renderer folds bursts into one reload (150 ms).
- **Sentences.** Writes succeed only as proposals until 79.2, so write-tool sentences read "proposed …". Refusals compose a per-reason phrase into one sentence key (coalesced rows use a plural key naming the count).
- **`before_upgrade` rows.** The reader returns `agent_call` rows only (Always rule, I/O "hello and consent rows absent"), so legacy `before_upgrade` rows never reach the panel and no "before upgrade" label is rendered. Open question for the spec owner.
- **Navigation.** `privacyAuditRouterState` was replaced by `agentActivityRouterState`; the "recorded entry" link in AI Agent Access still opens Privacy → Audit Log on that consent row.

## Spec Change Log

## Review Triage Log

Layers: blind hunter (BH), edge-case hunter (EC), verification gap (VG). Review iteration 0.

| #   | Layer  | Finding                                                                                                                | Verdict             | Evidence                                                                                                      | Route                              |
| --- | ------ | ---------------------------------------------------------------------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| 1   | VG     | `ElectronAdapter.test.ts` fails (fake repositoryManager lacks the new getter); bootstrap wiring of the reader untested | high                | reproduced: 7 tests fail with `getAgentActivityRepository is not a function`                                  | patch                              |
| 2   | VG     | Installed dispatcher's `onRecorded` wiring untested                                                                    | medium              | no test reaches `installAgentDispatcher` with the option; deleting the line passes all tests                  | patch                              |
| 3   | BH, EC | 150 ms live-reload throttle allows ~400 reloads/min against the 200/min reader rate limit                              | medium              | `LIVE_RELOAD_DELAY_MS` 150; `privacyHandlers` reader limits 200/min                                           | patch (1000 ms trailing)           |
| 4   | BH, EC | Live reload re-reads the current page; spec and docstrings say the first page                                          | medium              | effect deps include `page`; on page > 0 rows shift and a new refusal never shows                              | patch (live reload on page 0 only) |
| 5   | BH     | Detail pane closes when the selected row leaves the page                                                               | low                 | `selected` derived from current entries                                                                       | patch                              |
| 6   | BH, EC | Weekly counter stale after inline revoke                                                                               | medium              | counter reloads only on live key/retry; revoke writes no agent_call row                                       | patch                              |
| 7   | EC     | New host's first call while open: rows but no chip or revoke                                                           | low                 | host grants loaded once                                                                                       | patch                              |
| 8   | BH     | `reasons.tool_error` / `internal_error` keys unused                                                                    | low                 | failed rows use one generic key per spec                                                                      | patch (delete)                     |
| 9   | BH     | Dates follow OS locale, not app language                                                                               | low                 | `toLocaleString()` without locale                                                                             | patch                              |
| 10  | BH     | Pagination buttons lack `type="button"`                                                                                | low                 | direct correction                                                                                             | patch                              |
| 11  | BH     | `useAgentActivitySeen` has no direct test (batching, name fallback)                                                    | low                 | grep finds no test; "no longer exists" only via panel                                                         | patch                              |
| 12  | BH, EC | Count understated at the 500-id cap                                                                                    | low                 | cap is per call; needs per-tool "+" key variants; rare                                                        | reject (rare, adds keys)           |
| 13  | BH     | 71.6-owned deferred entries left open                                                                                  | false               | pre-existing items, still open and valid; not caused by this change                                           | reject                             |
| 14  | BH     | Full json_extract scans, no index, table never purged                                                                  | medium (unverified) | needs a measurement on a large table                                                                          | defer DW-352                       |
| 15  | BH     | Host chips miss hosts without a grant row                                                                              | false               | 71.3 creates a pending row on first call, so every host with activity has a row (row 7 covers the timing gap) | reject                             |
| 16  | BH     | Eight-tab settings bar crowded                                                                                         | maybe-false         | cosmetic, unverified at narrow widths                                                                         | reject (low)                       |
| 17  | EC     | Host-grant load error hides chips and revoke silently                                                                  | low                 | needs an IPC failure; fix adds an alert branch                                                                | reject                             |
| 18  | EC     | Revoke note can show under another host's call if selection changes mid-write                                          | low                 | needs a click during an in-flight write; fix adds state                                                       | reject                             |
| 19  | EC     | page > 0 empty after reload shows empty state without pagination                                                       | low                 | needs rows to vanish (no retention yet); row 4 stops live reload on later pages                               | reject                             |
| 20  | EC     | Parsed-out rows make pages short and total overstated                                                                  | low                 | needs an audit row with an unknown host id; auditor writes known ids only                                     | reject                             |
| 21  | EC     | `getBatch` 50/min limit when opening many details                                                                      | low                 | >50 detail opens a minute is unlikely                                                                         | reject                             |
| 22  | EC     | Permissive UUID ids fail strict zod in `getBatch`                                                                      | false               | entity ids are app-generated v4 UUIDs                                                                         | reject                             |
| 23  | EC     | Coalesced repeat refusals appear up to 10 s late                                                                       | low                 | by design: the first refusal is written and shown at once; repeats are summarised                             | reject                             |
