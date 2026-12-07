---
epicNumber: 92
title: 'Connect an assistant in one confirmation'
status: 'validated'
program: 'contact-focused-release'
programFile: './program-contact-focused-release.md'
dependencies: [89, 90] # 92.2 needs 89.4; 92.4 needs 90.7
sourceFile: '_bmad-output/planning-artifacts/epics/program-contact-focused-release.md (pre-shard, 2026-12-07)'
shardedAt: '2026-12-07'
---

## Epic 92: Connect an assistant in one confirmation

Users connect Claude Desktop or the ChatGPT desktop app with one confirmation and no hand editing, with the skills added. Any other assistant gets a copyable setup and is approved at its first connection. Revoking one assistant removes its entry and leaves the others working.

**Covers:** FR-L22, FR-L24, FR-L25, FR-L30, FR-L33; NFR-CF6, NFR-CF11; AD-30, AD-25, AD-26, AD-3; absorbs 69.10 and 69.11; UX-DR29, UX-DR30, UX-DR31, UX-DR39, UX-DR40, UX-DR41, UX-DR42, UX-DR43, UX-DR44, UX-DR45, UX-DR46, UX-DR70. Code anchors from `origin/dev`: `ASSISTANT_HOST_IDS` (with separate `claude-desktop`, `chatgpt-desktop`, `codex-cli`); `mcpLaunchConfig.ts` (`--host`, `--profile`, per-host snippets, `process.execPath` when packaged); the skill renderer in `src/mcp/skill/*` (`installSkill` writes `use-personalflow/SKILL.md`); the proxy's not-running and access-off answers (70.5/70.6). No host-config writer and no Skill Pack ZIP exist yet.

### Story 92.1: One host table with a launch path that survives updates

As an assistant user,
I want PersonalFLOW's entry in my assistant to keep working after app updates,
So that my assistant never fails silently.

**Acceptance Criteria:**

**Given** the AD-26 host table
**When** it is read
**Then** each host has its config file, the server key `personalflow` and its `--host` id: Claude Desktop on `claude_desktop_config.json`; ChatGPT desktop and Codex sharing one row and one id on `~/.codex/config.toml`
**And** a CI snapshot rejects one file and key mapped to two ids
**And** the shared row uses the existing id `codex-cli` (owner, 2026-12-07), so existing grants and entries need no migration; `chatgpt-desktop` stays in `ASSISTANT_HOST_IDS` (label maps and audit records use it) but no host-table row maps a file to it, and the UI still names the entry "ChatGPT desktop"

**Given** a packaged install
**When** the entry is rendered
**Then** its command is the installed app's stable executable, never a versioned or toolchain path (such as a Homebrew Cellar path) or a dev `process.execPath`
**And** the translocation refusal still applies

**Given** Windows
**When** the table is read
**Then** its paths are present but marked not tested (NFR-CF11), and without 70.9 Windows entries are Not verified or manual

### Story 92.2: The skills, rendered from the catalog

As an assistant user,
I want PersonalFLOW's skills generated from the same catalog as its tools,
So that the skills never disagree with what the app can do.

**Acceptance Criteria:**

