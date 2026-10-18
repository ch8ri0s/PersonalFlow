---
epicNumber: 32
title: 'MCP Server — AI Agent Access to PersonalFLOW'
status: 'validated'
dependencies: []
enhancementDependencies:
  - 49 # Profile Gap Analysis — Story 32.8 gap-analysis tool delegates to InsightsService.gapAnalysis / gapRollup / gapReview (Principles 4 and 6)
sourceFile: 'archive/epics-monolith-backup-2026-04-26.md'
addendum: 'Stories 32.7 (`think`) and 32.8 (`gap-analysis`) added 2026-06-14 from gbrain company-brain analysis — draft, additive to the validated 32.1–32.6 baseline'
amendedAt: '2026-10-16 (Story 32.8 shipped: gap-analysis in the maintenance plugin per Epic 49 Principle 6, no contacts_missing_info per Principle 4, structured error instead of crm-summary-level degradation)'
---

## Epic 32: MCP Server — AI Agent Access to PersonalFLOW

AI agents (Claude Code, Cursor, Codex, etc.) can query and update the user's PersonalFLOW contact graph via natural language — through a standalone headless MCP server with a curated plugin architecture. No Electron required. The user's relationship data becomes an AI-native resource.

**FRs covered:** FR60, FR60a–FR60i (new), FR37 (MCP consent), also exercises FR1, FR2, FR4, FR6, FR8, FR12, FR17, FR20, FR21, FR31, FR66, FR68
**NFRs covered:** NFR-I6, NFR-D6, NFR-S7, NFR-D1, NFR-D3, NFR-R1, NFR-S10

### FR Coverage Map (Epic 32)

```
FR60:  Epic 32 — MCP server interface for external LLM clients (primary)
FR60a: Epic 32 (Story 32.1) — Standalone headless Node.js process, no Electron dependency
FR60b: Epic 32 (Story 32.1) — Plugin architecture with declared service dependencies
FR60c: Epic 32 (Story 32.1) — Graceful plugin degradation when service deps unavailable
FR60d: Epic 32 (Story 32.1) — Bootstrap DB creation + pending migrations if DB doesn't exist
FR60e: Epic 32 (Story 32.5) — 3 MCP prompts: just-met-someone, who-is-this, weekly-review
FR60f: Epic 32 (Story 32.2) — add-contact compound workflow (dedup + company + note in one call)
FR60g: Epic 32 (Story 32.2) — Direct markdown note file R/W via NoteFileService
FR37:  Epic 32 (Story 32.6) — MCP consent management in Electron settings (also covered Epic 6)
FR66:  Epic 32 (Story 32.4) — crm-summary tool surfaces graph statistics (also covered Epic 1)
FR68:  Epic 32 (Story 32.6) — Plain-language description of MCP data access before enabling (also covered Epic 6)
FR60h: Epic 32 (Story 32.7) — `think` tool: synthesized, cited answer over the graph with honest gap-disclosure (gbrain "think" vs "search")
FR60i: Epic 32 (Story 32.8) — `gap-analysis` read tool in the maintenance plugin (no AI provider needed, Epic 49 Principle 6): delegates to Epic 49 InsightsService.gapAnalysis per contact, gapRollup + gapReview graph-wide (the What to Fix figures); never reproduces crm-summary contacts_missing_info (Principle 4)
```

---

### Story 32.1: MCP Server Foundation — Headless Boot & Plugin Loader

As a developer,
I want a standalone headless MCP server that boots without Electron, initializes core services, and loads plugins dynamically,
So that AI agents can connect via stdio and discover available tools.

**Acceptance Criteria:**

**Given** I run `node dist-mcp/server.js`
**When** the server starts
**Then** it connects to `~/.personalflow/data/personalflow.db` (or path from `PERSONALFLOW_DB_PATH` env var)
**And** WAL mode and `busy_timeout: 5000` are configured on the DB connection
**And** it logs "PersonalFLOW MCP Server ready — N plugins loaded, M tools registered, P prompts registered"
**And** the process exits cleanly on SIGTERM or stdin close

**Given** the database file does not exist
**When** the server starts for the first time
**Then** it creates the database file at the configured path
**And** runs all pending migrations to bring the schema to current
**And** logs "Database created and initialized at [path]"
**And** the server proceeds normally — user can use PersonalFLOW entirely from Claude Code without launching Electron

