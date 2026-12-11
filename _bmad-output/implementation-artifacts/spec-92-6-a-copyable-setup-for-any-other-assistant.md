---
title: 'Story 92.6: A copyable setup for any other assistant'
type: 'feature'
created: '2026-12-09'
status: 'done'
baseline_commit: '30381cf35caf08897eacf04778378ea75a527e12'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-92-context.md'
  - '{project-root}/src/renderer/CLAUDE.md'
  - '{project-root}/src/electron/CLAUDE.md'
final_revision: '36aa6288477c4a2617dfd3bffac60f4e4c28c458'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** In the Settings assistant guide, picking "Other assistant" or a Manual setup entry still uses 92.4's stopgap (D1, DW-641). The guide closes and focus jumps to the AI Agent Access snippet area. There are no steps, no Skill Pack install command, no skills link and no "Not connected yet" status (FR-L24, UX-DR31, UX-DR44; absorbs 69.10).

**Approach:** Show the pick as a copyable setup view inside the guide, in place of the picker, with no dialog. The view uses the exported `CopyableSnippet` unchanged. The main process renders every snippet, including a new Skill Pack install command (`--install-skill`) built from `resolveMcpLaunchConfig`, and `getDatabaseInfo` delivers them. The view writes nothing and grants nothing.

## Boundaries & Constraints

**Always:**

- View order (UX-DR31):
  1. Heading (`tabIndex=-1`, focused on open).
  2. For ChatGPT desktop (`labelHostId === 'chatgpt-desktop'`), the Codex notice `onboarding.assistant.manualSetupCodexNotice`.
  3. The "not tested" line when `entry.untested`. Notices 2 and 3 use the confirm-dialog notice style.
  4. An `<ol>` of steps with stable ids. Other's steps name Cursor and LM Studio as examples.
  5. Two `CopyableSnippet`s with different titles, so their accessible names differ (a11y M6): the configuration, then the Skill Pack install command.
  6. `AgentSkillLink`.
  7. A status line: `StatusMark` `needsAttention` with "Not connected yet", in its own component so 92.7 can replace it.
  8. "Back to the list", which returns focus to the entry that opened the view.
- Snippet per entry:
  - Other → the generic `mcp_config_json`.
  - Manual `codex-cli` → `mcp_codex_snippet`.
  - Manual `claude-desktop` → a new `mcp_claude_desktop_snippet` (`mcpServers` JSON with `--host claude-desktop --profile full`).
  - A refused launch path (`mcp_snippets_refused`) shows the existing refusal note in place of both snippets.
- The install command is rendered in main: `[ELECTRON_RUN_AS_NODE=1 ]<command> <serverPath> --install-skill <home>/.agents/skills`. Every token goes through `shellQuote`. The folder is absolute (`app.getPath('home')`), never `~`. The command is `null` while the launch path is refused.
- en and fr keys for every new string. Stable React keys.

**Never:**

- No IPC write, setting change, grant, consent or host-config write from this view. In particular, no `mcp_enabled` change even when access is off.
- The renderer never builds a command, path or argument. No new IPC channel: extend `getDatabaseInfo` only.
- No changes to `CopyableSnippet` beyond exporting it.
- No onboarding route (Epic 93), no live "Needs your approval" or Approve (92.7), no new host id.

## I/O & Edge-Case Matrix

| Scenario                  | Input / State                         | Expected Output / Behavior                                                                  | Error Handling                                                |
| ------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Other picked              | Other entry                           | View opens, no dialog; generic config + install command; Cursor/LM Studio steps; not tested | N/A                                                           |
| Manual ChatGPT            | row `codex-cli`, `manual`             | Codex notice first, codex TOML snippet                                                      | N/A                                                           |
| Manual Claude Desktop     | row `claude-desktop`, `manual`        | `claude_desktop_config.json` JSON snippet                                                   | N/A                                                           |
| Refused path              | `mcp_snippets_refused: 'translocated'` | Refusal note in place of snippets; skills link and status still shown                       | N/A                                                           |
| Info load fails           | `getDatabaseInfo` rejects / fails     | View still opens; snippet area shows a short "couldn't load the setup" line                | logged at warn                                                |
| Copy and leave            | Copy both, Back to list, Back         | Clipboard has the main-rendered text; zero writes                                           | Clipboard failure is swallowed by `CopyableSnippet` (unchanged) |

</frozen-after-approval>

## Code Map

