---
epicNumber: 69
title: 'One Command Surface for Every AI Agent'
status: 'draft'
program: 'assistant-front-end'
programFile: './program-assistant-front-end.md'
sourceFile: '_bmad-output/planning-artifacts/epics-assistant-front-end.md@f41f55a07'
shardedAt: '2026-10-08'
---

## Epic 69: One Command Surface for Every AI Agent

One agent catalog defines every tool once. MCP registration, the proxy's build-time snapshot, the Skill per profile and every install artefact are rendered from it (AD-25, AD-26, AD-27). One Settings panel holds the master switch and hosts the per-host settings of Epic 71.

**Story order:** 69.3 first, because the dispatcher (70.2) and the proxy snapshot (70.5) read it. 69.9 ships with the per-host settings (71.4); its demystifier may ship on a pinned fixture before 69.3 and rebuild from the catalog afterward (amended 2026-10-16). 69.11 closes Cut 1 once the catalog is final; 69.12, 69.10 and 69.13 are Cut 2.
**Retired (2026-10-05):** 69.1, 69.2 (headless path retired, not hardened — AD-2, AD-21); 69.4 (replaced by the dispatcher 70.2 and the gate 71.3 — AD-22, AD-25); 69.5 (replaced by the AD-25 upgrade in 71.3); 69.6, 69.7, 69.8 (no `pflow` surface — AD-21, AD-26, D3).

### Story 69.3: Define every agent command once, in a catalog

_Amended 2026-10-05 (AD-23, AD-25, AD-27): classes and profiles replace the read/write category and the CLI surface._

As a user connecting an AI assistant to PersonalFLOW,
I want every agent-facing tool declared once with its class, its profile and a read-only or destructive hint,
So that the tool list, the Skill and every install artefact describe the same tools the same way.

**Acceptance Criteria:**

**Given** the tools registered by the `contacts`, `graph`, `maintenance` and `relationships` plugins on dev
**When** the agent catalog (`src/mcp/catalog/`) is introduced
**Then** each tool has one entry holding `name`, `title`, `description`, Zod input schema, class (`read`, `write`, `propose-only`, `merge` or `dismiss-proposal`; `start-personalflow` has no data access), profile membership (`full`, `slim`), MCP annotations and a binding to `AgentSurfaceServices` (AD-22) — never to `ServiceContainer`, a repository or `IDatabaseAccess`
**And** annotations are `readOnlyHint: true` for read tools, `destructiveHint: true` only for `update-contact` and `remove-relation`, and `destructiveHint: false` for additive writes

**Given** tool registration
**When** tools are registered
**Then** registration is a pure, complete enumeration of the declared profile's catalog that reads neither services nor the consent gate (AD-25)
**And** a snapshot test pins names, input schemas and descriptions

