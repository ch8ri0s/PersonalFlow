# Epic 69 Context: One Command Surface for Every AI Agent

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Make one agent catalog the single definition of every tool PersonalFLOW exposes to AI assistants, so MCP registration, the stdio proxy's build-time snapshot, the Skill (per profile) and every install artefact (snippets, Claude plugin, `.mcpb`) are rendered from it and can never disagree. Alongside it, one Settings panel ("AI Agent Access") holds the master switch, explains in plain language what an assistant sees, and hosts the per-host settings delivered by Epic 71. The catalog (69.3) heads Cut 1 because the dispatcher (70.2) and proxy snapshot (70.5) read it; 69.11 closes Cut 1 once the catalog is final; 69.12, 69.10 and 69.13 are Cut 2. Stories 69.1, 69.2 and 69.4–69.8 are retired (headless path, `pflow` CLI and per-surface consent replaced elsewhere) and must not be revived.

## Stories

- Story 69.3: Define every agent command once, in a catalog
- Story 69.9: Manage AI agent access from one Settings panel
- Story 69.10: Connect a specific AI agent step by step
- Story 69.11: The Skill follows the agent catalog, per profile
- Story 69.12: Slim tool profile for local hosts
- Story 69.13: Claude plugin for Claude Desktop third-party mode

## Requirements & Constraints

- One catalog defines every agent tool; a drift test fails CI when any rendered surface (registration, Skill, snippets, panel sample) disagrees with it, or when a catalog entry and plugin registration diverge.
- No merge or delete tool is ever reachable from a host. `delete-contact`, the delete branch of `remove-relation`, and `merge-contacts` are not registered; calls to them (or any unknown name) are refused with `NOT_AVAILABLE_TO_HOSTS` and audited "not available to hosts". Ending a relation with an end date is a write, not a delete.
- Master switch `mcp_enabled` is the outermost gate, default off; enabling/disabling is audit-logged and the confirmation names the audit entry written. If the audit write fails, the setting still saves and the UI says so honestly.
- Before enabling, the user sees what an assistant receives under the default grant (name, company, role, summary — never email, phone or notes), with a sample `find-contacts` call and the exact filtered JSON.
- The Skill is generated from the catalog, carries the app version, and CI fails if a tool changes without regenerating. No core flow may depend on MCP prompts (`who-is-this`, `just-met-someone`, `weekly-review` are mirrored into Skill and tool descriptions).
- Host snippets: copy-paste, one paste to connect, local-only, accompanied by the host's Skill install command; never offered from a macOS translocated path.
- Slim profile: a curated 6–8 tool subset with identical semantics; a slim session calling a full-only tool is refused.
- All new UI: `useTranslation()` with en/fr parity, `DialogDescription` on dialogs, `aria-label` on icon-only buttons, status never colour-only, stable keys, no new `check:components` violations. "MCP" appears only inside technical snippets.

## Technical Decisions