**Given** the server boots successfully
**When** an MCP client calls `tools/list`
**Then** it receives a list of all tools from all loaded plugins
**And** each tool has a name, description, and inputSchema
**And** response time is under 200ms

**Given** a plugin's required services are unavailable (e.g., service init failure)
**When** the plugin loader attempts to initialize that plugin
**Then** the plugin is skipped with a warning log
**And** other plugins continue loading and registering normally
**And** `tools/list` returns tools from successfully loaded plugins only

**Given** the Electron app is running simultaneously
**When** the MCP server encounters SQLITE_BUSY on any read or write operation
**Then** it retries automatically via SQLite `busy_timeout: 5000` (both reads and writes)
**And** if still locked after 5s, returns a structured error: `"Database is busy — Electron app may be performing a large operation. Try again in a moment."`
**And** the MCP server process does not crash

**Given** `npm run build:mcp` is executed
**When** the build completes
**Then** `dist-mcp/server.js` exists and is executable
**And** `tsconfig.mcp.json` targets Node.js (no Electron globals)
**And** `npm run typecheck` passes with zero errors
**And** `npm run lint` passes with zero warnings

**Tasks:**

- [ ] 1.1: Create `tsconfig.mcp.json` extending base config, targeting Node.js, output to `dist-mcp/`
- [ ] 1.2: Add `build:mcp` script to `package.json`
- [ ] 1.3: Create `src/mcp/types.ts` — `MCPPlugin` interface, `ServiceContainer` type, `MCPToolDefinition`, `MCPPromptDefinition`
- [ ] 1.4: Create `src/mcp/headlessInit.ts` — init DB (WAL + busy_timeout), RepositoryManager, EntityServiceFacade, RelationshipServiceFacade, SearchServiceFacade, DuplicateDetectionService, EntityMergeService + sub-services, SettingsService, NoteFileService; skip all Electron/AI/OAuth services
- [ ] 1.5: Create `src/mcp/plugins/base.plugin.ts` — abstract base class implementing `MCPPlugin` interface
- [ ] 1.6: Create `src/mcp/server.ts` — entry point: run headlessInit, read `mcp_enabled` setting via SettingsService (exit with clear message if disabled), scan plugins dir, load plugins, register tools + prompts via `@modelcontextprotocol/sdk`, start stdio transport
- [ ] 1.7: Write unit tests for `headlessInit.ts` (real SQLite, `vi.unmock()` pattern)
- [ ] 1.8: Write integration tests for plugin loader (mock plugins, verify registration + graceful skip)
- [ ] 1.9: Write E2E test: server boots, `tools/list` returns expected count, server shuts down cleanly

---

### Story 32.2: Contacts Plugin — Core Contact Management Tools

As an AI agent user,
I want to add, find, view, update contacts and add notes through natural language commands,
So that I can manage my PersonalFLOW contact graph from Claude Code without opening the desktop app.

**Acceptance Criteria:**

**Given** the MCP server is running
**When** I call `add-contact` with `first_name: "Marie"`, `last_name: "Dupont"`, `company: "Acme"`, `how_we_met: "Paris conference 2025"`, `note: "Interested in our product"`
**Then** a contact entity is created in the Knowledge Graph
**And** an Acme company entity is created if it doesn't exist
**And** a `works_at` relation is created between Marie and Acme
**And** a markdown note file is created at the notes path with the content including `how_we_met` and `note`
**And** the response includes `contact.id`, `company_created: true`, `note_created: true`
**And** operation completes in under 2s (NFR-I6 — compound workflow: dedup check + entity creation + relation + file write)

**Given** I call `add-contact` with `duplicate_handling: "check"` and a contact similar to an existing one
**When** the tool executes
**Then** the response includes `duplicates_found` array with similarity scores
**And** the contact is NOT created automatically — the agent must decide how to proceed
**And** if `duplicate_handling: "create_anyway"` is passed, the contact is created without checking

**Given** I call `find-contacts` with `query: "Marie"`
**When** the search executes
**Then** it searches name, email, company, tags, and note content
**And** returns a list with `id`, `first_name`, `last_name`, `company`, `job_title`, `tags`, `emails`
**And** response time is under 200ms (NFR-P2)
**And** defaults to 20 results maximum