**Given** `delete-contact` and the delete branch of `remove-relation` (registered on dev in the `delete` category, default off), and `merge-contacts` (unregistered by #905)
**When** the catalog is built
**Then** none is registered, and their tool files and tests are deleted
**And** a call to any of these names is refused with `NOT_AVAILABLE_TO_HOSTS` and audited with reason "not available to hosts" (AD-23)
**And** a test asserts that no catalog entry reaches the merge or delete services

**Given** `remove-relation` (shipped name kept, D2; AD-23's `end-relation`)
**When** it enters the catalog
**Then** it is a `write` that requires `ended_on` and only ends a relation; a call without `ended_on` is refused with `INVALID_INPUT` and a message that deleting a relation is done in the app

**Given** `record-interaction` (shipped name kept, D2; AD-23's `add-interaction`)
**When** it enters the catalog
**Then** it is the catalog's interaction `write`

**Given** `MCP_TOOL_CATEGORIES` in `src/mcp/audit.ts`
**When** the catalog lands
**Then** the map is deleted, the class comes from the catalog, and the `?? 'read'` fallbacks in `audit.ts` and `collectSkillCatalog.ts` are removed — an unknown name throws

**Given** the `AssistantHostId` union (`claude-desktop`, `claude-code`, `codex-cli`, `chatgpt-desktop`, `cursor`, `goose`, `hermes`, `lm-studio`, `anythingllm`, reserved `legacy-unnamed`) and the typed agent error codes (`LEDGER_NOT_RUNNING`, `MCP_DISABLED`, `HOST_NOT_ENABLED`, `CONSENT_REVOKED`, `TOOL_OFF`, `NOT_AVAILABLE_TO_HOSTS`, `RATE_LIMITED`, `PROTOCOL_MISMATCH`, `TIMEOUT`)
**When** the proxy, the dispatcher and the artefact renderers need them
**Then** each is defined once, in one module they all import (AR-29)

**Given** a tool without a catalog entry, or an entry no plugin registers
**When** `npm run test:mcp` runs
**Then** a drift test fails naming the orphan (CA-8)
**And** `serverInfo.version` is stamped from `package.json` instead of the hard-coded `'0.1.0'`

_Covers: FR-10 (no merge or delete tool), CA-8, AR-13, AR-29; AD-23, AD-25, AD-27 (profile membership)._

### Story 69.9: Manage AI agent access from one Settings panel

_Amended 2026-10-05 (AD-25): the global write-level control is removed; per-host settings are Story 71.4._
_Amended 2026-10-16: demystifier is fixture-tolerant so this story is not gated on Story 69.3's agent catalog. A proposed `program-mcp-setting-polish` (Epic 89+) was abandoned — this story remains the sole home for the Settings panel polish._
_Amended 2026-10-16 (PR #965 review, decisions D1–D3): (D1) no default response filter exists yet, so the consent dialog and demystifier state what assistants receive **today** (including email addresses; phone numbers and notes via `get-contact`) — the FR-12 "never email, phone or notes" promise moves to Story 72.4 (deferred-work DW-217); (D2) every tool re-checks `mcp_enabled` per call and returns `MCP_DISABLED`; (D3) the interim read/write/delete switches stay in the panel as "What assistants may do" until Story 71.4 replaces them, and the consent dialog states that write is on by default. The handler contract is snake_case (`audit_entry_id`), since the settings client is deliberately untransformed._

As a user deciding whether to let AI assistants use my network,
I want one Settings panel that explains what assistants can see and turns agent access on and off,
So that I can connect an assistant confidently without knowing what MCP is.

**Acceptance Criteria:**

**Given** Settings
**When** the user opens it
**Then** an **AI Agent Access** panel replaces `MCPSettingsSection` in `IntegrationsPanel.tsx`; "MCP" appears only inside technical snippets

**Given** the panel
**When** it renders
**Then** it shows the master switch **Enable agent access**, bound to `mcp_enabled` (outermost gate, default off — AD-18, AD-25), with the sentence "PersonalFLOW sends nothing itself. Whatever an assistant reads is sent to that assistant's AI provider."
**And** it hosts the per-host settings (71.4) — until then the interim **What assistants may do** read/write/delete switches over the still-enforced `mcp_allow_*` keys (D3) — the entry to Agent Activity (71.6) and the snippet area (70.5, 69.10)
**And** a test reads the shipped `en.json` and `fr.json` and pins the data-flow sentence in both

**Given** access is off
**When** the user switches it on
**Then** a consent dialog with `DialogDescription` shows what an assistant can read today (names, companies, job titles and tags; email addresses in every search result; relationships when it explores the network; phone numbers, LinkedIn profile and notes when it opens a contact; note titles in search results), what it can change by default (write is on; delete stays off until allowed), and a "You can" section (turn off any time, review recorded calls in Agent Activity, export your data) — the "never receives email, phone or notes" list (FR-12) arrives with Story 72.4's response filter (D1)
**And** it offers **What does my assistant see?** with a sample MCP `tools/call` request for `find-contacts` and the exact JSON the tool returns today (CA-1, FR68)
**And** until Story 69.3's catalog ships, that sample is a **pinned fixture** whose contacts equal the real `mapEntityToContact` output for seeded entities (a test fails on drift), pinned with an inline snapshot
**And** when the catalog exists, the same affordance is rebuilt from the catalog + default response filter and the fixture is deleted (CA-8 drift: panel sample must not disagree with the catalog)

**Given** the user confirms
**When** `kg:settings:update` writes `mcp_enabled`
**Then** the handler returns `{ setting, audit_entry_id, audit_status }` and the success message gives the entry's time and links to it (Privacy → Audit Log opens with the entry marked `aria-current`)
**And** if the audit write fails, the change is still saved and the panel says the audit entry could not be recorded instead of claiming one
**And** every settings writer (update single and bulk, batchUpdate, set, delete) audits `mcp_*` keys the same way, only when the enforced value changes, with metadata `{ key, previous, next }`

**Given** access is on
**When** the user switches it off
**Then** the change is audited and the panel says assistants get `MCP_DISABLED` on their next call — true because every tool re-checks `mcp_enabled` per call and fails closed when it cannot be read (D2; Story 70.6 carries the check to the dispatcher)

**Given** every new string
**When** the panel renders in en and fr
**Then** all text uses `useTranslation()` keys with parity, icon-only buttons have an `aria-label`, status is never colour-only, keys are stable ids, and `check:components` reports no new violation (NFR-12)

_Covers: FR-11 (master switch), CA-1, NFR-12, UX-DR1 (shell). Not blocked on 69.3 for first ship; catalog rebuild is a follow-on within this story's AC once 69.3 lands._

### Story 69.10: Connect a specific AI agent step by step

_Amended 2026-10-05 (AD-26): snippets for every `AssistantHostId`, rendered from one launch config; no `pflow` steps._

As a user of Codex, ChatGPT desktop, Cursor, Goose, LM Studio, AnythingLLM or Hermes,
I want a correct copy-paste configuration and steps for my host,
So that connecting takes one paste.

**Acceptance Criteria:**

**Given** `mcpLaunchConfig.ts` and the `AssistantHostId` union
**When** snippets are rendered
**Then** one renderer per format produces them: `config.toml` (Codex, ChatGPT desktop), `mcpServers` JSON (Claude Code, Cursor, LM Studio, AnythingLLM), Goose YAML (`cmd` / `envs`) and Hermes `config.yaml` (FR-19)
**And** `--host`, `--profile` and the descriptor path are always arguments, never environment variables (AD-26)

**Given** a fixed install path
**When** CI runs
**Then** every snippet matches its snapshot

**Given** the app runs from a macOS translocated path
**When** a snippet is requested
**Then** the renderer refuses and explains how to move the app

**Given** any snippet
**When** it is shown
**Then** it is labelled local-only and accompanied by its host's Skill install command

**Given** the host list in the AI Agent Access panel
**When** the user opens a host
**Then** a dialog with `DialogDescription` shows that host's steps from the same renderer and ends with a "Try it: _Show me my PersonalFLOW contacts at Acme_" prompt
**And** every copy control shows a 2-second "Copied" state announced through `aria-live`

**Given** agent access is off
**When** the user opens any host's steps
**Then** the first step is turning access on, reusing 69.9's consent dialog

_Covers: FR-19 (snippets), AR-25; AD-26. The Cut 1 minimal Claude Code / Codex snippet ships in 70.5._

### Story 69.11: The Skill follows the agent catalog, per profile

_New 2026-10-05 (was draft 72.1)._

As an assistant user,
I want my assistant's instructions always to match the tools PersonalFLOW actually serves,
So that it never calls a tool that isn't there.

**Acceptance Criteria:**

**Given** the agent catalog after Epics 70 and 77
**When** `mcp:skill:gen` runs
**Then** the Skill is rendered from the catalog (69.3), not the retired headless registry, and carries the app version (FR-16)
**And** rendering reads neither services nor the consent gate

**Given** a tool is added, removed or renamed without regenerating
**When** CI runs
**Then** `skillSync` fails

**Given** the MCP prompts `who-is-this`, `just-met-someone` and `weekly-review`
**When** the Skill and tool descriptions are rendered
**Then** their content is mirrored there, so no flow depends on MCP prompts (AR-26)

**Given** the typed error codes
**When** the Skill is rendered
**Then** it tells the assistant what to say for each code, including offering `start-personalflow` on `LEDGER_NOT_RUNNING`

**Given** the Skill
**When** it is rendered
**Then** it has a "Keeping this skill up to date" section: compare the server's reported version with the Skill's `metadata.version` only after an unknown-tool error or a user-reported upgrade, then reinstall the Skill from the host's install artefact

_Covers: FR-16, AR-26; AD-26._

### Story 69.12: Slim tool profile for local hosts

_New 2026-10-05 (was draft 72.2)._

As a user running a local model,
I want a smaller tool set,
So that my model has enough context left to answer well.

**Acceptance Criteria:**

**Given** a session started with `--profile slim`
**When** the host requests `tools/list`
**Then** it receives a curated subset of 6 to 8 of the same tools with the same semantics, defined by the catalog's profile membership (69.3, AR-27)

**Given** a slim session
**When** it calls a full-profile tool
**Then** the gate refuses it with `NOT_AVAILABLE_TO_HOSTS`

**Given** both profiles
**When** the Skill is generated
**Then** a Skill is rendered per profile and `skillSync` covers both

_Covers: AD-27, AR-27._

### Story 69.13: Claude plugin for Claude Desktop third-party mode

_New 2026-10-05 (was draft 72.5)._

As a user running Claude Desktop on local models through Ollama,
I want an install path that works where `.mcpb` is blocked,
So that I'm not left out.

**Acceptance Criteria:**

**Given** the build
**When** it runs
**Then** it renders a Claude plugin (`.claude-plugin/plugin.json`, `skills/<name>/SKILL.md`, root `.mcp.json` stdio entry from the same launch config) that passes `claude plugin validate --strict`

**Given** macOS with Claude Desktop in Ollama 3P mode
**When** a user installs the plugin
**Then** the hands-on result (does the stdio server load?) is recorded in the research note (AR-32)
**And** if it loads, the host matrix offers the plugin; if not, it offers the documented fallback (Skill upload plus a Settings → Developer stdio entry)

_Covers: FR-19 (plugin), AR-32; AD-26._