- `src/electron/mcp/mcpLaunchConfig.ts` -- add `SKILL_INSTALL_ARG`, `buildSkillInstallCommand(homeDir)` (POSIX, `shellQuote`d, `null` when refused). Give `buildMcpClientConfigJson(options?: McpLaunchOptions)` an optional host/profile; the default output stays byte for byte. Do not import the host table here.
- `src/mcp/proxy/proxyServer.ts` -- read-only check: `parseSkillCommand` runs before `parseProxyArgs` (line 76 before 87), so `--install-skill` works on the proxy.
- `src/electron/handlers/migrated/settingsHandlers.ts` (`kg:settings:getDatabaseInfo`, ~l.516) -- add `claude_desktop_snippet` and `skill_install_command` to the `McpLaunchInfo` it passes.
- `src/services/kg/settings/SettingsServiceFacade.ts` (`DatabaseInfo`, `McpLaunchInfo`, `getDatabaseInfo` ~l.393) -- echo `mcp_claude_desktop_snippet` and `mcp_skill_install_command`.
- `src/renderer/src/ipc/operations/settingsOperations.ts` (`DatabaseInfo`) -- the same two optional fields.
- `src/renderer/src/components/settings/panels/MCPSettingsSection.parts.tsx` -- `export` `CopyableSnippet`. Remove D1's `areaRef` / `expandRequest` from `AgentAccessConfigSnippet`.
- `src/renderer/src/components/settings/panels/MCPSettingsSection.tsx` -- drop the `snippetAreaRef` / `snippetsExpandRequest` props (dead once D1 goes).
- NEW `src/renderer/src/components/assistant/copyableSetupContent.ts` -- pure: `(entry, info) → { configSnippet | null, configTitleKey, configHintKey, installCommand | null, refused, stepKeys[] }`.
- NEW `src/renderer/src/components/assistant/useCopyableSetupInfo.ts` -- loads `settingsClient.getDatabaseInfo()` once per open. Status: loading | ready | error.
- NEW `src/renderer/src/components/assistant/AssistantCopyableSetup.tsx` -- the view, plus `CopyableSetupStatus`.
- `src/renderer/src/components/settings/panels/useAssistantGuideView.tsx` -- `ConnectGuide` keeps `copyableEntry` state. A `copyableSetup` pick sets it, and the view renders through `AssistantGuide` `children`. Back to the list clears it and focuses the entry (the `focusEntryOnListRef` pattern). Remove the D1 path (`onCopyableSetup`, `'snippets'` focus, expand request) and update the docstring.
- `src/renderer/src/components/assistant/AssistantGuide.tsx` -- docstring only, if needed. It focuses its title once at mount, so the view focuses its own heading.
- `src/renderer/src/i18n/locales/{en,fr}.json` -- `onboarding.assistant.manualSetupCodexNotice`, `onboarding.assistant.copyable.*` (title, titleNamed, steps, config titles and hints, install title and hint, loadFailed, notConnectedYet, backToList).
- Tests: `tests/unit/electron/mcpPackaging.test.ts` (or wherever `buildCodexSnippet` is snapshotted), `tests/unit/components/settings/IntegrationsPanel.assistantGuide.test.tsx` (rewrite the D1 test at ~l.123), NEW `tests/unit/components/assistant/AssistantCopyableSetup.test.tsx`, NEW `tests/unit/components/assistant/copyableSetupContent.test.ts`.

## Tasks & Acceptance

**Execution:**

- [x] `mcpLaunchConfig.ts` + handler + facade + renderer type -- install command and Claude Desktop snippet, rendered in main -- AD-26 / #737.
- [x] Main tests -- install command: packaged (env prefix, quoted paths, absolute folder), dev (`node`), refused → `null`. Claude Desktop JSON: `--host claude-desktop`. Generic JSON unchanged.
- [x] Export `CopyableSnippet`; remove the D1 plumbing in the parts, section and guide view.
- [x] Pure content mapper, info hook, view, guide wiring.
- [x] i18n en and fr.
- [x] Tests:
  - mapper: every entry kind × refused / missing;
  - view: order, Codex notice only for ChatGPT, not tested, focus on heading, distinct copy names, refusal note, load failure;
  - panel flow: Other → no dialog, view, copy both, Back to list focuses the Other entry, Back, and no `settingsClient.update`, `connectAssistant`, `registerAssistant` or privacy-client write;
  - Manual entry via fixture rows.
- [x] `deferred-work.md` -- close DW-641. Log the DW-1030+ entries listed in Design Notes.

**Acceptance Criteria:**

- Given "Other assistant" or a Manual setup entry, when I pick it, then the copyable setup opens with no dialog. It shows, in order: the title; the Codex notice (ChatGPT); numbered steps naming Cursor and LM Studio (Other); the configuration and Skill Pack install `CopyableSnippet`s; the skills link; and "Not connected yet".
- Given this flow, when I copy and leave, then nothing is written and nothing is granted.

## Design Notes