- **Catalog entry shape** (`src/mcp/catalog/`): `name`, `title`, `description`, Zod input schema, class, profile membership (`full`/`slim`), MCP annotations, and a binding to `AgentSurfaceServices` only — never `ServiceContainer`, a repository or `IDatabaseAccess`.
- **Classes:** `read`; `write` (`add-contact`, `update-contact`, `add-note`, `link-contacts`, `record-interaction`, `remove-relation` end-branch only — shipped names kept for host-catalog stability); `propose-only` (`propose-contact`, `propose-batch` ≤500, `emit-envelope`); `merge` (`propose-merge` only, own grant line, never direct); `dismiss-proposal` (accept happens only in the Review Console); `start-personalflow` has no data access.
- **Write modes** are `off`/`propose`/`direct`, default `propose`; `direct` = auto-approved proposal. As of 2026-10-27, `direct` is grantable only to `add-note` and `record-interaction` on an existing contact inside `AgentReadScope`; `add-contact`, `update-contact`, `link-contacts` and the end branch of `remove-relation` stay `propose` under any grant. Clearing a field or shrinking a list is always `propose`. (Enforcement lives in the gate/appliers of Epics 71/77/79; the catalog's classes must not contradict it.)
- **Annotations:** `readOnlyHint: true` for reads; `destructiveHint: true` only for `update-contact` and `remove-relation`; `destructiveHint: false` for additive writes.
- **Registration is pure:** a complete enumeration of the declared profile's catalog that reads neither services nor the consent gate. `tools/list` lists the whole profile regardless of grants (hosts ignore `list_changed`); off tools are refused at call time with `TOOL_OFF`. Gate order: `mcp_enabled` → host grant → tool mode → declared profile.
- **Profile** (`full`/`slim`) is declared by the install artefact via `--profile`; changing it means reinstalling. Rendering of catalog and Skill is per profile.
- **Single shared module** for the closed `AssistantHostId` union (`claude-desktop`, `claude-code`, `codex-cli`, `chatgpt-desktop`, `cursor`, `goose`, `hermes`, `lm-studio`, `anythingllm`, reserved `legacy-unnamed`) and typed error codes (`LEDGER_NOT_RUNNING`, `MCP_DISABLED`, `HOST_NOT_ENABLED`, `CONSENT_REVOKED`, `TOOL_OFF`, `NOT_AVAILABLE_TO_HOSTS`, `RATE_LIMITED`, `PROTOCOL_MISMATCH`, `TIMEOUT`), imported by proxy, dispatcher and renderers. Errors are typed results, never empty success.
- **Retire the old category model:** `MCP_TOOL_CATEGORIES` in `src/mcp/audit.ts` is deleted; class comes from the catalog; the `?? 'read'` fallbacks in `audit.ts` and `collectSkillCatalog.ts` go — an unknown name throws. `serverInfo.version` is stamped from `package.json`.
- **Artefact rendering:** `mcpLaunchConfig.ts` plus the catalog render every artefact. `--host`, `--profile` and the descriptor path are always arguments, never env vars. One renderer per format: `config.toml` (Codex, ChatGPT desktop), `mcpServers` JSON (Claude Code, Cursor, LM Studio, AnythingLLM), Goose YAML (`cmd`/`envs`), Hermes `config.yaml`. Claude plugin layout: `.claude-plugin/plugin.json`, `skills/<name>/SKILL.md`, root `.mcp.json` stdio entry; must pass `claude plugin validate --strict`. Snippets/plugin run the proxy on the installed app binary. No artefact asks for a URL. CI snapshot tests cover every artefact and the Skill.
- **Agent tool naming:** kebab-case verbs, proposal tools start with `propose-`, no `kg:` prefix.
- Settings write goes through `kg:settings:update` returning `{ setting, auditEntryId }`; the bulk settings path audits `mcp_*` keys the same way.

## UX & Interaction Patterns

- No UX contract exists; stories carry PRD-level UX acceptance criteria bound by project a11y/i18n rules.
- **AI Agent Access** panel replaces `MCPSettingsSection` in `IntegrationsPanel.tsx`: master switch "Enable agent access", the data-flow sentence ("PersonalFLOW sends nothing itself. Whatever an assistant reads is sent to that assistant's AI provider." — en/fr pinned by test), slots for per-host settings (71.4), Agent Activity entry (71.6) and the snippet area.
- Enabling opens a consent dialog: what the assistant receives, what it never receives, a "You can" section (turn off any time, see every call in Agent Activity, export data), and a **What does my assistant see?** sample. Turning off states assistants get `MCP_DISABLED` on their next call.
- Per-host step dialog ends with a "Try it: _Show me my PersonalFLOW contacts at Acme_" prompt; copy controls show a 2-second "Copied" state announced via `aria-live`. If access is off, step one reuses 69.9's consent dialog.

## Cross-Story Dependencies

- 69.3 depends on nothing and must land first; Epic 70's dispatcher (70.2) and proxy snapshot (70.5) consume it.
- 69.9 ships together with 71.4 (per-host settings). Its "what does my assistant see" sample may ship as a pinned fixture (snapshot-tested) before 69.3; once the catalog exists it must be rebuilt from catalog + default response filter and the fixture deleted.
- 69.11 waits for Epics 70 and 77 (final catalog) and closes Cut 1; it replaces the Skill generator currently sourced from the live server registry.
- 69.12, then 69.10 ∥ 69.13 (Cut 2) depend on 69.11. The minimal Claude Code/Codex snippet for Cut 1 ships in 70.5, not here. 69.13 records a hands-on result on whether a user-installed plugin's stdio server loads in Claude Desktop Ollama 3P mode; if not, the host matrix offers the fallback (Skill upload plus Settings → Developer stdio entry).
- Downstream consumers: Epic 81 (Skill Pack/evals) needs 69.11 and 69.12; Epic 82 (onboarding/host matrix) needs 69.10 and 69.13; Epic 84 (Zero-Cloud) needs 69.12; 73.3 (`.mcpb`) renders from the same launch config and catalog.
