---
title: 'Story 92.1: One host table with a launch path that survives updates'
type: 'feature'
created: '2026-12-08'
status: 'done'
baseline_commit: '6f70305577050b3247081dfa564fe4b7df45be6e'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-92-context.md'
final_revision: 'e0902c52665fba0328c96c463a9f1e5901d57649'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** AD-26/AD-30 need one host table (config file, server key, `--host` id per host) before the 92.3 writer can place entries, and nothing guarantees the rendered launch command survives an app update. The AD-26 translocation refusal is stated in the architecture but no code implements it.

**Approach:** Add the AD-26 host table beside `mcpLaunchConfig.ts` with two rows (Claude Desktop; ChatGPT desktop + Codex sharing `codex-cli`), a validator that rejects one file+key mapped to two ids, and a per-row entry render that refuses an unstable or translocated launch path. The same refusal guards the existing Settings snippets.

## Boundaries & Constraints

**Always:**

- Server key is `MCP_SERVER_KEY` (`personalflow`); every row's command/args/env comes from `resolveMcpLaunchConfig({ host, profile: SNIPPET_PROFILE })`. The table never builds arguments.
- Shared row uses id `codex-cli` (owner decision 2026-12-07): no grant or entry migration. Its UI label id is `chatgpt-desktop` ("ChatGPT desktop"). `chatgpt-desktop` stays in `ASSISTANT_HOST_IDS`; no row maps a file to it.
- Windows paths are present and marked `not-verified` until Story 70.9.
- Packaged command is the installed app's executable (`process.execPath`). The render refuses when command or proxy path is translocated (`/AppTranslocation/`) or toolchain/versioned (`/Cellar/`, `node_modules/electron/dist`, `/.nvm/versions/`, Squirrel `app-x.y.z` segment).
- A refused snippet is omitted, never throws; `getDatabaseInfo` still succeeds.

**Never:** file I/O on assistant configs (92.3), skill rendering (92.2, parallel story), picker UI (92.4), changes to `ASSISTANT_HOST_IDS`, rows for snippet-only hosts (Claude Code, Cursor, ...).

## I/O & Edge-Case Matrix

| Scenario                | Input / State                                                                     | Expected Output / Behavior                                                                            | Error Handling                                                   |
| ----------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Packaged, /Applications | execPath `/Applications/PersonalFLOW.app/Contents/MacOS/PersonalFLOW`             | entry `{command: execPath, args with --host, --profile full, --descriptor, env ELECTRON_RUN_AS_NODE}` | N/A                                                              |
| Translocated            | execPath under `/private/var/folders/.../AppTranslocation/...`                    | entry render and all snippets refused (`translocated`)                                                | Settings shows a "move to Applications" note instead of snippets |
| Toolchain path          | packaged command under `/opt/homebrew/Cellar/...` or `node_modules/electron/dist` | refused (`unstable-path`)                                                                             | same note path, distinct reason                                  |
| Dev checkout            | unpackaged                                                                        | `command: 'node'` as today, not refused                                                               | N/A                                                              |
| Duplicate mapping       | two rows, same platform+file+key, different ids                                   | validator throws naming both ids                                                                      | CI test fails                                                    |
| Windows                 | platform `win32`                                                                  | `%APPDATA%\Claude\claude_desktop_config.json`, `%USERPROFILE%\.codex\config.toml`, `not-verified`     | N/A                                                              |
| Other platform          | `linux`                                                                           | no location (null)                                                                                    | N/A                                                              |

</frozen-after-approval>

## Code Map

- `src/electron/mcp/mcpLaunchConfig.ts` -- AD-26 renderer: `resolveMcpLaunchConfig`, `MCP_SERVER_KEY`, `SNIPPET_PROFILE`, three snippet builders. Add the refusal predicate here; builders return `string | null`.
- `src/electron/mcp/assistantHostTable.ts` -- NEW: table, validator, path resolver, `renderHostConfigEntry`.
- `src/shared/agentSurface/agentSurfaceTypes.ts` -- `ASSISTANT_HOST_IDS`; read only.
- `src/electron/handlers/migrated/settingsHandlers.ts:472-481` -- passes snippets into `getDatabaseInfo`; omit refused ones, pass refusal reason.
- `src/services/kg/settings/SettingsServiceFacade.ts` (`DatabaseInfo`, `McpLaunchInfo`, `getDatabaseInfo`) -- add `snippets_refused` → `mcp_snippets_refused`.
- `src/renderer/src/ipc/operations/settingsOperations.ts` -- mirror field.
- `src/renderer/src/components/settings/panels/MCPSettingsSection.tsx` / `.parts.tsx` -- when refused, show the note and suppress the placeholder `mcp.json` fallback.
- `src/renderer/src/i18n/locales/{en,fr}.json` -- `integrations.mcp.snippetsRefused.{translocated,unstablePath}`.
- `tests/unit/electron/mcpPackaging.test.ts` -- existing launch-config tests (mocks `electron` app).

## Tasks & Acceptance

**Execution:**

