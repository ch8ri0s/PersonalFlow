# Epic 69 Context: One Command Surface for Every AI Agent

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Define every agent-facing tool exactly once, in an agent catalog, and render everything else from it: MCP tool registration, the stdio proxy's build-time catalog snapshot, the Skill (one per profile), and every install artefact (per-host snippets, Claude plugin). This way, the tool list a host sees, the Skill's instructions, and the install configs can never disagree. The epic also adds the single **AI Agent Access** Settings panel with the master switch, which hosts the per-host settings from Epic 71. Story 69.3 (the catalog) comes first because the dispatcher (70.2) and the proxy snapshot (70.5) read it. The other stories render from the final catalog. Stories 69.1, 69.2 and 69.4–69.8 are retired, and their numbers are never reused.

## Stories

- Story 69.3: Define every agent command once, in a catalog
- Story 69.9: Manage AI agent access from one Settings panel
- Story 69.10: Connect a specific AI agent step by step
- Story 69.11: The Skill follows the agent catalog, per profile
- Story 69.12: Slim tool profile for local hosts
- Story 69.13: Claude plugin for Claude Desktop third-party mode

## Requirements & Constraints

- **One catalog, drift-tested.** Every tool has exactly one catalog entry. When a tool has no entry, or an entry has no registering plugin, CI fails and names the orphan. Any rendered surface that disagrees with the catalog also fails CI. This includes the Settings panel's sample call once the catalog exists.
- **No merge or delete on the surface.** `delete-contact`, the delete branch of `remove-relation` and `merge-contacts` are never registered. Calls to those names, or to any other unregistered name, are refused with `NOT_AVAILABLE_TO_HOSTS` and audited with the reason "not available to hosts". Merge exists only as the later `propose-merge`.
- **Ending a relation is a write, not a delete.** `remove-relation` requires `ended_on`. A call without it gets `INVALID_INPUT` and a message saying that deleting a relation is done in the app.
- **Unknown names fail loudly.** A tool's class comes only from the catalog. Lookups of an unknown name throw. They never silently default to `read`.
- **Version stamping.** `serverInfo.version` and the Skill's `metadata.version` come from the app version in `package.json`, never from a hard-coded value.
- **Master switch.** `mcp_enabled` is the outermost gate and defaults to off. Turning it on or off is audit-logged. Before enabling, the user sees in plain language what an assistant receives under the default grant (name, company, role, summary; no email, phone or notes), with a sample `find-contacts` call and its exact filtered JSON.
- **Skill.** The Skill is rendered from the catalog and carries the app version. It mirrors the MCP prompts `who-is-this`, `just-met-someone` and `weekly-review`, so no flow depends on MCP prompts. It tells the assistant what to say for each typed error code. A sync test fails when a tool is added, removed or renamed without regenerating the Skill.
- **Profiles.** The profile is `full` or `slim`. Slim is a curated subset of about 6–8 of the same tools, with the same semantics. A slim session that calls a full-only tool is refused with `NOT_AVAILABLE_TO_HOSTS`.
- **Quality gates.** Diff coverage must be ≥80%. Snapshot tests are required for the catalog (names, input schemas, descriptions) and for every rendered artefact. i18n parity is required in en and fr. `check:components` must report no new violations.

## Technical Decisions

- **Catalog location and shape.** The catalog lives in `src/mcp/catalog/`. Each entry holds:
  - `name`, `title`, `description` and a Zod input schema;
  - a class: `read`, `write`, `propose-only`, `merge` or `dismiss-proposal`. `start-personalflow` has no data access;
  - profile membership (`full` and/or `slim`);
  - MCP annotations;
  - a binding to `AgentSurfaceServices` only, never to `ServiceContainer`, repositories or `IDatabaseAccess`.
- **Annotations.** Read tools get `readOnlyHint: true`. Only `update-contact` and `remove-relation` get `destructiveHint: true`. Additive writes get `destructiveHint: false`.
- **Write classes and their final members.**
  - `write`: `add-contact`, `update-contact`, `add-note`, `link-contacts`, `record-interaction`, `remove-relation` (end branch only).
  - `propose-only`: `propose-contact`, `propose-batch` (≤500), `emit-envelope`.
  - `merge`: `propose-merge`, which has its own grant line and is never direct.
  - `dismiss-proposal`.
