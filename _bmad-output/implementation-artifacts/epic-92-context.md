# Epic 92 Context: Connect an assistant in one confirmation

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Users connect Claude Desktop or the ChatGPT desktop app (which shares its config with Codex) with one confirmation and no hand editing. PersonalFLOW writes its own entry into the assistant's config and adds the skills. Any other assistant gets a copyable setup and gets access only after the user approves it at its first connection. Revoking one assistant cuts it off at once, removes its config entry and copied skills, and leaves the others working. Entries broken by an app update are repaired at launch, because assistants fail silently on a missing command (ChatGPT shows nothing in chat and Claude Desktop only writes to its log). Connecting is optional: PersonalFLOW stays the only copy of the data, and assistants reach it only through the local MCP server.

## Stories

- Story 92.1: One host table with a launch path that survives updates
- Story 92.2: The skills, rendered from the catalog
- Story 92.3: One writer places PersonalFLOW in an assistant's config
- Story 92.4: Pick an assistant in Settings
- Story 92.5: Connect a named assistant in one confirmation
- Story 92.6: A copyable setup for any other assistant
- Story 92.7: Approve an assistant at its first connection
- Story 92.8: Revoking one assistant removes its entry
- Story 92.9: Stale entries are repaired at launch
- Story 92.10: The assistant can tell me why it cannot reach PersonalFLOW

## Requirements & Constraints

- **Picker contents.** Claude Desktop, ChatGPT desktop (one entry, one consent record, covering Codex) and "Other assistant" last. Unsupported assistants (ChatGPT web and mobile) are not listed; one line under the list says they cannot connect. Each entry shows a status (Supported, Not verified, Manual setup or Connected) and what it needs. No plan requirement is stated for ChatGPT, since the Free plan works on macOS.
- **Platform.** macOS is the first target. Windows registration paths are documented but not tested, so on Windows the named assistants are Not verified or manual. An untested entry can still be picked and says it is not tested.
- **One confirmation.** It grants agent access to that one assistant with the default rights (read and propose, default redaction). If the global switch is off, it turns it on and says so. For ChatGPT it says that Codex gains the same access. Cancelling or skipping changes nothing.
- **Results reported separately.** "Connected" and "Skills added" each get their own line, plus "restart the assistant". Claude Desktop's skills are one guided step ("one step left"). A link opens the rendered skills read-only, so the user can read and copy them.
- **Retryable failure.** Show the reason, "Try again" and the local-AI alternative. Never show manual steps. Only an assistant known not to self-register starts as Manual setup and opens the copyable setup.
- **Other / manual.** The copyable setup writes nothing and grants nothing. When that assistant first connects it waits for approval: a pending, disabled grant. Its calls are refused until the user approves it, and Ignore revokes it.
- **Relayable refusals.** When agent access is off, the assistant is not granted, or the app is not running, the assistant gets a short message it can relay saying what the user must do. Each case is pinned by a test. `start-personalflow` can start the app in the background; no contact data is served while it is closed.
- **Privacy.** Nothing is exposed to the network beyond what the user sends to their assistant. No remote MCP endpoint, no hosted copy, no bulk export to assistants. No skill or tool text points the assistant to a hidden source.
- **Release smoke test.** It repeats the ChatGPT tool-call check. If tool calls fail, ChatGPT is listed as not supported; if only self-registration fails, the manual fallback applies. It is not a release gate.
- All strings go through i18n (en + fr, plural-aware). New screens meet WCAG 2.1 AA.

## Technical Decisions