- **Skills folder.** `installSkill` deliberately guesses no folder. The command names `~/.agents/skills` (resolved to an absolute path), the shared folder AD-30 names for Codex and Claude Code. Its hint says to change the folder to wherever the assistant reads skills.
- **DW-1030.** The generic snippet carries no `--host`, so Other connects as `legacy-unnamed`. `hostGrantGate` never creates a pending row for `legacy-unnamed`, so it never "appears pending" (92.7). If the user has an enabled `legacy-unnamed` grant (Story 71.3 decision A), Other gets in without approval. 92.7 must give Other a host identity. 92.6's ACs hold: this flow grants nothing.
- **DW-1031.** The install command is POSIX shell. On Windows (Not verified, Story 70.9) the `VAR=1 cmd` form does not work in cmd.exe or PowerShell.
- No row is Manual today (`listAssistantPickerRows` hard-codes `self`, 92.4 D3), so the Manual paths are tested with fixture rows.

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: no errors
- `npx vitest run tests/unit/components/assistant tests/unit/components/settings/IntegrationsPanel tests/unit/electron/mcpPackaging.test.ts tests/unit/electron/mcp` -- expected: all pass
- the IPC contract snapshot test (grep `contract` under `tests/unit`) -- expected: passes or is updated only for the new fields

## Implementation Notes

- About 2000 tokens, above the 1600 guide. The full spec is kept: one cohesive user goal across main and renderer, and no human is reachable in this delegated build. Checkpoint 1 is recorded as approved and the build continues, as in 92.3 to 92.5.

## Spec Change Log

## Review Triage Log

| #   | Layer                   | Finding                                                                                         | Verdict | Route / evidence                                                                                                                                                                  |
| --- | ----------------------- | ----------------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | blind, edge-case        | Install command quotes the whole `KEY=value` token; a value needing quotes becomes a command   | low     | patch: only the value is quoted; test added. Today `ELECTRON_RUN_AS_NODE=1` matches the safe set, so no user hits it yet                                                      |
| 2   | blind                   | `claude-desktop` host id hard-coded in the handler while Codex reads the table row              | low     | rejected: a closed-union literal pinned by the 92.1 host-table snapshot; the fix only re-spells the same literal                                                                 |
| 3   | blind, edge-case, vg    | A `named` Manual entry's steps point at a configuration never shown                             | false   | picker rows come only from `ASSISTANT_HOST_TABLE`, which has exactly `claude-desktop` and `codex-cli`, both mapped; `named` is unreachable                                     |
| 4   | blind                   | Claude Desktop's skills step says the install command is not for it, while the view shows it    | low     | patch: step reworded (en, fr): the command serves the Code tab's folder; chats take the skills through Customize > Skills                                                        |
| 5   | blind                   | `~/.codex/config.toml` written into locale copy                                                 | low     | rejected: copy, not a built path; the writer uses the same fixed path (no `CODEX_HOME` support anywhere)                                                                         |
| 6   | blind                   | Tracker, spec status and DW-641 closure disagree before merge                                   | false   | the delegated-build rule sets the row and spec to done in the PR, so the squash-merge lands them together with DW-641's closure                                                  |
| 7   | blind, verification-gap | Handler test's `getPath` mock answers every name, so `home` vs `userData` is untested           | medium  | patch: name-dependent mock, assertion on `/mock/home/.agents/skills`                                                                                                             |
| 8   | blind                   | Panel test leaves the `navigator.clipboard` stub in place                                       | low     | patch: descriptor restored after each test                                                                                                                                        |
| 9   | blind                   | Two parallel focus-back-to-entry mechanisms                                                     | low     | rejected: both work and are tested; merging them is a refactor with no user-visible effect                                                                                       |
| 10  | blind                   | `AssistantGuide` hides the picker for an array of `null` children                               | low     | rejected: documented in its docstring; the only caller passes one child; a guard adds a branch for no user effect                                                               |
| 11  | blind, edge-case        | Loading state is silent / an unsettled read keeps `aria-busy` forever                           | low     | rejected: a local IPC read that settles in milliseconds; failure already renders a line                                                                                          |
| 12  | blind                   | No panel-level refused or Manual ChatGPT test; no busy-guard test                               | low     | rejected: both covered at view level (`AssistantCopyableSetup.test.tsx`); the busy guard is 92.5's, unchanged                                                                   |
| 13  | blind                   | `copyable.backToList` duplicates an existing "Back to the list" key                             | low     | patch: existing key reused                                                                                                                                                       |
| 14  | edge-case               | `app.getPath('home')` throwing rejects the whole channel                                        | false   | Electron's `getPath('home')` does not throw in main after `ready`; the handler runs only then                                                                                   |
| 15  | edge-case               | A failed db stat drops the snippets too                                                         | low     | rejected: the app runs on that database, so the stat cannot fail while the view is reachable; failure shows the load-failed line                                               |
| 16  | edge-case               | Only one of the two snippets present                                                            | false   | both come from the same `resolveMcpLaunchConfig` and refusal; they are present or absent together                                                                               |
| 17  | edge-case               | Refused path still lists steps to paste and run snippets that are not shown                     | low     | patch: steps hidden while refused (translocation is common on a first run from Downloads)                                                                                       |
| 18  | edge-case               | Back to the list focuses nothing if the entry vanished on remount                               | low     | rejected: the guide keeps its loaded rows while the setup shows (no reload key change), so the entry is there; the panel test proves focus returns                              |