**Given** the AD-26 catalog
**When** the skill renderer runs
**Then** it produces the skill folder and a Skill Pack ZIP for Claude Desktop (absorbs 69.11)
**And** the text names no hidden source (Story 89.4's assertion covers it), with a CI snapshot of both outputs

**Given** the skills link
**When** the user opens it
**Then** a read-only view shows the rendered `SKILL.md`, which can be read and copied (closes OQ3)

### Story 92.3: One writer places PersonalFLOW in an assistant's config

As an assistant user,
I want the app to add itself to my assistant's config without breaking anything else there,
So that I never edit config files by hand.

**Acceptance Criteria:**

**Given** a Claude JSON config or a Codex TOML config holding other servers, keys and comments
**When** the writer in main adds the entry
**Then** only the `personalflow` entry is added or replaced and everything else is kept byte for byte
**And** JSON is parsed and merged; TOML is edited as text and the `codex` CLI is not run

**Given** any write
**When** it runs
**Then** the original is backed up, the new content goes to a temporary file renamed into place, and a second run gives the same file

**Given** an entry placed by the `.mcpb` or the plugin
**When** the writer runs
**Then** it reports that entry and does not duplicate it

**Given** ChatGPT/Codex
**When** skills are installed
**Then** they are copied to `~/.agents/skills/<name>/`

**Given** Claude Desktop
**When** skills are installed
**Then** the Skill Pack ZIP is saved with "one step left" guidance (Customize > Skills, code execution on)

**Given** the renderer
**When** it asks for a write
**Then** it goes through typed IPC; the writer writes no consent state, exposes nothing to the network (NFR-CF6) and reports each step separately

**Given** a missing config file or folder
**When** the writer runs
**Then** it creates them

**Given** malformed JSON or TOML, or a read-only or symlinked config
**When** the writer runs
**Then** it never overwrites the file; it reports "can't read the config" with its path as a retryable failure
**And** backups are capped at the last 3

**Given** the assistant rewrites its config at the same time
**When** the writer re-reads the file after the rename and the entry is gone
**Then** it reports "restart the assistant and try again" and does not loop

### Story 92.4: Pick an assistant in Settings

As a user,
I want to see which assistants I can connect and what each needs,
So that I choose one that will work.

**Acceptance Criteria:**

**Given** the assistant guide (mounted in Settings per UX-DR11 here, and at `/onboarding/assistant` by Epic 93)
**When** it opens
**Then** it lists Claude Desktop, ChatGPT desktop (one entry covering Codex) and "Other assistant" last, each with its status (Supported, Not verified, Manual setup or Connected) and what it needs (UX-DR29, UX-DR39)

**Given** ChatGPT on macOS
**When** its entry renders
**Then** it states no plan requirement (Free works, per Q3 on 2026-12-07)

**Given** an untested assistant
**When** it is focused
**Then** its note says it is not tested; "Manual setup" wins over "Not verified"
**And** unsupported assistants are not listed, with one line saying which cannot connect

**Given** a 716px window
**When** the list overflows
**Then** the footer stays pinned and the focused entry scrolls into view (UX-DR40)

**Given** connecting is optional (FR-L22)
**When** the user leaves without picking
**Then** nothing changes

### Story 92.5: Connect a named assistant in one confirmation

As a user,
I want one confirmation that tells me what my assistant gets and then sets everything up,
So that I connect without hand editing.

**Acceptance Criteria:**

**Given** a Supported or Not verified entry
**When** I pick it
**Then** a confirm dialog lists, in order, the rights (read and propose), the configuration change, the skills added, the global-switch sentence if the switch is off, the Codex sentence for ChatGPT, and "not tested" if it applies (UX-DR30, UX-DR41)
**And** initial focus is on Cancel

**Given** I confirm
**When** the consent settings handler runs
**Then** it writes that host's AD-25 grant (read and propose, default redaction) and turns `mcp_enabled` on without going through `enableLegacyOnAgentAccess()`, so no `legacy-unnamed` grant is created
**And** Story 92.3's writer then runs

**Given** I cancel or press `Esc`
**When** the dialog closes
**Then** nothing changes and focus returns to the entry

**Given** registration ends
**When** results show
**Then** "Connected" and "Skills added" (or Claude's "one step left") appear on separate lines with the skills link, and "restart the assistant" is stated (UX-DR42)
**And** a skills failure shows Connected plus Failed skills with "Try again"

**Given** a retryable failure
**When** it shows
**Then** one Failed row gives the reason and "Try again", with the link to set up local AI instead, and no manual steps (UX-DR43); the onboarding footer's "Continue without AI" comes with Story 93.1

**Given** the stale `settings.integrations.mcp.consent.*` strings
**When** this story lands
**Then** they use the read-and-propose wording (UX-DR70)

**Given** a host whose grant was revoked earlier
**When** I confirm again
**Then** a fresh grant with default settings is written
**And** re-confirming an active host keeps its settings (AD-30)

### Story 92.6: A copyable setup for any other assistant

As a user of an assistant that cannot self-register,
I want setup steps I can copy,
So that I can still connect it.

**Acceptance Criteria:**

**Given** "Other assistant" or a Manual setup entry
**When** I pick it
**Then** the copyable setup opens with no dialog (absorbs 69.10; UX-DR31, UX-DR44): title; the Codex notice for ChatGPT; numbered steps naming Cursor and LM Studio as examples; the `CopyableSnippet` with the Skill Pack install command; the skills link; the status "Not connected yet"

**Given** this flow
**When** I copy and leave
**Then** nothing is written and nothing is granted

### Story 92.7: Approve an assistant at its first connection

As a user,
I want an assistant I set up by hand to wait for my approval,
So that nothing gets access I did not confirm.

**Acceptance Criteria:**

**Given** a hand-set-up assistant connecting for the first time
**When** it calls
**Then** it appears pending in Settings with Enable and Ignore and gets no data
**And** the setup status changes live to "Needs your approval" with "Approve", announced once (UX-DR45)

**Given** Approve or Enable
**When** I confirm in the approval-mode dialog (rights, the global-switch sentence if needed, the Codex sentence)
**Then** that host gets the default grant (FR-L24, FR-L33) and focus goes to the resulting status

**Given** Ignore
**When** I choose it
**Then** the host is revoked

### Story 92.8: Revoking one assistant removes its entry

As a user,
I want revoking an assistant to cut it off and clean up after it,
So that it cannot come back on its own and the others keep working.

**Acceptance Criteria:**

**Given** Revoke in `AgentHostMatrix`
**When** I confirm
**Then** the grant is revoked first, so calls are refused at once; then the writer removes that host's entry and the skill folders it copied (AD-30, UX-DR46)

**Given** ChatGPT and Codex
**When** I revoke either
**Then** the confirmation says both disconnect

**Given** an entry the writer did not place, or skills uploaded to Claude Desktop
**When** I revoke
**Then** the app says where to remove them by hand

**Given** the removal fails
**When** it is reported
**Then** the grant stays revoked and the app shows the leftover entry with a retry
**And** revoking one assistant leaves the others working

### Story 92.9: Stale entries are repaired at launch

As a user,
I want the app to fix my assistant's entry if an update broke it,
So that my assistant does not fail silently.

**Acceptance Criteria:**

**Given** a host with an active grant
**When** PersonalFLOW launches and the entry is stale or its command is missing
**Then** the writer rewrites only that entry under the merge rules and the app says the assistant must be restarted

**Given** a host whose grant is revoked
**When** the launch check finds a PersonalFLOW entry
**Then** it removes it
**And** a host without an active grant never gets an entry back from this check

### Story 92.10: The assistant can tell me why it cannot reach PersonalFLOW

As an assistant user,
I want my assistant to tell me what to do when PersonalFLOW cannot answer,
So that I am not left guessing.

**Acceptance Criteria:**

**Given** agent access off, the assistant not granted, or the app not running
**When** the assistant calls a tool
**Then** it gets a short message it can relay saying what the user must do (FR-L30), each pinned by a test

**Given** the app is not running and the user asks the assistant to start it
**When** `start-personalflow` runs
**Then** the app starts in the background and no contact data is served while it is closed

**Given** any of these paths
**When** they run
**Then** nothing is exposed to the network and no bulk export to assistants exists (FR-L22, NFR-CF6)

**Given** ChatGPT desktop on macOS
**When** the release smoke test runs the Q3 checklist
**Then** a tool call answers; if it fails, the release lists ChatGPT as not supported (FR-L25)
