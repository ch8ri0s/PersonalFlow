---
title: "Story 92.3: One writer places PersonalFLOW in an assistant's config"
type: 'feature'
created: '2026-12-08'
status: 'done'
baseline_commit: '9e939f06983a7a248e0cbc938f70e1feee4e8432'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-92-context.md'
  - '{project-root}/src/electron/CLAUDE.md'
final_revision: '288943caf7be5a39b83f4683fbd95bd0c461daa4'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** AD-30 needs one writer in main that places PersonalFLOW's entry in Claude Desktop's JSON or Codex's TOML config and installs the skills. Today only copyable snippets exist (92.1 host table, 92.2 skill pack), so users edit configs by hand.

**Approach:** A main-process host-config writer reads the 92.1 host table and entry render. It merges only the `personalflow` entry into the file, keeping every other byte. It copies the 92.2 skill folder for Codex and saves the Skill Pack ZIP for Claude. One typed IPC call, `kg:settings:registerAssistant`, returns a separate result per step.

## Boundaries & Constraints

**Always:**

- Content only from `renderHostConfigEntry` + `resolveHostConfigLocation` (92.1) and `renderSkillPackFiles(SKILL_MD)` / `renderSkillPackZip` / `SKILL_PACK_FILE_NAME` (92.2). The writer builds no launch args or skill text.
- JSON: strict `JSON.parse` to validate, then a minimal text edit of `mcpServers.personalflow` (`jsonc-parser` `modify`/`applyEdits`, matching the file's indent and EOL). TOML: line scanner edits only the `[mcp_servers.personalflow]` table and its subtables, aware of multi-line strings and arrays. `smol-toml` parses only, before and after the edit; the result is refused unless just `mcp_servers.personalflow` changed. The `codex` CLI is never run.
- Refuse (no write, retryable, with the path): unparsable file, symlink (`lstat`), no write bits on the mode, rename `EACCES`/`EPERM`. Inline or dotted `personalflow`, an inline `mcp_servers`, or a failed post-check gives a distinct unsupported-layout refusal.
- Write: back up the original as `<file>.personalflow-backup-<UTC stamp>` and prune to the newest 3 of that pattern only. Write a temp file in the same dir with the original's mode (0600 when new), then rename. Same bytes → no backup, no write, "up to date". Missing file and folder are created.
- After the rename, re-read once. If the entry is gone → `ENTRY_LOST_RESTART`, no retry.
- Another key in the same file launching the PersonalFLOW proxy (an arg ending `dist-mcp/mcp/server.js`) → report `already_present` with that key, write nothing.
- Skills: Codex → `<home>/.agents/skills/<files>` through the same atomic path (refuse symlinks). Claude → ZIP saved to the Downloads folder → `one_step_left` with its path. Skipped when the server step failed.
- No consent state, no network, no secrets. Main returns codes, never text. Tests use `mkdtemp` dirs injected as home, appData and downloads.

**Never:** edit 92.1's `assistantHostTable.ts`/`mcpLaunchConfig.ts` or 92.2's `skillPack.ts`; route through `installSkill`; UI (92.4/92.5); revoke/removal (92.8); launch re-check (92.9); a grant check in the writer.

## I/O & Edge-Case Matrix

| Scenario                        | Input / State                      | Expected Output / Behavior                                                     | Error Handling |
| ------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------ | -------------- |
| Fresh                           | no file, no folder                 | folder+file created with only the entry; `registered`                          | N/A            |
| Merge                           | other servers, keys, TOML comments | only `personalflow` added/replaced, rest byte-identical                        | N/A            |
| Second run                      | entry already current              | `up_to_date`, file and backups untouched                                       | N/A            |
| Stale entry                     | old args                           | replaced, backup made, cap 3                                                   | N/A            |
| `.mcpb`/plugin                  | proxy under key `personalflow-x`   | `already_present`, existing key reported                                       | no write       |
| Malformed / symlink / read-only | —                                  | `failed` CONFIG_MALFORMED / CONFIG_SYMLINK / CONFIG_READ_ONLY, retryable, path | file untouched |
| Race                            | entry dropped after rename         | `failed` ENTRY_LOST_RESTART once                                               | no loop        |
| Refused launch / Linux          | translocated, no location          | `failed` LAUNCH_REFUSED / UNSUPPORTED_PLATFORM                                 | not retryable  |

</frozen-after-approval>

## Code Map

- `src/electron/mcp/assistantHostTable.ts` (92.1, read only) -- `findHostRow`, `resolveHostConfigLocation(row,{platform,homeDir,appDataDir})`, `renderHostConfigEntry`, `HostConfigEntry`, `HostTableHostId`, `HostConfigFormat`.
- `src/electron/mcp/mcpLaunchConfig.ts` (read only) -- `buildCodexSnippet(host)` is the TOML parity reference.
- `src/mcp/skill/skillPack.ts` + `skillContent.ts` (92.2, not on dev yet) -- pack files and ZIP.
- `src/electron/handlers/migrated/*` + `registerHandlers.ts` -- factory handler pattern; `kg:settings:` is already allow-listed.
- `src/electron/validation/settingsSchemas.ts` -- Zod schemas (`schemas.settings`).
- `src/renderer/src/ipc/operations/settingsOperations.ts` -- renderer contract (mirror check).

## Tasks & Acceptance

**Execution:**

- [x] `src/electron/mcp/hostConfig/configFile.ts` -- guarded read, backup+prune, atomic write, injectable fs with post-rename hook.
- [x] `src/electron/mcp/hostConfig/claudeJsonEntry.ts` and `codexTomlEntry.ts` -- pure place/inspect functions (TOML renders entry = `buildCodexSnippet` shape).
- [x] `src/electron/mcp/hostConfig/hostConfigWriter.ts` -- `placeHostEntry({format,path,serverKey,entry},deps)` server step.
- [x] `src/electron/mcp/hostConfig/skillsPlacement.ts` -- Codex copy / Claude ZIP step.
- [x] `src/electron/mcp/hostConfig/registerAssistant.ts` -- glue: table → steps → `{host_id, server, skills, restart_required}`.
- [x] `src/electron/handlers/migrated/assistantRegistrationHandlers.ts` + `registerHandlers.ts` + its test + `settingsSchemas.ts` + `settingsOperations.ts` -- IPC ritual.
- [x] `tests/unit/electron/mcp/hostConfig/*.test.ts` -- matrix rows, byte-preservation fixtures (JSON with odd formatting, TOML with comments, multi-line strings, CRLF), idempotence, backup cap, refusals, race, TOML parity with `buildCodexSnippet`, handler test.

**Acceptance Criteria:**

- Given either host, when `kg:settings:registerAssistant` runs, then server and skills results come back as separate step codes and `restart_required` is true only when a file changed.
- Given any run, when it finishes, then no file outside the injected temp dirs was touched (tests) and no consent row was written.

## Implementation Notes

- 92.2's `src/mcp/skill/skillPack.ts` is not on this base yet (its branch is unpushed). Import exactly the API above (`renderSkillPackFiles(markdown): {path,content}[]`, `renderSkillPackZip(files): Buffer`, `SKILL_PACK_FILE_NAME`; `SKILL_MD` from `src/mcp/skill/skillContent`) in one place only (the glue). Keep `skillsPlacement.ts` taking the pack as plain data so it is testable now. Typecheck of the glue fails until 92.2 lands; everything else must pass.
- Review patches: pre-rename re-read (lost update → `ENTRY_LOST_RESTART`), BOM kept, non-UTF-8 refused, `~/.agents` and the skills root lstat'd, temp file fsynced. Deferred: DW-900, DW-901.

## Spec Change Log

## Review Triage Log

| #   | Layer                   | Finding                                                                                                       | Verdict | Route / evidence                                                                                                                     |
| --- | ----------------------- | ------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | blind, edge-case        | A save by the assistant between read and rename is overwritten (or a file created meanwhile is clobbered)     | medium  | patch: re-read before the rename; a changed or newly created file aborts with `ENTRY_LOST_RESTART`, nothing written; test added      |
| 2   | blind, edge-case        | UTF-8 BOM makes a valid config `CONFIG_MALFORMED`                                                             | medium  | patch: BOM set aside and restored; test added                                                                                        |
| 3   | edge-case               | Non-UTF-8 bytes re-encoded as U+FFFD, breaking byte preservation                                              | medium  | patch: such a file is refused as `CONFIG_MALFORMED`; test added                                                                      |
| 4   | blind, edge-case        | Symlinked `~/.agents` or `~/.agents/skills` written through                                                   | medium  | patch: both are lstat'd and refused; test added                                                                                      |
| 5   | edge-case               | Non-ENOENT lstat error on a skills folder treated as missing                                                  | low     | patch: only ENOENT counts as missing                                                                                                 |
| 6   | verification-gap        | `restart_required` from a skills-only change untested                                                         | medium  | patch: test added (server `up_to_date`, skills `installed`, restart true)                                                            |
| 7   | blind                   | No fsync before rename                                                                                        | low     | patch: node adapter syncs the temp file before closing                                                                               |
| 8   | blind                   | Unreachable `??` branch; `export { isRecord }`                                                                | low     | patch: simplified                                                                                                                    |
| 9   | verification-gap, blind | Renderer result types hand-copied from main                                                                   | medium  | defer DW-900: no renderer consumer until 92.4/92.5                                                                                   |
| 10  | blind, verification-gap | Glue imports 92.2's `skillPack.ts`, absent from this base                                                     | low     | rejected: known dependency (Implementation Notes); merge is gated on 92.2 landing first, then this branch is rebased and re-verified |
| 11  | blind, verification-gap | `ENTRY_LOST_RESTART` marked retryable vs "no retry"                                                           | false   | the writer never loops; `retryable` tells the UI it may offer "restart the assistant and try again", which is the AC's wording       |
| 12  | blind, edge-case        | Replacing a stale entry drops user keys inside it (`enabled`, timeouts, comments)                             | false   | the AC says the `personalflow` entry is "added or replaced"; a backup is kept                                                        |
| 13  | blind                   | `already_present` from a leftover dev entry blocks registration                                               | false   | intent: report it, never duplicate; the result names `existing_key` for the UI                                                       |
| 14  | edge-case               | Skills written although the entry is `already_present`                                                        | false   | "write nothing" is the config step; the epic installs skills with an existing `.mcpb` entry                                          |
| 15  | blind, edge-case        | Half-written skill folder / stale files from an older pack / restart flag after a partial failure             | low     | rejected: the pack is one file today; a failure is reported with Try again                                                           |
| 16  | blind                   | Claude ZIP reported `one_step_left` every run                                                                 | false   | the upload is a user step the writer cannot observe; reporting it each time is correct                                               |
| 17  | blind                   | Mode-bit check ignores owner; rename drops owner/xattrs/hard links                                            | low     | rejected: configs live in the user's own home; a root-owned config there is not an everyday case                                     |
| 18  | blind, edge-case        | Misleading codes: Windows EPERM lock, Downloads TCC denial, EBUSY, unreadable-but-writable, re-read I/O error | low     | rejected: all retryable with the path; Windows is not tested (NFR-CF11); distinct codes add public surface                           |
| 19  | blind                   | Two concurrent IPC calls race                                                                                 | low     | rejected: #1 now refuses a lost update; the UI (92.5) runs one registration at a time                                                |
| 20  | edge-case               | DEL / lone surrogate in entry strings                                                                         | low     | rejected: entries are app paths and fixed flags                                                                                      |
| 21  | blind                   | Lockfile not in the reviewed diff; status records disagree                                                    | false   | lock excluded from the review diff only (jsonc-parser now has no `dev` flag in the lock); statuses move with the workflow steps      |
| 22  | blind                   | Unknown host row reported as `UNSUPPORTED_PLATFORM`; `render === null`                                        | false   | the Zod schema admits only table rows, so neither is reachable                                                                       |

## Design Notes

Decided without a human, because the user would not notice: the ZIP goes to Downloads, which is easy to find in Claude's upload picker. The duplicate check matches the proxy path, because neither the `.mcpb` nor the plugin exists yet (69.13 is in the backlog), so it has no id to match. A Claude Extensions-folder check is deferred. New dependencies: `smol-toml` 1.9.1 (parse only) and `jsonc-parser` 3.3.1 (already in the lock as dev). Both are bundled into main.

## Verification

**Commands:**

- `npx vitest run tests/unit/electron/mcp tests/unit/handlers/registerHandlers.test.ts` -- pass
- `npm run typecheck && npm run lint && node scripts/validate-ipc-contracts.cjs` -- pass (needs 92.2's `skillPack.ts` on the base)
