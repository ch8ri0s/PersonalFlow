# Epic 32 Context: MCP Server — AI Agent Access to PersonalFLOW

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Expose the user's PersonalFLOW contact graph to AI agents (Claude Code, Cursor, Codex and others) as an MCP server, so they can find, add, update, link, de-duplicate and summarise contacts in natural language without opening the desktop app. The relationship data becomes an AI-native resource. Stories 32.1–32.6 are shipped. The epic is now being extended with intelligence tools: `think` (32.7, backlog) and `gap-analysis` (32.8). The `gap-analysis` tool reports what the graph does not know, per contact and across the whole base, using the Epic 49 gap engine as its only source.

## Stories

- Story 32.1: MCP Server Foundation — Headless Boot & Plugin Loader
- Story 32.2: Contacts Plugin — Core Contact Management Tools
- Story 32.3: Relationships Plugin — Link Contacts & Explore Network
- Story 32.4: Maintenance Plugin — Duplicates, Merge & CRM Summary
- Story 32.5: MCP Prompts — AI Agent Workflow Playbooks
- Story 32.6: Settings & Consent — MCP Integration Control in Electron UI
- Story 32.7: Intelligence Plugin — `think` Tool (Synthesized, Cited Answers)
- Story 32.8: Intelligence Plugin — `gap-analysis` Tool (What the Graph Doesn't Know)

## Requirements & Constraints

- Simple tool calls complete in under 2 s. Graph-heavy traversal and synthesis fall under the large-graph traversal budget (under 3 s at 10K entities). `crm-summary` targets 500 ms.
- Every tool validates its input with Zod. Invalid input or an unknown id returns a structured, human-readable error and never crashes the server. Unknown, deleted or non-Contact ids are errors, never an empty "no gaps" success.
- Response fields are snake_case.
- `mcp_enabled` is the outermost gate. When it is off, the server or surface refuses with a clear message and a non-zero or typed error.
- `gap-analysis` accepts an optional `contact_id`:
  - With an id, it returns that contact's `GapSignal[]`: `entity_id`, `gap_type`, `severity`, `description`, `recommended_action`, `confidence`, `days_since`.
  - Without one, it returns the graph-wide rollup with `{ total, open }` per `gap_type`.
  - `description` and `recommended_action` are the English fallbacks meant for MCP.
- `gap-analysis` never passes `staleness_days`. That option is for tests and tooling only.
- The gap computation is deterministic and on-device. It uses no LLM and no AI provider, and no data leaves the machine.

## Technical Decisions

- **Plugin model.** Each plugin declares the services it needs. If a plugin's services are unavailable, the plugin is skipped with a warning and the others still load. Tools consume services only, never repositories or `IDatabaseAccess`.
- **Where the surface is heading.** The architecture retires the headless boot that opens the database (`headlessInit` / `McpAdapter`). It moves MCP to a stdio proxy in front of a single dispatcher in Electron main, built from `AgentSurfaceServices`:
  - The dispatcher runs, in order: Zod validation, rate limit, per-host consent gate, the tool, the response filter, then audit.
  - That pack excludes `IntelligenceServices`. Summaries on this path must be rule-based or precomputed. A deterministic gap path fits; a facade that pulls in AI does not.
  - The headless MCP handle opens the database read-only. Epic 49's gap readers already read timestamps directly from SQLite without writing, so they work on that handle.
- **Tool registration is a pure enumeration.** Registration reads neither services nor the consent gate. `tools/list` returns the profile's full catalog whatever the grants.
- **Writes.** Agent writes are proposals by default. `merge-contacts` and `delete-contact` are not registered; merge is offered only through `propose-merge`. `gap-analysis` is read-only.
- **Gap delegation (Story 32.8).** Per-contact calls delegate to `InsightsService.gapAnalysis`, and the rollup delegates to `InsightsService.gapRollup`. The tool re-implements no gap logic, no predicate and no SQL.
- **Dismissals and snoozes (49.4) are suppression, not deletion.**
  - Gaps the user dismissed or snoozed are left out of per-contact results through `GapAnalysisService`, via an injected `GapDispositionReader` that the MCP container can also construct. The rollup's `open` count applies the same rule.
  - `include_dismissed` returns the unsuppressed list and is not the default.
  - A dismissal lasts only while the gap is continuously present. The latest disposition wins. Dispositions carry over through merges: the survivor reads its losers' dispositions.
- **Reconciling with `crm-summary` (Epic 49 Principle 4).**
  - The rollup's `orphan` count must equal `crm-summary` `orphan_contacts`. A parity test already holds this.
  - `contacts_missing_info` (no email AND no phone, read from properties only) is a different predicate. `gap-analysis` must not reproduce it, reuse it or present it as a gap type.
  - This replaces the old 32.8 wording, which reused `contacts_missing_info` and degraded to "crm-summary-level gaps".
- **Registration (Epic 49 Principle 6).** `gap-analysis` is registered whether or not an AI provider is configured, and it never depends on one.
  - If 32.8 lands in the intelligence plugin beside `think`, the plugin's AI requirement must not hide `gap-analysis`.
  - Either split the services each tool needs, or register `gap-analysis` where a missing AI provider cannot skip it.
- **Shared constants.** The staleness cutoff is `RECENCY_HALF_LIFE_DAYS` (90 days). It is shared on purpose and has no user setting.

## Cross-Story Dependencies

- **32.8 depends on Epic 49, all of it done:**
  - 49.1: `gapAnalysis`.
  - 49.2: `gapRollup`, plus the `crm-summary` column fix.
  - 49.4: the dispositions and the shared suppression rule.
- **32.8 does not need 32.7.** Both are backlog and no intelligence plugin exists yet. Whichever ships first creates `intelligence.plugin.ts`, and the other must respect Principle 6.
- **32.8 changes the `weekly-review` prompt from 32.5.** The prompt's gap figures must come from `gap-analysis`, using the same suppression as the Electron "What to Fix" list.
  - This closes Epic 49 Story 49.5 AC6, which is ledgered in `deferred-work.md` as waiting on 32.8.
  - A parity test between `weekly-review` and the What to Fix list is expected.
  - Core flows must not depend on MCP prompts. The prompt content is also mirrored into the Skill Pack and the tool descriptions.
- **32.7 (`think`) and the chat feature share one natural-language query layer.** Epic 38 owns that shared layer.
- **Epic 32 must eventually move onto the newer surface.** The Agent Surface epics (proxy, `AgentSurfaceServices`, per-host consent, proposals) supersede 32.1's headless boot and 32.6's single toggle. New tools should be shaped so they move onto the ledger dispatcher unchanged.