- **Host table (single source).** One table gives each host its config file, server key `personalflow` and `--host` id. Claude Desktop uses `claude_desktop_config.json`. ChatGPT desktop and Codex share one row and one id, `codex-cli`, on `~/.codex/config.toml`. Reusing that id means existing grants need no migration. `chatgpt-desktop` stays in `ASSISTANT_HOST_IDS` for labels and audit records, but no row maps a file to it. A CI snapshot rejects one file and key mapped to two ids.
- **Rendering vs placing.** `mcpLaunchConfig.ts` and the tool catalog render every artefact: snippets, `.mcpb`, the plugin, the skill folder and the Skill Pack ZIP. `--host`, `--profile` and the descriptor path are passed as arguments, never through env. The writer only places what is rendered and never builds arguments. A CI snapshot covers every artefact and the skill. Snippets are refused while the app runs from a translocated path.
- **Stable launch path.** The entry's command is the installed app's stable executable, run as the stdio proxy (`ELECTRON_RUN_AS_NODE`, which keeps the `RunAsNode` fuse on). It is never a versioned or toolchain path (such as a Homebrew Cellar path) or a dev build's `process.execPath`.
- **One writer, in main.** A single host-config writer does every write to an assistant's files, skills included. The renderer stays unprivileged and asks through typed, Zod-validated, factory-registered IPC (add the allowlist, preload and contract-snapshot entries in the same change). Whether an assistant is connected is read only from the grant plus the writer's own check of the file.
- **Merge rules.** Add or replace only the `personalflow` entry; every other key, table and comment stays byte for byte. JSON is parsed and merged. TOML is edited as text: do not run the `codex` CLI (it can change the user's PATH aliases), and do not round-trip through a plain TOML parse/stringify, which drops comments. Back up first (keep the last 3), write to a temp file in the same directory, then rename. A second run gives the same file. Missing file or folder: create it. Malformed, read-only or symlinked config: never overwrite; report "can't read the config" with its path as a retryable failure. Report a `.mcpb` or plugin entry; never duplicate it. Re-read after the rename: if the entry is gone (the assistant rewrote the file at the same time), report "restart the assistant and try again" and do not loop.
- **Skills placement.** ChatGPT/Codex skills are copied into `~/.agents/skills/<name>/`. Claude Desktop cannot take skills silently, so the app saves the Skill Pack ZIP and points to Customize > Skills, with code execution on.
- **Consent.** One `Consent` entity per host, with per-tool settings in the `agent_host_grants` satellite keyed by `host_id`. The consent settings handler is the only writer. Gate order: `mcp_enabled`, then host grant, then tool mode, then profile. Each call is checked against an in-memory cache that every write invalidates, so grants and revokes apply on the next call. Unknown hosts get a disabled pending grant and are refused with `HOST_NOT_ENABLED`. The guided path turns `mcp_enabled` on without calling `enableLegacyOnAgentAccess()`, so it creates no `legacy-unnamed` grant. Re-confirming an active host keeps its settings; re-confirming a revoked host writes a fresh default grant. The writer writes no consent state.
- **Revoke order.** Revoke the grant first, so calls are refused at once. Then the writer removes the entry and the copied skill folders. If removal fails, the grant stays revoked and the leftover entry is shown with a retry. Entries the writer did not place, and skills uploaded to Claude Desktop, are not touched; the app says where to remove them by hand.
- **Launch repair.** For each host with an active grant, re-check the entry against the current render and rewrite only a stale entry or one whose command is missing. For revoked hosts, remove any entry found. A host without an active grant never gets an entry back.

## UX & Interaction Patterns

- **Picker.** Compact entries (minimum 56px, 12px gaps), with the name and the "what it needs" line inside the button and a chevron when the entry can be picked. The "not tested" note shows only on the focused or picked entry; "Manual setup" wins over "Not verified". Routing: Supported or Not verified opens the confirm dialog; Manual or Other opens the copyable setup with no dialog; Connected shows the result rows. Height exception: the footer stays pinned, the list scrolls and the focused entry scrolls into view. Test at a 716px window height, including French wrapping. Focus goes to the guide title on open. In Settings the guide renders inside the shell: the same 480px column, with Back going to Settings.
- **Confirm dialog.** A Radix AlertDialog reusing the `RevokeHostDialog` primitives, `min(480px, 100vw-48px)`. The visible, scrollable description lists, in order: rights (propose-only wording), configuration change, skills added, the global-switch sentence, the Codex sentence, "not tested". Outline Cancel then primary; initial focus on Cancel; never stacked over another dialog. Cancel or `Esc` returns focus to the entry. Approval mode ("Approve {name}?") omits the configuration and skills items.
- **Results.** Progress shows on the entry, and focus goes to the first result or the failure. A retryable failure is one Failed row with no red tint and an assertive announcement.
- **Copyable setup.** Reuses `CopyableSnippet` unchanged. Order: title; the Codex notice; numbered steps naming Cursor and LM Studio as examples; snippet plus the Skill Pack install command; skills link; status "Not connected yet". The status changes live to "Needs your approval" with "Approve", announced once per state.
- **Settings `AgentHostMatrix`.** Enable on a pending host opens the approval dialog. The Revoke confirmation says the entry and skills are removed and that ChatGPT and Codex disconnect together.
- Update the stale `settings.integrations.mcp.consent.*` strings to the read-and-propose wording.

## Cross-Story Dependencies

- 92.1 (host table, stable path) and 92.2 (skill folder plus ZIP) feed 92.3 (the writer). The writer is then used by 92.5, 92.8 and 92.9.
- 92.2 needs Story 89.4's hidden-source assertion to filter the skill text.
- 92.4 needs Story 90.7's shared setup building blocks. Epic 93 mounts the same guide at `/onboarding/assistant` and adds the onboarding footer's "Continue without AI" (Story 93.1).
- 92.5 and 92.7 share the confirm dialog (connect and approval modes). 92.6 leads into 92.7's live status change.
- Windows assistant claims depend on external Story 70.9. 92.10 builds on the proxy's existing not-running and access-off answers (Stories 70.5 and 70.6).
