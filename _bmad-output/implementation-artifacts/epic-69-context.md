# Epic 69 Context: One Command Surface for Every AI Agent

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Make one agent catalog the single definition of every tool PersonalFLOW exposes to AI assistants, so MCP registration, the stdio proxy's build-time snapshot, the Skill (per profile) and every install artefact (host snippets, Claude plugin, `.mcpb`) are rendered from it and can never disagree. Alongside it, one Settings panel ("AI Agent Access") holds the master switch, tells the user truthfully what an assistant receives, and hosts the per-host settings delivered by Epic 71. The catalog (69.3, done) heads Cut 1; 69.11 closes Cut 1 once the catalog is final; 69.12, 69.10 and 69.13 are Cut 2. Stories 69.1, 69.2 and 69.4–69.8 are retired (headless path, `pflow` CLI, per-category consent) and must not be revived.

## Stories

- Story 69.3: Define every agent command once, in a catalog
- Story 69.9: Manage AI agent access from one Settings panel
- Story 69.10: Connect a specific AI agent step by step
- Story 69.11: The Skill follows the agent catalog, per profile
- Story 69.12: Slim tool profile for local hosts
- Story 69.13: Claude plugin for Claude Desktop third-party mode

## Requirements & Constraints

- One catalog defines every agent tool; drift tests fail CI when a rendered surface (registration, Skill, snippets, panel sample) disagrees with it, or when a catalog entry and plugin registration diverge (orphan named).
- No merge or delete tool is reachable from a host. `delete-contact`, the delete branch of `remove-relation` and `merge-contacts` are unregistered; calls to them or any unknown name are refused with `NOT_AVAILABLE_TO_HOSTS` and audited "not available to hosts".
- Master switch `mcp_enabled` is the outermost gate, default off. Every tool re-checks it per call and fails closed (`MCP_DISABLED`) when it cannot be read.
- Every settings writer (single/bulk update, batchUpdate, set, delete) audits `mcp_*` keys only when the enforced value changes, with metadata `{ key, previous, next }`. If the audit write fails, the setting still saves and the UI says no entry was recorded.
- Panel copy must be true today: no response filter exists yet, so the consent dialog lists what assistants actually receive (including emails in search results; phone, LinkedIn and notes via `get-contact`) and that write is on by default. The "never receives email, phone or notes" promise returns only with Story 72.4's redaction.
- Skill: generated from the catalog per profile, carries the app version, reads neither services nor the consent gate; CI (`skillSync`) fails if a tool changes without regenerating. No core flow may depend on MCP prompts.
- Snippets: one paste to connect, labelled local-only, accompanied by the host's Skill install command; refused while the app runs from a macOS translocated path.
- Slim profile: 6–8 of the same tools with identical semantics; full-only tools in a slim session are refused.
- All UI: `useTranslation()` with en/fr parity, `DialogDescription` on dialogs, `aria-label` on icon-only buttons, status never colour-only, stable keys, no new `check:components` violations; "MCP" appears only inside technical snippets.

## Technical Decisions