- **Tool names.** The shipped names stay for host-catalog stability. `record-interaction` is the architecture's "add-interaction", and `remove-relation` is its "end-relation". Agent tool names are kebab-case verbs, proposal tools start with `propose-`, and agent tools never carry a `kg:` prefix.
- **Registration is pure.** It is a complete enumeration of the declared profile's catalog and reads neither services nor the consent gate. `tools/list` returns the whole profile catalog whatever the grant, because hosts ignore list-changed notifications. Tools that are switched off are refused at call time with `TOOL_OFF`.
- **Shared identifiers in one module.** The proxy, dispatcher and renderers all import these from one module:
  - the `AssistantHostId` closed union: `claude-desktop`, `claude-code`, `codex-cli`, `chatgpt-desktop`, `cursor`, `goose`, `hermes`, `lm-studio`, `anythingllm`, plus the reserved `legacy-unnamed`;
  - the typed agent error codes: `LEDGER_NOT_RUNNING`, `MCP_DISABLED`, `HOST_NOT_ENABLED`, `CONSENT_REVOKED`, `TOOL_OFF`, `NOT_AVAILABLE_TO_HOSTS`, `RATE_LIMITED`, `PROTOCOL_MISMATCH`, `TIMEOUT`.

  Errors are typed codes in the tool result, never an empty success.
- **Legacy removals in 69.3.** Delete the `MCP_TOOL_CATEGORIES` map and the `?? 'read'` fallbacks in the MCP audit module and in the Skill catalog collector. Delete the tool files and tests for the unregistered tools.
- **Dispatch context.** The catalog feeds a single dispatcher in Electron main. It runs, in order: Zod validation → rate limit → consent gate (`mcp_enabled` → host grant → tool mode → declared profile) → tool → response filter → audit. Catalog entries never redact fields; redaction belongs to the response filter.
- **Proxy constraints.** The proxy serves a build-time catalog snapshot when the ledger is down. It is a pure-JS single-file bundle with no imports from services or repositories, so the catalog module it reads must be importable without pulling services in.
- **Artefacts.** `mcpLaunchConfig.ts` plus the catalog render every artefact:
  - Snippet formats: `config.toml` (Codex, ChatGPT desktop), `mcpServers` JSON (Claude Code, Cursor, LM Studio, AnythingLLM), Goose YAML, and Hermes `config.yaml`.
  - Claude plugin layout: `.claude-plugin/plugin.json`, `skills/<name>/SKILL.md`, and a root `.mcp.json` stdio entry.
  - `--host`, `--profile` and the descriptor path are always arguments, never environment variables.
  - Rendering is refused while the app runs from a translocated path. Snippets are local-only, and no artefact asks for a URL.

## UX & Interaction Patterns

- The **AI Agent Access** panel replaces `MCPSettingsSection` in `IntegrationsPanel.tsx`. "MCP" appears only inside technical snippets.
- The panel shows the data-flow sentence: "PersonalFLOW sends nothing itself. Whatever an assistant reads is sent to that assistant's AI provider." The en and fr strings are pinned by a test.
- The enable flow opens a consent dialog with a `DialogDescription` covering:
  - what an assistant receives and never receives;
  - a "You can" section: turn off any time, see calls in Agent Activity, export your data;
  - **What does my assistant see?**, which shows the sample call.
- The success message names and links the audit entry. If the audit write fails, the setting is still saved and the panel says the audit entry could not be recorded. When access is off, the panel says assistants get `MCP_DISABLED` on their next call.
- Host step dialogs render from the same renderer and end with a "Try it" prompt. Copy controls show a 2-second "Copied" state, announced through `aria-live`. If access is off, the first step reuses the consent dialog.
- Standard rules apply: `useTranslation()` everywhere, `aria-label` on icon-only buttons, status never shown by colour alone, and stable keys.

## Cross-Story Dependencies

- **69.3 depends on nothing.** It is at the head of Cut 1, in parallel with 70.7 and 80.1. 70.1, 70.2 (dispatcher), 70.5 (proxy snapshot) and 71.1's successors consume its catalog, `AssistantHostId` and error codes.
- **69.9 ships with 71.4** (per-host settings) and hosts the entries to 71.6 (Agent Activity) and the snippet area (70.5, 69.10). It may ship first on a pinned fixture sample. Once 69.3 lands, the sample is rebuilt from the catalog and the default filter, and the fixture is deleted.
- **69.11 closes Cut 1.** It waits until the catalog is final, after Epics 70 and 77, and 70.8 retires the headless registry.
- **69.12 → 69.10 ∥ 69.13 are Cut 2.** They depend on 69.11. 69.12 uses the catalog's profile membership and the gate (71.3). 69.13 records a hands-on 3P-mode loading test, with the Skill upload plus a Developer stdio entry as the fallback.
- **Downstream consumers.** Epics 73 (`.mcpb`), 81 (eval harness), 82 (onboarding) and 84 (Zero-Cloud) build on 69.10–69.13.
