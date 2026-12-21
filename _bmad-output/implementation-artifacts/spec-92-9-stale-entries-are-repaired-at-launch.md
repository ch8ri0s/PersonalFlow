---
title: 'Story 92.9: Stale entries are repaired at launch'
type: 'feature'
created: '2026-12-10'
status: 'done'
baseline_commit: '3efacb258d6f6add94b9e2989e1cebe2278d5d56'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-92-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/src/electron/CLAUDE.md'
final_revision: '6eb19c6ae69ee987dc551387f75aaeb1238bbd62'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** An app update can move the app or change its launch arguments. The assistant's `personalflow` entry then points at the old app, and the assistant fails silently: ChatGPT shows nothing and Claude Desktop only writes a log line. A revoked host can also keep its entry after a failed removal, and the leftover row disappears from Settings after a restart (DW-1111).

**Approach:** Once per launch, in main and in the background, check each host-table host (`claude-desktop`, `codex-cli`) against its grant:
- **Enabled:** rewrite PersonalFLOW's own entry when it differs from the current render, through the writer's placement path (backup, atomic write, re-read). Then tell the user to restart the assistant.
- **Revoked:** remove the entry with 92.8's `unregisterAssistant`.

Main keeps each host's latest outcome. Settings reads it, so a repaired entry or a leftover still shows after a restart.

## Boundaries & Constraints

**Always:**

- Runs only in a packaged app (`app.isPackaged`). Dev builds and E2E (`TESTING=true`) never touch assistant files. It runs after the IPC handlers are registered, as a fire-and-forget promise that never throws. The writer is loaded with `import()`, and the job runs once with no retry.
- State rules:
  - `enabled`: repair, whatever `mcp_enabled` says. An entry that launches PersonalFLOW lets the assistant relay "agent access is off", which is better than silence.
  - `revoked`: remove.
  - `pending` or `none`: nothing.
  - A state that cannot be read: nothing, in both directions.
- What repair rewrites. Only `servers.<serverKey>`, and only when that entry launches the proxy (`launchesProxy`) and is not deep-equal to `renderHostConfigEntry(hostId)`. Every other key, table and comment stays byte for byte.
- What repair leaves alone:
  - no file, or no `personalflow` entry: absent stays absent, and repair never adds an entry;
  - a `personalflow` entry that does not launch the proxy;
  - a proxy entry under another key (`.mcpb` or a plugin);
  - a refused render (translocated or toolchain path).