**Given** I call `get-contact` with a valid `id`
**When** the tool executes
**Then** it returns full profile: all fields, all relationships with context, full markdown note content, and stats
**And** `notes` field contains the raw markdown from the contact's `.md` file (or empty string if no note file)

**Given** I call `update-contact` with `id` and changed fields
**When** the tool executes
**Then** only the specified fields are updated (partial update)
**And** unspecified fields are unchanged
**And** the response includes the updated contact

**Given** I call `add-note` with `contact_id`, `content: "# Follow-up\nCall scheduled for next week"`, `heading: "2026-03-17"`
**When** the tool executes
**Then** the content is appended to the contact's `.md` note file with a timestamp header
**And** if the note file doesn't exist, it is created
**And** the response confirms success with the contact's name

**Given** any tool receives invalid input (missing required field, invalid ID)
**When** the tool executes
**Then** it returns a structured error with a clear human-readable message
**And** the MCP server does not crash

**Tasks:**

- [ ] 2.1: Create `src/mcp/plugins/contacts/tools/addContact.ts` — Zod input schema + handler calling ContactWorkflow + EntityServiceFacade + NoteFileService
- [ ] 2.2: Create `src/mcp/plugins/contacts/tools/findContacts.ts` — Zod input schema + handler calling SearchServiceFacade
- [ ] 2.3: Create `src/mcp/plugins/contacts/tools/getContact.ts` — Zod input schema + handler calling EntityServiceFacade + RelationshipServiceFacade + NoteFileService
- [ ] 2.4: Create `src/mcp/plugins/contacts/tools/updateContact.ts` — Zod input schema + handler calling EntityServiceFacade
- [ ] 2.5: Create `src/mcp/plugins/contacts/tools/addNote.ts` — Zod input schema + handler calling NoteFileService
- [ ] 2.6: Create `src/mcp/plugins/contacts/contacts.plugin.ts` — declares `requiredServices`, registers 5 tools
- [ ] 2.7: Write unit tests for each tool handler (mocked services)
- [ ] 2.8: Write E2E test: `add-contact` → `find-contacts` → `get-contact` round trip with real DB

---

### Story 32.3: Relationships Plugin — Link Contacts & Explore Network

As an AI agent user,
I want to link two contacts with typed relationship context and explore a contact's network,
So that the "who knows who and how" core of PersonalFLOW is accessible from Claude Code.

**Acceptance Criteria:**

**Given** the MCP server is running
**When** I call `link-contacts` with `from_id`, `to_id`, `type: "met_at"`, `context: "Web Summit 2025"`
**Then** a typed relation is created between the two contacts in the Knowledge Graph
**And** the response includes `relation.id`, `type`, `from.name`, `to.name`, and `context`
**And** if either ID does not exist, a structured error is returned (not a crash)

**Given** I call `link-contacts` with `type: "colleague"` and no context
**When** the tool executes
**Then** the relation is created with `context: null`
**And** the response confirms the link

**Given** I call `get-network` with a valid `contact_id` and `depth: 1`
**When** the tool executes
**Then** it returns all direct connections (degree 1) with relationship type and context
**And** each connection includes `contact.id`, `contact.first_name`, `contact.last_name`, `contact.company`
**And** response time is under 1s for contacts with up to 100 connections