- [x] `src/electron/mcp/mcpLaunchConfig.ts` -- add `LaunchRefusal` type, `launchPathRefusal(config)` (packaged only; normalises `\` to `/`), `resolveSnippetRefusal()`; builders return null when refused; `buildCodexSnippet` takes its host id from the table row -- one home for the AD-26 refusal.
- [x] `src/electron/mcp/assistantHostTable.ts` -- `ASSISTANT_HOST_TABLE` (2 rows: hostId, labelHostId, format `claude-json`|`codex-toml`, serverKey, per-platform `{base, segments, verification}`), `assertOneIdPerConfigEntry(rows)`, `resolveHostConfigLocation(row, {platform, homeDir, appDataDir})`, `renderHostConfigEntry(hostId)` -- AD-26 host table, AD-30 content source for 92.3.
- [x] settings handler + facade + renderer ops + MCPSettingsSection + i18n -- plumb `snippets_refused` and show the note.
- [x] `tests/unit/electron/mcp/assistantHostTable.test.ts` -- inline snapshot of the table; validator rejects a synthetic duplicate and accepts the real table; no row is `chatgpt-desktop` while the id stays in `ASSISTANT_HOST_IDS`; Windows rows `not-verified`; Codex snippet host equals the codex row; matrix cases for render/refusal.
- [x] `tests/unit/electron/mcpPackaging.test.ts` -- builders return null when translocated.
- [x] settings section test -- refused note renders, placeholder fallback hidden.

**Acceptance Criteria:**

- Given the table, when read, then Claude Desktop maps to `claude_desktop_config.json` and the shared ChatGPT/Codex row to `~/.codex/config.toml`, both with key `personalflow` and their `--host` id.
- Given a table with one file+key mapped to two ids, when the CI test runs, then it fails.
- Given a packaged translocated or toolchain path, when an entry or snippet is rendered, then it is refused and Settings says why.

## Implementation Notes

- The brief said to "find the existing translocation refusal". None existed: AD-26 states the rule, but no code in `src`, `scripts` or the builder config implemented it (grep and `git log -S`). This story adds it as `launchPathRefusal` in `mcpLaunchConfig.ts`, the one home for the rule, applied to the host-table entry render and to all three Settings snippets.
- New file: `src/electron/mcp/assistantHostTable.ts`. The `LaunchRefusal` type lives in `src/shared/agentSurface/agentSurfaceTypes.ts`, shared by main, facade and renderer.
- `buildCodexSnippet(host)` takes its `--host` from `codexTomlRow().hostId`; the launch module cannot import the table (the table imports it).
- When refused, the handler sends only `snippets_refused` (no `server_path`), logs the reason, and the panel hides the proxy-path row too.
- Packaged tests in `mcpPackaging.test.ts` pin `process.execPath` to an `/Applications` path: the runner's own Node lives under nvm/Cellar, which the rule refuses.
- Fixed in passing: `SettingsService.getDatabaseInfo.test.ts` mocked bare `fs` with two separate `stat` fns while the facade imports `node:fs`; it failed whenever it shared a run with other files. It now mocks `node:fs` with one shared `stat`. The handler test now mocks `resolveSnippetRefusal` instead of mutating `process.execPath`, which was flaky.
- Windows target is NSIS (stable install path); the Squirrel `app-x.y.z` pattern is defensive only.

## Spec Change Log

## Review Triage Log

| #   | Layer                   | Finding                                                                   | Verdict | Route / evidence                                                                                                                                                                                                                    |
| --- | ----------------------- | ------------------------------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | blind, verification-gap | Refused state still shows the translocated proxy path in Settings         | medium  | patch: handler omits `server_path` when refused; panel hides the row; tests assert both                                                                                                                                             |
| 2   | blind, edge-case        | AppImage `/tmp/.mount_*` path not refused                                 | medium  | patch: pattern added, test case added                                                                                                                                                                                               |
| 3   | blind, edge-case        | DMG `/Volumes/...` path not refused                                       | false   | A downloaded DMG is quarantined, so Gatekeeper translocates an app run from it; that case is already `translocated`. An unquarantined `/Volumes` path is also a legitimate external-disk install, which a blanket rule would refuse |
| 4   | blind                   | Validator misses one host id on two rows                                  | low     | patch: validator rejects duplicate ids, test added                                                                                                                                                                                  |
| 5   | blind                   | `buildCodexSnippet` accepts any host id                                   | low     | rejected: narrowing to `HostTableHostId` would still admit `claude-desktop`; the handler test pins `--host codex-cli`                                                                                                               |
| 6   | blind                   | No test pins the handler's codex id wiring                                | false   | `settingsHandlers.database.test.ts` asserts `codex_snippet` contains `"--host", "codex-cli"`                                                                                                                                        |
| 7   | blind                   | `labelHostId` has no consumer; snippet copy does not name ChatGPT desktop | low     | rejected: the consumer is the 92.4 picker; snippet copy belongs to 92.6                                                                                                                                                             |
| 8   | blind                   | Placeholder `node` mcp.json shown when `getDatabaseInfo` fails            | low     | defer DW-605: pre-existing (#737 fallback)                                                                                                                                                                                          |
| 9   | blind                   | Refusals are not logged                                                   | low     | patch: `logger.info` with the reason only (no path)                                                                                                                                                                                 |
| 10  | blind, edge-case        | Handler mock typed `string`; no fallback key for an unknown refusal       | low     | patch for the mock type; the fallback is rejected (main only sends `LaunchRefusal`, typed end to end)                                                                                                                               |
| 11  | blind                   | Duplicate `getDatabaseInfo` branches, import order                        | low     | patch: one call, sorted imports                                                                                                                                                                                                     |

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run tests/unit/electron/mcp tests/unit/electron/mcpPackaging.test.ts <settings section test>` -- expected: green