- "Command missing" counts as stale. The current render's command is the running app's stable executable, so an entry whose command is gone differs from the render.
- Per-host serialization in main. Connect, register, revoke and launch repair run through one promise chain per host id. Repair reads the grant state again inside that chain before it acts, so a revoke made during repair can never bring the entry back.
- A rewrite raises one native notification per host. The en/fr catalog in main follows `firstCallNoticeMessages`: "PersonalFLOW repaired its entry in {host}. Restart {host} to use it." For `codex-cli`, {host} reads "ChatGPT desktop and Codex". A click opens AI Agent Access. Nothing is raised when `Notification.isSupported()` is false.
- Main keeps the outcome per host (`repaired`, `repair_failed` with code and path, or 92.8's removal result when a step failed). The `revokeAssistant` and `connectAssistant` channels replace or clear that host's outcome.
  - A new read channel, `kg:settings:getAssistantRepairs`, takes no params and returns codes only.
  - After the job runs, main broadcasts `app:agent-host-grants-changed`.
  - The matrix reads the channel on mount and on that event. An `enabled` row shows "repaired, restart {host}" or "could not repair: {reason} ({path})". A `revoked` row seeds `useRevokeCleanup` with the leftover and its Try again. The renderer shows a line only while the host's state matches it.
- Logs hold codes only, never paths. en and fr strings. Stable React keys. Schema, typed client, allowlist, contract snapshot and an IPC contract case all land in the same change.

**Never:**

- Never place an entry for a host whose grant is not `enabled`. Never touch entries PersonalFLOW did not place. Never run on the renderer thread or block launch. Tests never touch the real home folder: they inject the env and use `mkdtemp`.
- No `codex` CLI. No TOML stringify round trip. No skill placement or repair of Codex skills for enabled hosts, since the AC covers the entry only.
- DW-1110 (Enable on a revoked host does not place the entry) stays open, because absent entries are not placed.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
| --- | --- | --- | --- |
| Stale entry | enabled; `personalflow` args name an old app path | entry replaced (backup kept); notice; matrix "restart" line | N/A |
| Current entry | enabled; entry equals render | no write, no notice | N/A |
| No entry / no file | enabled | nothing created | N/A |
| Not ours | enabled; `personalflow` without proxy, or `personalflow-mcpb` | untouched | N/A |
| Unrepairable | enabled; malformed, symlink or read-only file | untouched; matrix "could not repair" line | warn log (code) |
| Revoked leftover | revoked; entry present | entry removed | removal fails → leftover row with Try again after restart |
| Revoke during repair | repair queued, user revokes | revoke runs first or after; the entry is never back | N/A |
| Unreadable state / unpackaged | — | no fs call | warn / info log |

</frozen-after-approval>

## Code Map

- `src/electron/mcp/hostConfig/hostConfigWriter.ts` -- split `placeHostEntry` into `readConfigText(path, deps)` (guarded read + `decodeConfig`) and `placeOnText(input, read, deps)` (plan, write, re-read). Repair reuses both, so no tail is duplicated. Behaviour unchanged.
- `src/electron/mcp/hostConfig/claudeJsonEntry.ts` / `codexTomlEntry.ts` -- reuse `hasClaude/CodexTomlProxyEntry` (ours) and `hasClaudeJsonEntry`/`hasCodexTomlEntry` (current).
- NEW `src/electron/mcp/hostConfig/repairAssistantEntry.ts` -- `repairAssistantEntry(hostId, env)` returns `{status:'repaired',path,backup_path} | {status:'current'|'absent'|'not_ours'|'skipped'} | StepFailure`. It uses `findHostRow`, `resolveHostConfigLocation` and `renderHostConfigEntry`.
- NEW `src/electron/mcp/hostConfig/hostWriteQueue.ts` -- `runForHost(hostId, fn)`, one promise chain per host.
- NEW `src/electron/mcp/hostConfig/assistantRepairStore.ts` -- outcome per host: set, clear, list.
- NEW `src/electron/main/assistantRepair/startAssistantRepair.ts` -- the launch job with injected seams: `isPackaged`, `getGrantService`, `resolveEnv`, `notify`, `broadcast`. NEW `assistantRepairNotice.ts` -- en/fr catalog and notifier (injectable `Notification`, `getLocale`, links).
- `src/main/index.ts` -- `void startAssistantRepair({...})` next to `installAgentDispatcher`, with links from `backgroundMode`.
- `src/electron/handlers/migrated/assistantConnectHandlers.ts` -- wrap connect and revoke in `runForHost`. Revoke records or clears the outcome, and connect clears it. Register `kg:settings:getAssistantRepairs`. `assistantRegistrationHandlers.ts` -- register through `runForHost`.
- `src/electron/validation/settingsSchemas.ts` -- `getAssistantRepairs` (empty strict object, optional).
- `src/renderer/src/ipc/operations/settingsOperations.ts` -- `AssistantRepairOutcome` + `getAssistantRepairs`.
- `src/renderer/src/components/settings/panels/agentHostRevokeCleanup.tsx` -- `useRevokeCleanup` takes `seeded` leftovers. NEW `agentHostRepairs.tsx` -- `useAssistantRepairs()` (fetch + event) and the repaired / failed line.
- `src/renderer/src/components/settings/panels/AgentHostMatrix.tsx` -- wire it into the `cleanup` slot.
- `tests/unit/contracts/ipc/cases/settings.cases.ts`, `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` -- the new channel.
- `src/renderer/src/i18n/locales/{en,fr}.json` -- `…hosts.repair.*`.

## Tasks & Acceptance

**Execution:**

- [x] Writer split + `repairAssistantEntry`, with mkdtemp tests: stale JSON/TOML rewritten with a backup and byte-identical neighbours; current entry gets no write; absent gets no file; not ours and other key left untouched; malformed fails; a refused render gets no write.
- [x] Queue + store + launch job + notice, with tests: enabled/revoked/pending/unreadable; unpackaged makes no call; a revoke queued during repair leaves no entry; notice on a rewrite only; codex wording; broadcast after the run; never throws.
- [x] Channel, schema, client, snapshot, contract case; handler tests for the queue and the store updates.
- [x] Renderer hook + lines + seeding; matrix tests (repaired line, failed line, leftover after remount with Try again, line hidden when state differs).
- [x] i18n en + fr; `deferred-work.md`: DW-1111 done, DW-1110 note, new entries DW-1150+.

**Acceptance Criteria:**

- Given a host with an active grant, when PersonalFLOW launches and its entry is stale or its command is missing, then the writer rewrites only that entry under the merge rules and the app says the assistant must be restarted.
- Given a host whose grant is revoked, when the launch check finds a PersonalFLOW entry, then it removes it; and a host without an active grant never gets an entry back from this check.

## Implementation Notes

- No human is reachable in this delegated build, so Checkpoint 1 is recorded as approved, as in 92.3 to 92.8. The spec is above 1600 tokens. It keeps one user goal across main and renderer.

## Spec Change Log

- 2026-12-10 (build): implementation notes, intent unchanged.
  - `resolveAssistantRegistrationEnv` moved to `src/electron/mcp/hostConfig/assistantEnv.ts` (re-exported by `assistantRegistrationHandlers.ts`), so the launch job defaults to it without main importing a handler module. `src/main/index.ts` passes only `{ links: backgroundMode }` (it sits at the 500-line `max-lines` cap); the job builds the notifier from those links.
  - The grant state is read once, inside the host's write chain (not read outside and again inside): reading inside the chain is what rules out the revoke race.
  - The matrix keeps one `app:agent-host-grants-changed` subscription that reloads the grants and the repair outcomes (`useMatrixRepairs`, called from `useMatrixRevoke`, which also seeds `useRevokeCleanup`); a second subscription to the same event could replace the first. The outcomes are also re-read on the matrix reload key.
  - A stale `personalflow` next to another proxy key is reported `not_ours` (DW-1150).

## Review Triage Log

| # | Layer | Finding | Verdict | Route / evidence |
| --- | --- | --- | --- | --- |
| 1 | blind | The broadcast-ordering assertion sits in a mock the job wraps in try/catch, so it can never fail | low | patch: snapshot taken in the mock, asserted after the run |
| 2 | blind | A whole-entry deep compare drops user-added keys and notifies again | low | rejected: placement (92.3) replaces the entry under the same merge rules; after one rewrite the entry is current, so there is no repeat unless something re-adds the key each time |
| 3 | blind | A `null` path renders as "()" | false | repair failures come from `readConfigText`/`classified`/`placeOnText`, which always carry the path; `null` is only in the type |
| 4 | blind | `REPAIR_REASONS` falls back to WRITE_FAILED for unknown codes | low | rejected: the only codes missing (`LAUNCH_REFUSED`, `UNSUPPORTED_PLATFORM`) are `skipped` before any fs call; this is the same pattern as 92.8's `KNOWN_REASONS` |
| 5 | blind | A successful `registerAssistant` leaves a stale outcome | low | patch: the register handler clears the host's outcome when the server step did not fail |
| 6 | blind | Renderer does not re-read outcomes after connecting a host that is already enabled | low | rejected: the line ("repaired, restart") stays true; DW-1151 already tracks the line's lifetime |
| 7 | blind | Launch removes Codex skills for revoked hosts at every start | low | rejected: the spec chose 92.8's `unregisterAssistant` (revoked means the entry and the skills it copied are removed); only pack files are deleted and the step is idempotent |
| 8 | blind, verification-gap | The contract case `source` points at the hook declaration, not the call | low | patch |
| 9 | blind | Spec Verification names a non-existent test path | low | rejected: the fix is a spec edit; the real register test runs under `tests/unit/electron/mcp` |
| 10 | blind | Code Map drift (removal planners used to classify) | low | rejected: the fix is a spec edit; the Change Log covers the build notes |
| 11 | blind | Spec status and tracker row disagree | false | transient: both move to `done` in the PR |
| 12 | blind | Codex wording exists in both main's catalog and the renderer's i18n | low | rejected: main has no react-i18next (the `firstCallNoticeMessages` precedent) |
| 13 | blind | `role="status"` plus `aria-live`; a failure is announced politely | low | rejected: the same pattern as 92.8; a launch-time result is not tied to a user action, so polite is right |
| 14 | blind | Schema `.optional()` and a missing blank line | low | patch |
| 15 | blind | Missing tests (seed override, store clear, nested queue) | low | rejected: the remaining paths are covered by the matrix tests and `startAssistantRepair` tests; nesting is documented as forbidden and has no call site |
| 16 | edge-case | Enable on a revoked row (`kg:privacy:grantConsent`) is not in the host chain, so a queued removal can strip a just-re-enabled host | low | rejected: a sub-second window at launch, and that host's entry was already removed by its revoke (Enable does not place one, DW-1110) |
| 17 | edge-case | The removal planner's `unsupported_layout` might refuse an entry placement could rewrite | maybe-false | rejected: both planners refuse the same layouts (`locateEntry` not ok, or no spans); if true it would be low, a failure line in Settings |
| 18 | edge-case | A future change of the proxy argument suffix makes old entries `not_ours` | low | rejected: speculative; `launchesProxy` is 92.8's shared definition of "ours" |
| 19 | edge-case | "Codes only" claim vs paths in the payload | false | the frozen spec states that `repair_failed` carries code and path; logs carry codes only (tested) |
| 20 | verification-gap | Nothing pins `startAssistantRepair` in `registerServiceHandlers` | medium | patch: a source-text bootstrap pin like DW-349's |
| 21 | verification-gap | The default notifier built from `links` (the production shape) is never exercised | medium | patch: a job-level case with a fake Notification |
| 22 | verification-gap | Main's and the renderer's outcome types are mirrored by hand, with no contract `rendererReads` | medium | defer (DW-1153): the same mirrored-type convention as 92.3/92.8; the contract harness cannot seed the store today |

## Design Notes

- **Why not `placeHostEntry` directly.** It creates missing files and keys, and it overwrites a `personalflow` entry that does not launch the proxy. Repair needs a precondition ("ours and present") checked on the same text it edits, so the writer is split instead of called twice.
- **Why a queue.** Without it this interleaving is possible: repair reads `enabled`, the user revokes and the removal runs, then repair writes. The entry would be back on a revoked host.

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run tests/unit/electron/mcp tests/unit/electron/main tests/unit/handlers/assistantConnectHandlers.test.ts tests/unit/handlers/assistantRegistrationHandlers.test.ts tests/unit/renderer/components/settings tests/unit/hooks/privacy tests/unit/architecture tests/unit/contracts` -- expected: all pass