**Given** I call `get-network` with `depth: 2`
**When** the tool executes
**Then** it returns both direct connections (degree 1) and their connections (degree 2)
**And** each result includes `degree: 1` or `degree: 2`
**And** the center contact is not included in the results
**And** response time is under 3s for graphs with up to 10K entities (NFR-P4 — depth-2 traversal is a graph-heavy operation; NFR-I6's <2s target applies to simple tool calls; depth-2 is explicitly exempted and governed by NFR-P4)

**Given** I call `link-contacts` with a `type` not in the allowed enum
**When** the tool executes
**Then** Zod validation returns a clear error listing the allowed values
**And** no relation is created

**Tasks:**

- [ ] 3.1: Create `src/mcp/plugins/relationships/tools/linkContacts.ts` — Zod input schema with `type` enum + handler calling RelationshipServiceFacade
- [ ] 3.2: Create `src/mcp/plugins/relationships/tools/getNetwork.ts` — Zod input schema + handler calling RelationshipServiceFacade network traversal
- [ ] 3.3: Create `src/mcp/plugins/relationships/relationships.plugin.ts` — declares `requiredServices`, registers 2 tools
- [ ] 3.4: Write unit tests for both tool handlers (mocked services)
- [ ] 3.5: Write E2E test: `add-contact` (x2) → `link-contacts` → `get-network` round trip with real DB

---

### Story 32.4: Maintenance Plugin — Duplicates, Merge & CRM Summary

As an AI agent user,
I want to detect duplicates, merge contacts, and get a summary of my CRM health,
So that I can keep my PersonalFLOW contact graph clean from Claude Code.

**Acceptance Criteria:**

**Given** the MCP server is running
**When** I call `find-duplicates` with no arguments
**Then** it scans the full contact base for potential duplicates
**And** returns groups of likely duplicates with `similarity_score` per contact
**And** each group includes a `suggested_winner` (ID of most complete record)
**And** response time is under 30s for 1K entities (NFR-P9)

**Given** I call `find-duplicates` with a specific `contact_id`
**When** the tool executes
**Then** it finds contacts similar to that specific contact only
**And** returns matching groups with scores above the configured `threshold` (default 0.7)

**Given** I call `merge-contacts` with `winner_id`, `loser_id`, and `preview: true`
**When** the tool executes
**Then** it returns what the merged contact would look like without actually merging
**And** shows `relationships_transferred` count and `notes_merged: true/false`
**And** no data is modified

**Given** I call `merge-contacts` with `winner_id` and `loser_id` (no preview)
**When** the tool executes
**Then** the merge is atomic — either completes fully or rolls back (NFR-D3)
**And** all relationships from `loser_id` are transferred to `winner_id`
**And** note files are merged (loser's content appended to winner's file)
**And** `loser_id` entity is soft-deleted (`is_current: 0`)
**And** the response includes the merged contact and `undo_available: true` (snake_case — consistent with all other tool response fields)
**And** operation completes atomically within a single transaction

**Given** I call `crm-summary` with no arguments
**When** the tool executes
**Then** it returns `total_contacts`, `total_companies`, `total_relationships`
**And** `recent_contacts` — last 5 contacts added (with `created_at`)
**And** `top_tags` — top 5 tags by frequency
**And** `orphan_contacts` — count of contacts with zero relationships
**And** `contacts_missing_info` — count with no email AND no phone
**And** response time is under 500ms (product decision — aggregate queries, within NFR-I6 <2s envelope)

**Tasks:**

- [ ] 4.1: Create `src/mcp/plugins/maintenance/tools/findDuplicates.ts` — Zod input schema + handler calling DuplicateDetectionService
- [ ] 4.2: Create `src/mcp/plugins/maintenance/tools/mergeContacts.ts` — Zod input schema + handler calling EntityMergeService (with preview mode)
- [ ] 4.3: Create `src/mcp/plugins/maintenance/tools/crmSummary.ts` — Zod input schema + handler calling EntityServiceFacade + RelationshipServiceFacade aggregate queries
- [ ] 4.4: Create `src/mcp/plugins/maintenance/maintenance.plugin.ts` — declares `requiredServices`, registers 3 tools
- [ ] 4.5: Write unit tests for each tool handler (mocked services)
- [ ] 4.6: Write E2E test: `add-contact` (x2 duplicates) → `find-duplicates` → `merge-contacts` round trip with real DB
- [ ] 4.7: Write unit test for `crm-summary` response shape and field accuracy

---

### Story 32.5: MCP Prompts — AI Agent Workflow Playbooks

As an AI agent user,
I want structured workflow prompts that guide me through common PersonalFLOW tasks,
So that I can accomplish multi-step contact management workflows with a single natural language command.

**Acceptance Criteria:**

**Given** the MCP server is running
**When** an MCP client calls `prompts/list`
**Then** it receives 3 prompts: `just-met-someone`, `who-is-this`, `weekly-review`
**And** each prompt has a `name`, `description`, and `arguments` array
**And** `just-met-someone` requires `person_name` (string) and `context` (string), with optional `details`
**And** `who-is-this` requires `person_name` (string)
**And** `weekly-review` has no required arguments

**Given** the client calls `prompts/get` with `name: "just-met-someone"` and arguments `person_name: "Sophie Martin"`, `context: "Paris AI meetup"`
**When** the prompt is rendered
**Then** the generated prompt instructs the AI to: check if Sophie exists (`find-contacts`), create her with `how_we_met` context if not found (`add-contact`), link to any people mentioned (`link-contacts`), add a note (`add-note`), and show the final profile (`get-contact`)
**And** the prompt references specific tool names by their MCP identifiers

**Given** the client calls `prompts/get` with `name: "who-is-this"` and `person_name: "Thomas Leroy"`
**When** the prompt is rendered
**Then** the generated prompt instructs the AI to: search for Thomas (`find-contacts`), fetch full profile (`get-contact`), explore his network (`get-network`), then summarize who he is, how you know him, key notes, and shared connections
**And** the prompt includes fallback instructions if multiple matches are found

**Given** the client calls `prompts/get` with `name: "weekly-review"`
**When** the prompt is rendered
**Then** the generated prompt instructs the AI to: get CRM summary (`crm-summary`), scan for duplicates (`find-duplicates`), surface orphan contacts and contacts missing info, and produce a prioritized action list
**And** the prompt produces a structured review report

**Given** `prompts/list` is called
**When** the contacts, relationships, and maintenance plugins are all loaded
**Then** all 3 prompts are available
**And** if any plugin fails to load, its associated prompts are omitted from the list

**Given** `prompts/get` is called with a required argument missing (e.g., `just-met-someone` without `person_name`)
**When** the prompt is evaluated
**Then** a structured MCP error is returned clearly stating which argument is required
**And** no partial prompt is rendered

**Tasks:**

- [ ] 5.1: Create `src/mcp/plugins/contacts/prompts/justMetSomeone.ts` — prompt definition with argument schema (`person_name` required, `context` required, `details` optional) and template string
- [ ] 5.2: Create `src/mcp/plugins/contacts/prompts/whoIsThis.ts` — prompt definition with argument schema and template string
- [ ] 5.3: Create `src/mcp/plugins/maintenance/prompts/weeklyReview.ts` — prompt definition (no args) and template string; registered from `maintenance.plugin.ts` since it depends on `crm-summary` and `find-duplicates`
- [ ] 5.4: Register prompts in respective plugin `getPrompts()` methods
- [ ] 5.5: Write unit tests: `prompts/list` returns 3 prompts with correct metadata; `prompts/get` renders correct template with argument substitution
- [ ] 5.6: Verify prompt template tool references match actual registered tool names (integration test)

---

### Story 32.6: Settings & Consent — MCP Integration Control in Electron UI

As a PersonalFLOW user,
I want to view and manage the MCP server integration from the Electron settings panel,
So that I understand what data AI agents can access and can revoke access if needed.

**Acceptance Criteria:**

**Given** I open Settings → Integrations
**When** the page loads
**Then** I see an "AI Agent Access (MCP)" section with a toggle (enabled/disabled)
**And** the toggle shows the current state of MCP server availability
**And** a plain-language description explains what data AI agents can access via MCP (FR68)

**Given** the MCP section is visible
**When** I view the configuration details
**Then** I see the MCP server binary path (`dist-mcp/server.js`)
**And** I see the `mcp.json` snippet I need to add to Claude Code (copyable)
**And** I see the `PERSONALFLOW_DB_PATH` env var value pre-filled with my actual DB path

**Given** I enable MCP in settings
**When** the toggle is turned on
**Then** the consent is recorded (per FR37 — independent per integration)
**And** an audit log entry is created: "MCP server access enabled by user" (NFR-S9)
**And** a confirmation message explains that AI agents can now read and write contact data

**Given** I disable MCP in settings
**When** the toggle is turned off
**Then** the consent is revoked (FR37)
**And** an audit log entry is created: "MCP server access disabled by user"
**And** the UI shows a note that any running MCP server process must be restarted for changes to take effect

**Given** MCP is disabled in settings and the MCP server binary is started
**When** `headlessInit.ts` reads the `mcp_enabled` setting
**Then** the server exits immediately with a clear message: "PersonalFLOW MCP server is disabled. Enable it in Settings → Integrations → AI Agent Access."
**And** the exit code is non-zero so Claude Code shows an error rather than hanging

**Given** I view the MCP settings section
**When** the page renders
**Then** all text uses translation keys (i18n — no hardcoded strings)
**And** the section is keyboard-navigable (NFR-A1)
**And** the toggle has an accessible label (NFR-A2)

**Tasks:**

- [ ] 6.1: Add `mcp_enabled` field to settings schema and `SettingsService` — default value is `true` (MCP is opt-in by awareness, not opt-in by install; users who never touch settings get a working MCP server). Document default in settings migration and `SettingsService` so server never encounters an absent key.
- [ ] 6.2: Add i18n keys to `en.json` and `fr.json` for all MCP settings UI strings
- [ ] 6.3: Create `MCPSettingsSection` React component in the Integrations settings panel
- [ ] 6.4: Add `mcp.json` snippet generator (pre-filled with user's actual DB path)
- [ ] 6.5: Wire MCP toggle to `SettingsService` via IPC (`kg:settings:update`)
- [ ] 6.6: Add audit log entries on MCP enable/disable
- [ ] 6.7: Write unit tests for `MCPSettingsSection` component (toggle state, i18n keys, aria labels)
- [ ] 6.8: Verify `npm run typecheck`, `npm run lint`, `npm run test:unit` all pass

---

<!-- Stories 32.7–32.8 added 2026-06-14 from gbrain company-brain analysis. Additive to the validated 32.1–32.6 baseline. 32.7 is draft; 32.8 shipped 2026-10-16 in the maintenance plugin. -->

### Story 32.7: Intelligence Plugin — `think` Tool (Synthesized, Cited Answers)

As an AI agent user,
I want a `think` tool that answers a natural-language question by synthesizing across my contact graph with explicit citations and honest gaps,
So that I get the actual answer with verifiable sources — the way gbrain's `think` differs from raw `search`.

**FRs covered:** FR60h
**Depends on:** Story 32.1 (server foundation + plugin loader). **Note:** requires `headlessInit.ts` to optionally construct an AI provider (extends Story 32.1's service set, which currently skips AI) — gated by graceful degradation.

**Acceptance Criteria:**

**Given** the MCP server is running and an AI provider is available
**When** I call `think` with `question: "who do I know at Sequoia?"`
**Then** the tool runs hybrid retrieval via `SearchServiceFacade` (FTS5 + vector + RRF) to gather candidate entities and observations
**And** synthesizes a natural-language answer via `AIProviderManager` (Ollama → Transformers.js fallback)
**And** returns `answer` plus a `citations` array where each citation includes `entity_id`, `name`, and the supporting observation/snippet
**And** every factual claim in the answer is backed by at least one citation (no uncited assertions)

**Given** a question with no supporting data in the graph
**When** `think` executes
**Then** the answer explicitly states the gap (e.g., "I don't have anyone linked to Sequoia") rather than fabricating an answer (honest uncertainty)
**And** `citations` is an empty array

**Given** the local AI provider is unavailable (model fails to load / headless init skipped AI)
**When** `think` is called
**Then** the tool returns a structured error explaining that synthesis requires an AI provider and how to enable it — the server does not crash
**And** if `AIProviderManager` has any working tier, it is used per the existing fallback chain

**Given** a simple question
**When** `think` executes
**Then** it completes within the NFR-I6 envelope; graph-heavy synthesis over large result sets is governed by the NFR-P4 traversal exemption (consistent with Story 32.3's depth-2 carve-out)

**Given** the NL retrieval/answer layer
**When** `think` is implemented
**Then** it reuses the shared NL query patterns flagged in Epic 38 NFR-AC8 (chat + MCP share one query layer — no divergent implementation)

**Tasks:**

- [ ] 7.1: Extend `headlessInit.ts` to optionally initialize `AIProviderManager` (Transformers.js path works headless; Ollama used if running); expose availability flag for graceful degradation
- [ ] 7.2: Create `src/mcp/plugins/intelligence/tools/think.ts` — Zod input schema (`question`, optional `max_sources`) + handler: `SearchServiceFacade` retrieval → `AIProviderManager` synthesis → citation assembler
- [ ] 7.3: Citation assembler — map each claim-supporting entity/observation into `{ entity_id, name, snippet }`; enforce "no uncited claim" in the synthesis prompt
- [ ] 7.4: Honest-gap behavior — empty retrieval yields an explicit "I don't know" answer, not a hallucination
- [ ] 7.5: Create `src/mcp/plugins/intelligence/intelligence.plugin.ts` — declares `requiredServices` (Search, AI provider), registers `think`; graceful skip if AI unavailable (FR60c)
- [ ] 7.6: Unit tests (mocked Search + AI), including the no-data honest-gap path and provider-unavailable error path
- [ ] 7.7: E2E test — seed graph, `think` returns answer + non-empty citations; empty-graph `think` returns honest gap

---

### Story 32.8: Maintenance Plugin — `gap-analysis` Tool (What the Graph Doesn't Know)

As an AI agent user,
I want a `gap-analysis` tool that reports what is missing or stale for a contact or across my whole base,
So that the AI can tell me what to go find, not only what is already known.

**FRs covered:** FR60i
**Depends on:** Story 32.1 (server foundation); Epic 49 Stories 49.1, 49.2, 49.4, 49.5 (`InsightsService.gapAnalysis`, `gapRollup`, dispositions, `gapReview`). **Single source of truth** — this tool delegates, it does not re-implement gap logic.
**Placement (Epic 49 Principle 6):** registered in the maintenance plugin beside `crm-summary`, behind `read` consent, whether or not an AI provider exists — not in an AI-gated intelligence plugin. `insightsService` is an optional container member, not a plugin requirement.
**Spec:** `_bmad-output/implementation-artifacts/spec-32-8-intelligence-plugin-gap-analysis-tool.md`

**Acceptance Criteria:**

**Given** the MCP server is running and I call `gap-analysis` with a valid `contact_id`
**When** the tool executes
**Then** it delegates to Epic 49 `InsightsService.gapAnalysis(contact_id)` and returns `{ contact_id, gaps }`, gaps the user dismissed or snoozed left out
**And** each gap includes `gap_type`, `severity`, `description`, `recommended_action`, `confidence` and `days_since` (snake_case)

**Given** I call `gap-analysis` with no `contact_id`
**When** the tool executes
**Then** it returns `{ total, open }` per `gap_type` from `gapRollup` and a page of the prioritized What to Fix list from `gapReview` (`page_size` default 25, max 50)
**And** `orphan.total` equals `crm-summary` `orphan_contacts`; `contacts_missing_info` is not reproduced, reused or returned (Epic 49 Principle 4)

**Given** `InsightsService` could not be constructed in `headlessInit.ts`
**When** `gap-analysis` is called
**Then** it returns a structured error saying gap analysis is unavailable — no partial `crm-summary`-level figures
**And** the server and the plugin's other tools keep working

**Given** the `weekly-review` prompt (Story 32.5)
**When** it surfaces gaps
**Then** it calls `gap-analysis` and states no other definition of missing data (parity with the Electron "What to Fix" surface, Epic 49 Story 49.5 AC6)

**Given** an unknown, soft-deleted or non-Contact `contact_id`
**When** the tool executes
**Then** a structured error naming the id is returned (no crash, never "no gaps")

**Tasks:**

- [x] 8.1: Create `src/mcp/plugins/maintenance/tools/gapAnalysis.ts` — Zod input schema (optional `contact_id`, `page`, `page_size`) + handler delegating to `InsightsService.gapAnalysis` / `gapRollup` / `gapReview`
- [x] 8.2: `headlessInit.ts` constructs `InsightsService` (deterministic, no AI) as the optional `ServiceContainer.insightsService`; a construction failure logs to stderr and leaves it undefined
- [x] 8.3: Register `gap-analysis` in `maintenance.plugin.ts` as a `read` tool; add it to `MCP_TOOL_CATEGORIES`; regenerate the skill
- [x] 8.4: Update `weekly-review` prompt (Story 32.5) to draw its gap step from `gap-analysis`
- [x] 8.5: Unit tests — per-contact delegation, graph-wide shape, paging bounds, service-missing error, invalid-id error
- [x] 8.6: Integration test (`tests/integration/mcp/mcp-gap-analysis.test.ts`, real SQLite, read-only under another writer) — seeded gap types, dismissal suppression (`open` vs `total`), `orphan` parity with `crm-summary`, What to Fix list parity, no writes

---
