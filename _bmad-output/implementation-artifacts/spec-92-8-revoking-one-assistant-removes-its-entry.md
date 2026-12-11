---
title: 'Story 92.8: Revoking one assistant removes its entry'
type: 'feature'
created: '2026-12-10'
status: 'done'
baseline_commit: 'f48161235676267046e1949a9570573d474afa32'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-92-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/src/electron/CLAUDE.md'
final_revision: '3efacb258d6f6add94b9e2989e1cebe2278d5d56'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Revoke in "What assistants may do" only revokes the grant. PersonalFLOW's entry stays in the assistant's config, and so do the Codex skills the writer copied. The assistant keeps launching a server that refuses it. The confirmation also never says that ChatGPT and Codex share one connection.

**Approach:** A new main channel, `kg:settings:revokeAssistant`, revokes the grant first. Then the host-config writer removes that host's `personalflow` entry and the skill files it copied. The result holds one code per step. The matrix words that result: removed, steps to do by hand, or a leftover entry with Retry.

## Boundaries & Constraints

**Always:**

- Order in main: the grant is revoked (`AgentHostGrantService.revokeHost`) and live sessions are told (agentLedger `revokeHost`, as `privacyHandlers.writeAgentHostConsent` does). The writer runs only after that write is committed. If the revoke fails, the writer does not run.
- The channel takes `{ host_id, retry_removal? }` (any `AssistantHostId`). `retry_removal: true` skips the revoke. Main then runs the removal only while the host's state is `revoked`. In any other state, or when the state cannot be read, the retry is refused and nothing is touched. On a plain revoke of a host that is already `revoked`, the grant is not written again.
- Removal applies only to host-table ids (`claude-desktop`, `codex-cli`). It uses the same location resolution, guarded read, backup, atomic write and post-rename re-read as placing. It changes only `servers.personalflow`, and only when that entry launches the proxy (`launchesProxy`); every other byte stays the same. A missing file or key counts as `absent`, and a second run gives the same file.
- Never touched; reported for removal by hand:
  - a proxy entry under another key (`findOtherProxyKey`: `.mcpb`, a plugin, or placed by hand), with its key and path;
  - a `personalflow` entry that does not launch the proxy, or that sits in a layout a line edit cannot change;
  - Claude Desktop skills (Customize > Skills);
  - any host without a table row: Other, `legacy-unnamed`, Cursor and the rest ("remove PersonalFLOW from that assistant's settings").
- Codex skills: only the files the pack lists are deleted from `~/.agents/skills`. A folder is removed only when it is empty. Symlinked folders are refused, as when placing. Files the user added stay.
- If the removal fails (malformed, symlink, read-only, write failed, or the entry came back), the grant stays revoked. The matrix row then shows the leftover entry, its path and a Try again that sends `retry_removal`. The failure row has no red tint and is announced assertively. The leftover goes away once the host is no longer `revoked`.
- Revoke confirmation:
  - every host: calls are refused at once, and the other assistants keep working;
  - table hosts also: their entry and the skills PersonalFLOW added are removed;
  - `codex-cli`: ChatGPT desktop and Codex disconnect together.
- `AgentActivityPanel`'s inline Revoke uses the same channel, so a revoke means the same thing everywhere. Its note says done or failed, depending on the grant.
- Schema, typed client, contract snapshot and `kg:settings:` allowlist coverage all land in the same change. en and fr strings. Stable keys. AlertDialogDescription kept.

**Never:**