- **Catalog entry** (`src/mcp/catalog/`): `name`, `title`, `description`, Zod input schema, class, profile membership (`full`/`slim`), MCP annotations, and a binding to `AgentSurfaceServices` only — never `ServiceContainer`, a repository or `IDatabaseAccess`. Annotations: `readOnlyHint: true` for reads; `destructiveHint: true` only for `update-contact` and `remove-relation`.
- **Classes:** `read`; `write` (`add-contact`, `update-contact`, `add-note`, `link-contacts`, `record-interaction`, `remove-relation` end-branch requiring `ended_on` — shipped names kept for host-catalog stability); `propose-only` (`propose-contact`, `propose-batch` ≤500, `emit-envelope`); `merge` (`propose-merge` only, separate grant line, never direct); `dismiss-proposal`; `start-personalflow` has no data access. Write mode `off`/`propose`/`direct` (default `propose`); `direct` is grantable only to `add-note` and `record-interaction` on an existing in-scope contact. The catalog's classes must not contradict this.
- **Registration is pure:** a complete enumeration of the declared profile, reading neither services nor the gate. `tools/list` returns the whole profile regardless of grants (hosts ignore `list_changed`); off tools are refused at call time with `TOOL_OFF`. Gate order: `mcp_enabled` → host grant → tool mode → declared profile.
- **Profile** is declared by the install artefact via `--profile`; changing it means reinstalling. Agent Activity audit records carry the session's `profile`.
- **One shared module** holds the closed `AssistantHostId` union (incl. reserved `legacy-unnamed`) and the typed error codes (`LEDGER_NOT_RUNNING`, `MCP_DISABLED`, `HOST_NOT_ENABLED`, `CONSENT_REVOKED`, `TOOL_OFF`, `NOT_AVAILABLE_TO_HOSTS`, `RATE_LIMITED`, `PROTOCOL_MISMATCH`, `TIMEOUT`); proxy, dispatcher and renderers all import it.
- **Artefact rendering:** `mcpLaunchConfig.ts` + catalog render everything. `--host`, `--profile` and the descriptor path are always arguments, never env vars. One renderer per format: `config.toml` (Codex, ChatGPT desktop), `mcpServers` JSON (Claude Code, Cursor, LM Studio, AnythingLLM), Goose YAML (`cmd`/`envs`), Hermes `config.yaml`. Claude plugin: `.claude-plugin/plugin.json`, `skills/<name>/SKILL.md`, root `.mcp.json` stdio entry, must pass `claude plugin validate --strict`. Snippets and plugin run the proxy on the installed app binary; no artefact asks for a URL. CI snapshot tests cover every artefact and the Skill.
- **Settings contract:** `kg:settings:update` returns snake_case `{ setting, audit_entry_id, audit_status }` (the settings client is deliberately untransformed).
- **Tool naming:** kebab-case verbs, proposal tools start with `propose-`, no `kg:` prefix.

## UX & Interaction Patterns

- No UX contract exists; stories carry PRD-level ACs bound by project a11y/i18n rules.
- **AI Agent Access** panel replaces `MCPSettingsSection` in `IntegrationsPanel.tsx`: master switch "Enable agent access", the data-flow sentence (pinned by a test reading shipped en/fr JSON), per-host settings slot (interim "What assistants may do" read/write/delete switches over `mcp_allow_*` until 71.4), Agent Activity entry (71.6) and snippet area.
- Enabling opens a consent dialog (what it can read today, what it can change, "You can" section) with a **What does my assistant see?** sample `tools/call` for `find-contacts` and its exact JSON. Success names the audit entry's time and links to Privacy → Audit Log with the entry `aria-current`. Turning off says assistants get `MCP_DISABLED` on their next call.
- Per-host step dialog ends with "Try it: _Show me my PersonalFLOW contacts at Acme_"; copy controls show a 2-second "Copied" state via `aria-live`. If access is off, step one reuses 69.9's consent dialog.

## Cross-Story Dependencies

- **69.3** is done (catalog, call-time class gate, delete surface retired). Epic 70's dispatcher (70.2) and proxy snapshot (70.5) consume it.
- **69.9** (in review) ships together with **71.4**, which replaces the interim switches. Its demystifier is a pinned fixture equal to real `mapEntityToContact` output; the rebuild from catalog + default response filter (and fixture deletion) waits on the response filter of **72.4** (DW-288), even though 69.3 has landed. 70.6 carries the per-call `mcp_enabled` check into the dispatcher.
- **69.11** closes Cut 1 and waits for the final catalog: Epic 77 (proposal tools) and 70.8 (headless path retired); it re-sources the existing Skill generator from the catalog.
- **69.12** depends on 69.11 (per-profile Skill rendering) and relies on the call-time gate's profile check, which arrives with 71.3 earlier in Cut 1. **69.10 ∥ 69.13** follow 69.12 in Cut 2 and depend on 69.11; the minimal Claude Code/Codex snippet for Cut 1 ships in 70.5, not 69.10. 69.10's host dialog reuses 69.9's consent dialog and lives in 69.9's panel. 69.13 must record a hands-on result on whether a plugin's stdio server loads in Claude Desktop Ollama 3P mode; if not, offer the fallback (Skill upload plus Settings → Developer stdio entry).
- **Downstream:** Epic 81 needs 69.11 and 69.12; Epic 82 needs 69.10 and 69.13 (and 71.4); Epic 84 needs 69.12; 73.3 (`.mcpb`) renders from the same launch config and catalog and needs 69.11.