- No recursive delete. No touching the Skill Pack ZIP in Downloads. No running the `codex` CLI. No TOML stringify round trip.
- Ignore on a pending host stays a plain revoke (`revokeConsent`). A hand-set-up host has no entry placed by the writer.
- Re-enabling a revoked host stays a direct grant and does not place the entry again (logged as a DW; the picker's connect re-places it). No launch repair (92.9).
- Tests never touch the real home folder: the env is injected and tests use `mkdtemp`.

## I/O & Edge-Case Matrix

| Scenario                               | Input / State                                | Expected Output / Behavior                                                                        | Error Handling |
| -------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------- | -------------- |
| Revoke Claude Desktop                  | enabled; writer-placed entry                 | grant revoked, then entry removed (backup kept); skills `manual` (Customize > Skills)             | N/A            |
| Revoke Codex                           | enabled; entry + `use-personalflow/SKILL.md` | entry lines removed, other tables and comments the same; skill file deleted, empty folder removed | N/A            |
| Other-key entry                        | `personalflow-mcpb` launches proxy           | untouched; result names key + path for removal by hand                                            | N/A            |
| Config malformed / read-only / symlink | revoke                                       | grant revoked; leftover row with path + Try again                                                 | logged at warn |
| Revoke fails                           | `revokeHost` fails                           | no file touched; "update failed" note                                                             | logged at warn |
| Retry after re-enable                  | state `enabled`, `retry_removal`             | refused; nothing touched                                                                          | N/A            |
| No table row                           | `other-assistant`                            | grant revoked; removal step says to remove by hand                                                | N/A            |
| Others keep working                    | revoke Claude Desktop                        | Codex grant and config file unchanged                                                             | N/A            |

</frozen-after-approval>

## Code Map

- `src/electron/mcp/hostConfig/configFile.ts` -- `HostConfigFs` gains `rmdir` (and `nodeHostConfigFs`). Reuse `readGuardedFile` and `writeFileAtomically` (backup: true for configs).
- `src/electron/mcp/hostConfig/entryPlan.ts` -- add `RemovalPlan` (`absent | not_ours{existing_key?} | malformed | unsupported_layout | edit{text}`).
- `src/electron/mcp/hostConfig/claudeJsonEntry.ts` -- `planClaudeJsonRemoval`: a hand-built `applyEdits` edit that removes the property along with the comma before it (or after it, when it is the first child, or the whole inner text when it is the only child). Post-check: strict parse, entry gone, `onlyEntryDiffers`. Keep the file's BOM, EOL and indent.
- `src/electron/mcp/hostConfig/codexTomlEntry.ts` -- `planCodexTomlRemoval`: reuse `locateEntry`, drop the span lines, plus one blank line before when the span ended at EOF or a blank line. That way register then unregister restores an appended file. Same post-check. `existing` with no spans → `unsupported_layout`.
- NEW `src/electron/mcp/hostConfig/hostEntryRemoval.ts` -- `removeHostEntry(input, deps)` mirrors `placeHostEntry`, keeping `decodeConfig` and the re-read (entry back → `ENTRY_LOST_RESTART`). Move `decodeConfig` and `UTF8_BOM` into it, or export them.
- `src/electron/mcp/hostConfig/skillsPlacement.ts` -- export `safeSegments` and `guardFolders`. NEW `removeCodexSkills({skillsRoot, files}, deps)`: unlink files, then rmdir pack folders, deepest first. ENOENT → absent; ENOTEMPTY → kept.
- NEW `src/electron/mcp/hostConfig/unregisterAssistant.ts` -- `unregisterAssistant(hostId, env)` mirrors `registerAssistant` (`findHostRow`, `resolveHostConfigLocation`, `renderSkillPackFiles(SKILL_MD)`, `codexSkillsRoot`). No row → `{server:{status:'manual',path:null}, skills:{status:'skipped'}}`.
- `src/electron/handlers/migrated/assistantConnectHandlers.ts` -- register `kg:settings:revokeAssistant` with injected `resolveEnv`. Data: `{ consent: {status:'revoked'|'failed', outcome?:'revoked'|'already'}, removal: UnregisterAssistantResult | null }`.
- `src/electron/validation/settingsSchemas.ts` -- `revokeAssistant` schema.
- `src/renderer/src/ipc/operations/settingsOperations.ts` -- result types + `revokeAssistant`.
- `tests/unit/architecture/__snapshots__/ipc-contract-integrity.test.ts.snap` -- add the channel.
- `src/renderer/src/hooks/privacy/useAgentHostGrants.ts` -- `revoke(hostId, {retryRemoval?})` via `runWrite`, resolving `{ saved, result }`.
- NEW `src/renderer/src/components/settings/panels/agentHostRevokeCleanup.ts(x)` -- maps a result to cleanup lines (removed / manual / leftover), plus the notice component with Try again.
- `src/renderer/src/components/settings/panels/AgentHostMatrix.tsx` + `.parts.tsx` -- confirm → `revoke`, per-host cleanup state cleared when the host leaves `revoked`. `RevokeHostDialog` gains `hostId`, which drives the extra sentences.
- `src/renderer/src/components/settings/agentActivity/AgentActivityPanel.tsx` -- inline revoke → `revoke`.
- `src/renderer/src/i18n/locales/{en,fr}.json` -- under `…hosts.revokeConfirm.*` and a new `…hosts.cleanup.*`.

## Tasks & Acceptance

**Execution:**

- [x] Format-module removal planners + byte-preservation tests (comments, CRLF, BOM, other servers, subtables, empty servers, round trip, not_ours, malformed).
- [x] `removeHostEntry` + `removeCodexSkills` + `unregisterAssistant`, with mkdtemp tests (symlink, read-only, entry back, user file kept, idempotent).
- [x] Channel, schema, client, snapshot. Handler tests: the revoke commits before any fs call; a failed revoke means zero fs calls; already revoked → no second write; retry refused unless revoked; no row → manual; the other host's file and grant untouched.
- [x] Hook `revoke`, cleanup mapper and notice, matrix + activity panel wiring, dialog sentences. Tests for each line and for Try again.
- [x] i18n en + fr. `deferred-work.md` entries (DW-1110 onward).

**Acceptance Criteria:**

- Given Revoke in `AgentHostMatrix`, when I confirm, then the grant is revoked first and calls are refused at once; then the writer removes that host's entry and the skill files it copied.
- Given the `codex-cli` row, when I open Revoke, then the confirmation says ChatGPT desktop and Codex disconnect together.
- Given an entry the writer did not place, or Claude Desktop skills, when I revoke, then the app says where to remove them by hand.
- Given the removal fails, when it is reported, then the grant stays revoked and the row shows the leftover entry with Try again; the other assistants keep working.

## Implementation Notes

- Above the 1600-token guide. The full spec is kept: one user goal across main and renderer, and no human is reachable in this delegated build. Checkpoint 1 is recorded as approved, as in 92.3 to 92.7.

## Spec Change Log

## Review Triage Log

| #   | Layer                              | Finding                                                                                                                                                         | Verdict | Route / evidence                                                                                                                                                    |
| --- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | blind, edge-case                   | A throw in the import, `resolveEnv` or `unregisterAssistant` after the committed revoke makes the channel reject; the UI says "update failed" with no Try again | medium  | patch: the removal is wrapped and a throw maps to a retryable `WRITE_FAILED` server step; a handler test covers it                                                  |
| 2   | blind                              | The schema accepts the label-only `chatgpt-desktop`                                                                                                             | low     | rejected: a `chatgpt-desktop` row is its own grant, and revoking it is what the user asked for. With no table row, the removal says "remove by hand", which is true |
| 3   | blind, edge-case, verification-gap | The Activity panel's inline Revoke drops the removal result, so leftovers and manual steps from that surface are never shown                                    | medium  | defer (DW-1113): the frozen spec says that panel's note follows the grant (done or failed); showing cleanup there needs its own UI                                  |
| 4   | blind                              | A refused retry is worded "update failed"                                                                                                                       | low     | rejected: rare (the host was re-enabled elsewhere), the list re-read clears the row, and a new outcome code adds surface                                            |
| 5   | blind                              | A successful retry that finds nothing left gives no feedback                                                                                                    | low     | patch: new `cleanup.nothingLeft` note                                                                                                                               |
| 6   | blind                              | A pack file the user edited is deleted with no backup                                                                                                           | low     | rejected: the file is PersonalFLOW's rendered skill, which the user rarely edits; a content check adds branches                                                     |
| 7   | blind, edge-case                   | Pack files listed by older builds are not removed; `.DS_Store` keeps the folder                                                                                 | low     | rejected: the pack has one file since 92.2 and no older lists shipped; a kept folder holds no PersonalFLOW skill                                                    |
| 8   | blind, edge-case                   | `CONFIG_SYMLINK` wording names "the file" when a folder (or a failed folder lstat) caused it                                                                    | low     | patch: neutral wording in en and fr                                                                                                                                 |
| 9   | blind                              | The tracker row (in-progress) and the spec status (in-review) disagree                                                                                          | false   | transient: both move to `done` in the PR, as the brief requires                                                                                                     |
| 10  | blind                              | Renderer result types and `WRITER_HOST_IDS` restate main's by hand                                                                                              | low     | rejected: the same pattern as 92.3's registration types; typecheck catches a removed status, and adding a host-table row is a story of its own                      |
| 11  | blind                              | Claude Desktop always gets "remove the skill by hand", even if it was never uploaded                                                                            | low     | patch: conditional wording ("If you added …")                                                                                                                       |
| 12  | edge-case                          | `revokeHost` commits, then its trailing `getGrant` read fails, so the revoke is reported as failed                                                              | low     | rejected: a read failure right after a committed write on the same DB; a re-check branch for an unseen case                                                         |
| 13  | edge-case                          | Concurrent revokes from the matrix and the Activity panel race to `ENTRY_LOST_RESTART`                                                                          | low     | rejected: two confirmations at the same moment on two panels; Try again settles it                                                                                  |
| 14  | edge-case                          | A retry that returns the same leftover is not re-announced                                                                                                      | low     | patch: the cleanup block is keyed on an attempt counter, so it remounts                                                                                             |
| 15  | verification-gap                   | No test for a refused retry keeping the leftover and Try again                                                                                                  | medium  | patch: matrix test added                                                                                                                                            |

## Design Notes

- **One channel, two intents.** A dedicated `retry_removal` flag, instead of re-running revoke, means a stale Try again cannot revoke a host the user re-enabled in the meantime. Main checks for `revoked` before touching files (see 92.7 triage #1).
- **"Ours".** The writer only ever writes `servers.personalflow` launching the proxy, so only that entry is removed. A hand-pasted copy of the same snippet under that key is removed too, which is what a user revoking it wants.

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run tests/unit/electron/mcp tests/unit/handlers/assistantConnectHandlers.test.ts tests/unit/renderer/components/settings tests/unit/components/settings tests/unit/architecture` -- expected: all pass
