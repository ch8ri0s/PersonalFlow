# ADR-013: External Agent Surface — Naming the Outbound Boundary

**Status:** Proposed. The 2026-10-03 amendment below moves this to Accepted once it is signed off before PRD Cut 1 merges (PRD FR-34).
**Date:** 2026-05-19 (amended 2026-07-17, 2026-10-03)
**Deciders:** Architecture Team
**Related:** ADR-006 (Data Connector Architecture), ADR-007 (Host-Governed Connector Runtime), ADR-008 (Architecture Governance), ADR-011 (Plugin and Data Connector Layered Extension Model), ADR-012 (Vector Index as Internal Projection)
**Companion docs:** `docs/00-vision/2026-05-19-mcp-exposed-kg-discovery.md`, `docs/05-implementation/2026-05-19-mcp-exposed-kg-implementation-plan.md`, `docs/05-implementation/2026-05-19-mcp-exposed-kg-security-spec.md`, `docs/05-implementation/2026-05-19-mcp-exposed-kg-architecture-spec.md`

## Context

PersonalFLOW already ships an MCP (Model Context Protocol) server at `src/mcp/` that exposes 15 tools and prompts to external coding agents. Today, this surface is treated by the codebase as a runtime adapter (`McpAdapter` over `CoreServiceRegistry`) without an explicit architectural name. ADR-008 references `McpAdapter` only as an approved construction site for the composition-root gate; no broader layer concept exists.

Three pieces of new context force the question:

1. The 2026-05-19 discovery doc (`docs/00-vision/2026-05-19-mcp-exposed-kg-discovery.md`) proposes promoting MCP-exposed KG as a strategic surface — "PersonalFLOW as the memory layer for AI agents" — which makes the layer load-bearing for product positioning.
2. The companion implementation plans for hybrid search (PR #466) and sqlite-vec native KNN (PR #467) materially change the latency and quality profile of `kg:search`, the primary MCP read tool. The MCP server is a consumer of the new infrastructure; its sequencing depends on it.
3. The existing MCP surface includes **write tools** (`add-contact`, `update-contact`, `merge-contacts`, `add-note`, `link-contacts`) inherited from Stories 32.1–32.6. The discovery doc's "read-only at v1" position is incompatible with the shipped tool set, requiring an explicit decision: freeze writes, remove writes, or accept writes-with-extra-guardrails.

Without a named layer, this work proceeds as a series of ad-hoc patches. With one, the layer becomes governable by the existing ADR-008 mechanisms.

The Plugin layer (ADR-011) and Data Connector layer (ADR-006/007) are **in-bound** abstractions — the application receives lifecycle calls and external data through them. The MCP server inverts this: it is the application acting as a server for external processes. The existing two-layer extension model has no slot for this role.

## Decision

PersonalFLOW formally names a third extension-related layer: the **External Agent Surface**.

### 1. Definition

The External Agent Surface is a host-governed outbound boundary that exposes a controlled, read-biased projection of the Knowledge Graph and selected workflow operations to external processes (typically AI agents) over a transport the host owns end-to-end.

The current External Agent Surface has one port:
- **MCP stdio port** — `src/mcp/server.ts` + plugins under `src/mcp/plugins/`, packaged via `build:mcp`, launched via `scripts/start-mcp-server.cjs`.

### 2. Boundary properties

- Owned by the composition root via `McpAdapter` over `CoreServiceRegistry`.
- Consumes the `ServiceContainer` projection of `McpServices`. Does **not** reach into repositories, the FTS index, the vector index, or `IDatabaseAccess` directly.
- Operates **out-of-process** from the Electron main process; the boundary is a process boundary, not just an IPC channel. The Electron main process is not assumed to be running.
- Stays **default-off**. The `mcp_enabled` setting in `AppSettingsService` (`src/services/kg/settings/appSettings/AppSettingsService.ts:483`) is the single gate.
- All consent changes are audit-logged via `AuditLogService.logEvent('consent_change', ...)` (`src/electron/handlers/migrated/settingsHandlers.ts:122`).

### 3. Capability pack

The External Agent Surface consumes only the services in `McpServices` (`src/core/composition/types.ts`):
- `infrastructure.db`, `infrastructure.repositoryManager`, `infrastructure.transactionManager`
- `kgCore.entityService`, `kgCore.relationshipService`, `kgCore.searchService`
- `userSettings.settingsService`
- `workflows.entityMergeService`, `workflows.contactWorkflowService` (today; see §4 on contraction). No MCP tool calls `entityMergeService` since `merge-contacts` was removed (see Amendment 2026-10-04).
- `noteFileService`

It does **not** receive:
- `IntelligenceServices` (no AI provider access; agents bring their own LLM)
- `IntegrationServices` (no Gmail, LinkedIn, PostHog, Opik calls from the MCP path)
- `CSVImportServices`
- The Electron-only `workflows.workflowService` (AIWorkflowService) and `workflows.duplicatesFacade`

This exclusion is by construction in `McpAdapter.bootstrap()`.

### 4. Tool scope and the read/write boundary

The External Agent Surface adopts a **read-default-write-explicit** posture:

- **Read tools** (the default): namespaced `kg:*` or prefix-free verbs (`find-contacts`, `get-contact`, `search`). Never mutate persistent state. Idempotent. Safe to invoke at any rate (subject to per-port rate limiting).
- **Write tools** (exceptions): existing today (`add-contact`, `update-contact`, `add-note`, ~~`merge-contacts`~~, `link-contacts`). `merge-contacts` was removed on 2026-10-04 (see Amendment 2026-10-04). Each requires:
  - An explicit "write" classification in tool metadata
  - Per-tool consent that is separate from the surface-level `mcp_enabled` gate
  - A reversibility story (soft-delete for `delete`-like tools, undo window for `merge`, history for everything else)
  - Inclusion in the audit log with the agent identity captured (best-effort, since stdio doesn't auth)

The discovery doc's "v1 read-only" recommendation is **not implementable as-is** because writes are already shipped. This ADR replaces it with: **the v1 stable scope locks the existing write tools behind a per-tool consent flag (default off) and freezes the write surface**. New write tools require their own ADR or ADR amendment.

### 5. Read scope and the search-tool dependency

The primary read tool, `kg:search` (or its existing tool-name `find-contacts`), is the most consequential. Its quality and latency profile sets the perception of the entire surface. This ADR therefore couples the External Agent Surface to the search infrastructure:

- The `kg:search` tool **must consume `SearchServiceFacade.hybridSearch`** once PR #466 lands (RRF + heading boost + MMR diversity).
- The `kg:search` tool **must benefit from the `vec0` virtual table** once PR #467 lands (native KNN, p95 ≤ 5 ms on 10K entities).
- Until those land, the tool degrades to `SearchServiceFacade.fullTextSearch` only. This is acceptable for v1 because FTS is the unmodified-latency, never-empty path.

### 6. Layer relationships (orthogonal to ADR-011)

| Layer | Direction | Consumes | Owns lifecycle |
|---|---|---|---|
| **Plugin** (ADR-011) | in-bound | `PluginContext` | Plugin lifecycle (`onLoad`/`onUnload`), enable/disable, health |
| **Data Connector** (ADR-006/007) | in-bound | Capability pack via Plugin or host | External data source identity, OAuth, fetch/extract |
| **External Agent Surface** (this ADR) | **out-bound** | `ServiceContainer` (`McpServices` projection) | Out-of-process server lifecycle, transport, tool dispatch, consent gating |

The three are orthogonal. A future "MCP-served calendar tool" is *one tool inside the External Agent Surface that calls into the CalendarPlugin's contributed service* — not a Plugin-extends-MCP relationship.

## Compatibility Layers (per ADR-008)

| Layer | File | Owner | Exit Condition |
|---|---|---|---|
| `(services.X as any)` casts in MCP tools | `src/mcp/plugins/*/tools/*.ts` | This ADR | Removed when MCP tools accept properly typed `McpServices`. Deprecation period: one release after type alignment. |
| `ServiceContainer` flat shape | `src/mcp/types.ts` | ADR-008 (existing entry, this ADR confirms) | Removed when MCP plugins consume `McpServices` directly. |
| Existing write tools in default-on state | `src/mcp/plugins/contacts/tools/{addContact,updateContact,addNote}.ts`, ~~`src/mcp/plugins/maintenance/tools/mergeContacts.ts`~~ (removed 2026-10-04), `src/mcp/plugins/relationships/tools/linkContacts.ts` | This ADR | Moved behind a per-tool consent flag (default off) within one release. Removed only if the v2 write-tool discovery doc concludes they should not survive. |
| Existing `DuplicateDetectionService` flat construction in `headlessInit.ts` | `src/mcp/headlessInit.ts:53-59` | ADR-008 (existing entry, this ADR confirms) | Removed when MCP maintenance plugin uses correct service type. |

## Consequences

### Positive

- The codebase gains a vocabulary for the layer (`External Agent Surface`, `MCP port`) and a place to put architecture tests that enforce its boundaries.
- The 7-service facade pattern is preserved — the External Agent Surface never reaches past facades.
- The Knowledge Graph 3-table promise remains intact — no MCP-specific entity / relation / observation type is introduced.
- The composition root pattern is preserved — `McpAdapter` is already the construction site; no new privileged construction.
- The discovery doc's "read-only v1" positioning becomes implementable as a *contraction with a deprecation path*, not as a "we already broke this" awkwardness.
- Sequencing against PR #466 / #467 becomes explicit and reviewable.

### Negative

- **Existing write tools become a deprecation surface.** Users who built workflows around `merge-contacts` from MCP must be given a migration path or a per-tool re-opt-in. *(2026-10-04: no longer applies to `merge-contacts`. It never completed a merge, so no workflow can depend on it. See Amendment 2026-10-04.)*
- **An architecture test must be added** to prevent MCP tools from importing repositories directly. Without it, the boundary degrades over time.
- **Settings UI grows.** A surface-level toggle (`mcp_enabled`) is no longer sufficient; per-tool consent flags require UI design.
- **Future ports add ADR work.** If a second port (e.g. Anthropic's Streamable HTTP) is added, the surface vs. port distinction must be re-stated.

### Neutral

- **No new IPC channel.** The External Agent Surface does not contribute to the `kg:*` IPC namespace — those remain renderer-to-main only.
- **No change to ADR-011's Plugin/DataConnector model.** They remain the in-bound side; ADR-013 names the out-bound side.

## Alternatives Considered

- **Promote the MCP server to a Plugin.** Rejected — Plugins consume `PluginContext`, are loaded/unloaded by `PluginRegistry`, and are scoped to in-bound capabilities. The MCP server runs in a separate process from the host that loads plugins, has no `onLoad` hook from the host's perspective, and exposes data outward. Forcing it into the Plugin shape would either bloat `PluginContext` with `ServiceContainer`-level access or require a Plugin subtype that no other plugin needs.
- **Promote the MCP server to a Data Connector.** Rejected — Data Connectors pull data in. The MCP server pushes data out. The direction inversion alone disqualifies it; further, Data Connectors are about external *systems* (Gmail), not external *consumers* of PersonalFLOW.
- **Call it "MCP layer" and tie the name to the transport.** Rejected — the moment a second port joins (a future GUI agent's in-process tool API, a constrained REST surface for a desktop integration), the name lies. "External Agent Surface" survives port pluralisation.
- **Don't name the layer; just keep ADR-008's `McpAdapter` entry.** Rejected — ADR-008 describes `McpAdapter` as an approved construction site, not as a layer with boundary properties. Architecture tests need a layer concept to assert against (e.g. "no MCP tool imports a repository"); a composition-root entry can't carry that semantics.
- **Defer naming until a second port exists.** Rejected — the discovery doc is asking for product-level commitment to this surface. Architectural debt left until product commits is debt with no exit condition.

## Amendment (2026-07-17): per-category consent implemented

The "per-tool consent" requirement of §4 is implemented as per-**category** consent — three
user-configurable settings gating tool registration and (for mutating tools) call-time execution:

| Setting | Category | Default | Tools |
|---|---|---|---|
| `mcp_allow_read` | read | on | `find-contacts`, `get-contact`, `get-network`, `crm-summary`, `find-duplicates`, `search-graph`, `query-entities`, `get-relations`, `find-path`, `common-connections` |
| `mcp_allow_write` | write | on | `add-contact`, `update-contact`, `add-note`, `link-contacts`, ~~`merge-contacts`~~ (removed 2026-10-04) |
| `mcp_allow_delete` | delete | **off** | `delete-contact`, `remove-relation` |

Decisions recorded:

- **Category granularity over per-tool flags.** Three toggles match the user's mental model
  (read / change / delete); fifteen switches would not. The `ToolGate` abstraction
  (`src/mcp/consent.ts`) keeps a per-tool escalation path open without a schema change.
- **`merge-contacts` is classified write, not delete.** It soft-deletes the loser but has the
  merge-snapshot undo path; its reversibility story is the undo window, not the delete consent.
  *(Superseded 2026-10-04: the tool was removed. See the amendment below.)*
- **Write default stays ON in this release.** The §Compatibility "default off within one release"
  exit condition is NOT closed by this amendment: flipping `mcp_allow_write` to default-off is a
  deliberate follow-up release (deprecation path per §Consequences). The gate mechanism it
  requires now exists.
- **Asymmetric propagation.** Revoking a category takes effect at the next tool call
  (write/delete handlers re-check consent against SQLite); granting one requires restarting the
  MCP server because tools are registered at startup. Registration-time-only gating applies to
  read tools (no per-call settings read on the hot search path).
- **New tools under this amendment.** The read surface gains the curated graph tools listed
  above (`src/mcp/plugins/graph/`); `search-graph` consumes `SearchServiceFacade.hybridSearch`,
  satisfying §5. The delete surface (`delete-contact`, `remove-relation`) honors §4's
  reversibility requirement: both are soft operations (`is_current`/`valid_to`), `delete-contact`
  previews cascade impact and requires `confirm: true`, and `remove-relation` distinguishes
  temporal ending (`endRelation`) from correction (`deleteRelation`).
- All four consent settings are audit-logged as `consent_change` events
  (`settingsHandlers.ts`), and the Settings → AI Agent Access panel exposes the three
  category toggles (`MCPPermissionToggles.tsx`).

## Amendment (2026-10-03): the running app serves agents; proposal-first writes; per-host consent

**Status of this amendment:** drafted 2026-10-03, pending Olivier's sign-off. It is binding for PRD Cut 1 design work now and is accepted before Cut 1 merges (PRD FR-34). On acceptance, the header Status moves to Accepted.

**Relation to the 2026-10-04 amendment below:** the interim fix (PR #905: `merge-contacts` unregistered, read-only MCP when not the writer) landed after this amendment was drafted. It is the stopgap this amendment's transport and write model replace; both stay in force until Cut 1 ships.

**Drivers:**
- PRD `_bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-09-08/prd.md` (Assistant Front-End, FR-34) and its `reconcile-adr-013.md`;
- research `_bmad-output/planning-artifacts/research/technical-local-first-mcp-host-compatibility-2026-10-03/research.md`;
- Olivier's decisions of 2026-10-03;
- a four-lens review of the architecture spine (reconcile, rubric, verification, adversary).

**Fixed inputs from the 2026-10-03 code sweep** (Olivier; each finding was re-checked against the code):
1. **Merge.** `merge-contacts` is replaced by `propose-merge`, which feeds the existing duplicate review queue (canonical thresholds, merge undo). No direct agent merge tool remains, and merge keeps its own consent gate. The current tool throws "Primary entity undefined not found" (`mergeContacts.ts:88` passes `winner_id` / `loser_id`), so it fails cleanly without corruption.
2. **Undo.** Proposals are the change record, and approved proposals are the only path for agent changes. Each approval stores before-values, and the rows it creates or changes are linked to the proposal, which carries the agent session id. Undoing a session reverts that session's approved proposals. The direct-write tools are routed through proposals. A general change-log table is deferred: `getEntityHistory` returns at most one row today.
3. **Broadcasts.** `kg:change` emission moves into the services through a port injected by the composition root. The Electron adapter maps it to `broadcastKgChange`. Today the 14 call sites are all in handlers, initialization code, or the calendar plugin.
4. **Writer lock and transport.** Only the running app opens the database. The proxy never opens SQLite. The headless DB-opening path is retired (this resolves PRD Q9). Today's headless MCP opens the database read-write (`MainDatabaseService.ts:144`) and writes an `AuditLog` entity on every tool call (`headlessInit.ts:93`), so it is already a second writer while Electron is open.

**Interim fix:** a separate bug-fix PR, not part of this amendment, does three things:
- unregisters `merge-contacts`;
- opens the database read-only when the writer lock is not held;
- skips the audit write in that same case.

**Binding rules:** the architecture spine `_bmad-output/planning-artifacts/architecture.md` holds them, as AD-21 to AD-28 plus the amended AD-2, AD-3, AD-7, AD-14, AD-16 and AD-18. This amendment records what changes in this ADR. Where wording differs, the spine wins.

### 1. Transport and boundary (changes §1, §2 bullet 3, §6 "Owns lifecycle")

The surface has **one host-facing port: MCP over stdio**.

- **The proxy.** MCP terminates in a thin proxy. It serves MCP `2025-11-25` and `2026-07-28` (the current revision, which negotiates the protocol version per request).
- **The app-side ingress.** The proxy reaches the running app (the Ledger Process, Electron main) through one ingress:
  - on macOS and Linux, a Unix domain socket with mode `0600`;
  - on Windows, a named pipe. Its name includes the user SID plus a random part, and it is first-instance only with a current-user DACL.
- **The wire.** The ingress speaks a small versioned internal JSON-RPC (`hello`, `catalog`, `call`, `status`, and a ledger-to-proxy `notify`). It is neither MCP nor the `kg:*` IPC namespace. §Consequences "No new IPC channel" still holds for preload IPC.
- **Where the work runs.** Tool dispatch, consent, validation and audit run **in-process in Electron main**. The boundary property becomes: "out-of-process from the host; served by the Ledger Process, which is assumed running".

**Authentication** (refines security spec §6.2):
- On every launch the ledger writes a `0600` descriptor file holding the endpoint and a per-launch key. The proxy receives that path as a launch argument.
- `hello` is an HMAC challenge-response, so the key never crosses the wire.
- The ledger mints `session_id`. A session is one proxy connection.
- The ledger re-validates every call, so the proxy is not a trust boundary.
- `host_id` is self-asserted from the launch configuration. This is an accepted limit (PRD §8.2).

**When the app is not running:**
- Every data tool returns `LEDGER_NOT_RUNNING`.
- A `start-personalflow` tool launches the app in the background, and only on explicit request. The proxy never auto-launches it.
- With `mcp_enabled` off, every call returns `MCP_DISABLED`.

**Retired:** the headless DB-opening server (the `headlessInit` and `McpAdapter` boot in `server.ts`). No read-only side process is kept (PRD Q9). This overrides security spec §6.4 B2.

**No network listener in v1:** no Streamable HTTP, no loopback TCP, no documented tunnel. ChatGPT web is unsupported, and there is no PersonalFLOW-hosted relay. A loopback TCP fallback for sandboxed hosts (the Claude Cowork VM bridge) is deferred. Adding it means a new amendment.

### 2. Composition and capability pack (changes §2 bullet 1, §3)

A single builder in main projects `AgentSurfaceServices` from the `ElectronAdapter` registry. It is the one approved construction site and replaces `McpAdapter.bootstrap()`.

The pack:
- **adds:**
  - the suggestion workflow and `ContactSuggestionPipeline`;
  - `JobChangeHintService`;
  - contact interactions;
  - the suggestion blocklist;
  - the Agent Sensor service.

  These are promoted from handler-local construction into the registry.
- **keeps** the exclusions: `IntelligenceServices`, `IntegrationServices`, `CSVImportServices`, repositories, the FTS and vector indexes, and `IDatabaseAccess`.
- is pinned by an **architecture test** that forbids `src/mcp/**` and the dispatcher from importing repositories or `src/database/**`.

**Read scope:** pack read services take a mandatory `AgentReadScope`. It excludes Sensitive Entities and system entity types (`AuditLog`, `Consent`, `Setting`) at query time:
- traversals route around excluded entities;
- entity-id arguments outside the scope behave as not-found.

The Sensitive flag is a new satellite table, written only through renderer IPC.

**One dispatcher** runs, in order: validation, rate limits, the consent gate, the tool, the response filter (redaction, Summaries Only, untrusted-text marking), and audit. The dispatcher does not broadcast. Services emit `kg:change` through the injected `GraphChangePort`, after commit (spine AD-28).
- Rate limits are keyed per host and session, and run before the consent gate.

**Compatibility rows:** typed tool access closes rows 1 and 2. Row 4 retires with the headless server.

### 3. Write surface (changes §4, which was frozen; closes Compatibility row 3)

**Tool classes.** `ToolCategory` in `src/mcp/consent.ts` is replaced by these classes:

| Class | Mode | Notes |
|---|---|---|
| `read` | — | |
| `write` | `off` / `propose` / `direct` | Routed through proposals. Default `propose`; `direct` = auto-approval, off by default. Clearing a field or shrinking a list is always `propose`. |
| `propose-only` | — | |
| `merge` | `off` / `propose` | `propose-merge` only, with its own per-host grant line, default off. Never direct. |
| `dismiss-proposal` | — | |

"Propose" is a write sub-class:
- it mutates only the review queues;
- its reversibility is dismissal;
- proposal kinds are a closed union with one applier each, and an unknown kind fails instead of creating a Contact;
- agent proposals get a fixed confidence and are auto-approved only under a `direct` grant, never by a confidence threshold.

**New tools:**
- `propose-contact`;
- `propose-batch`, up to 500 items, with a per-session pending cap;
- `add-interaction`, a write;
- `emit-envelope`;
- `propose-merge`;
- `dismiss-proposal`, which dismisses by id and reports the Inbox count. **Accepting proposals stays in the Review Console** (PRD FR-30 narrowed by Olivier on 2026-10-03, to close the propose-then-accept escalation);
- `start-personalflow`, which has no data access.

**Merge.** `propose-merge` feeds the existing duplicate review queue. It creates or reuses a pending duplicate group (`detection_method = 'agent:<host_id>'`), and that queue is the single owner of merge-candidate state. **Confirmed by Olivier, 2026-10-03:** the decision named `duplicate_suggestions`, but the console's Duplicates review reads `duplicate_groups`. `duplicate_suggestions` has had no review UI since its IPC was removed (`duplicateHandlers.ts:140-149`), so the spine binds `duplicate_groups`.

**Removed from the surface:**
- `merge-contacts`. Migration path for its users (§Consequences negative 1): `find-duplicates` plus `propose-merge`, executed in the console. (The current tool throws because of a parameter mismatch; see fixed input 1.)
- `delete-contact`.
- the delete branch of `remove-relation`.

**Ending a relation.** `endRelation` remains a write, limited to temporal relation types and dates in `[valid_from, today]`.

**Unregistered names.** A call to one is refused and audited as "not available to hosts".

**Existing write tools.** `add-contact`, `update-contact`, `add-note` and `link-contacts` keep their names so host catalogs stay stable. They are routed through proposals (kinds `new_contact`, `update_contact`, `add_observation`, `new_relation`).

**Reversibility:**
- Approved proposals are the change record. The existing approval path (`SuggestionWorkflowService`) is shared by console approval and auto-approval, and it owns the transaction.
- Within that transaction it records before-values in a new `before_json` column on the `ai_suggestion_audit` approval row, together with the ids of the rows changed.
- Undoing a session reverts that session's auto-approved proposals, newest-first. Any target changed later by another actor is kept. Proposals approved in the console are user decisions and are kept (PRD FR-9, confirmed by Olivier on 2026-10-03).
- There is no separate agent journal and no general change-log table.
- Interactions are observations (`observation_type = 'interaction'`) plus a `contact_interactions` signal row.

**Provenance.** Every agent write carries `{host_id, session_id, tool, origin, at}` in the proposal payload, never in entity properties.

### 4. Consent model (reverses the 2026-07-17 amendment)

All three choices of 2026-07-17 are reversed (PRD Q11, resolved by Olivier on 2026-10-03):

| 2026-07-17 decision | 2026-10-03 replacement |
|---|---|
| Category granularity over per-tool flags (`mcp_allow_read` / `_write` / `_delete`) | Consent is keyed **(Assistant Host, tool)**. `ConsentService` owns each host's lifecycle (enable, revoke, audit) through one `Consent` entity per host (`IntegrationType` `agent_host`). Per-tool modes, redacted fields and Summaries Only live in a typed satellite, `agent_host_grants`, with one writer (the consent settings handler) and one reader (the gate). The `mcp_allow_*` settings retire. |
| Asymmetric propagation: a grant needs an MCP server restart; read tools are gated at registration only | Grants and revokes apply on the **next call**, with no restart. The gate is evaluated per call from an in-memory cache. Current hosts ignore `notifications/tools/list_changed`, so `tools/list` lists the full catalog of the artefact's declared profile, and a tool that is off is refused at call time with `TOOL_OFF`. |
| `merge-contacts` classified write, with the undo window as its reversibility | Merge is **not an ordinary write**, and has its own gate: a separate per-host grant line, with agents only able to `propose-merge`. No grant makes it direct, and it executes only in the Review Console. |

**Gate chain:** `mcp_enabled` (still the outermost switch, still default-off), then the host grant, then the tool mode, then the declared profile, then the response filter.

**Related consent rules:**
- **Defaults.** Delete has no host surface. Write defaults to `propose` (this closes the 2026-07-17 "write default stays ON").
- **Unknown hosts.** An unknown host gets a disabled pending grant.
- **Notice.** The first call of every session raises a native notice (PRD FR-15).
- **Upgrade.** An install that already has `mcp_enabled` on migrates to one grant, "Unnamed host (before upgrade)", bound to the reserved `legacy-unnamed` host id:
  - read stays on;
  - write maps to `propose`;
  - delete is dropped.
- **Audit.** Consent changes stay audit-logged.
- **Static rules, no per-call prompt.** Static per-host Redaction Rules and the Sensitive flag replace the security spec's per-call sensitive-field escalation prompt (§2.3, §7.4) in v1.

### 5. Layer separation (§6 table and Alternatives stay valid)

The Agent Sensor is an **in-bound plugin** registered with `PluginRegistry`. It implements `IEmailHeaderEmittingPlugin` and `IScanCapablePlugin`.
- `emit-envelope` and `add-interaction` call into it through a pack service.
- Every write it causes is an agent proposal, with a `source_ref` minted by the ledger.
- The External Agent Surface implements no plugin contract. "Promote the MCP server to a Plugin" remains rejected.

### 6. Packaging (new)

Every install artefact is rendered from one launch configuration (`src/electron/mcp/mcpLaunchConfig.ts`) plus the tool catalog. Each artefact bakes in its own `--host`, `--profile` (`full` or `slim`) and descriptor path as arguments. The artefacts are:
- the Claude Desktop `.mcpb` Bundle, as `server.type: node` with the proxy bundled;
- a Claude plugin (`.claude-plugin/plugin.json`, `skills/`, a root `.mcp.json` stdio entry), for Claude Desktop third-party mode, where `.mcpb` cannot be installed;
- local-only snippets for Claude Code, Codex and ChatGPT desktop, Cursor, Goose, LM Studio, AnythingLLM and Hermes.

**Runtime.** Snippets and the plugin run the proxy on the installed app binary with `ELECTRON_RUN_AS_NODE=1`. The proxy loads no native module.
- **Accepted risk for Cut 1:** the `RunAsNode` fuse stays on. A local process could run the binary as Node and inherit the app's macOS permissions.
- **Exit:** a separate signed proxy executable, with the fuse turned off, before public beta.

**Content rules:**
- No core flow depends on MCP prompts.
- The Zero-Cloud Profile is a documented local-host configuration: experimental, "lookup and Q&A", slim profile, at least 32k context. It is not an enforced mode.

### 7. Security companion

The security spec (`docs/05-implementation/2026-05-19-mcp-exposed-kg-security-spec.md`) is revised for this transport before Cut 1 ships to Alpha Wave 1 (PRD FR-35).

The revision overrides three of the spec's own recommendations:
- the §6.4 B2 headless fallback;
- the §6.3 blocking first-connection prompt, which becomes a non-blocking notice;
- the §2.3 per-call escalation prompt.

It also records host identity over stdio as an accepted limit, and adds a top-five threat list. The list covers at least:
- host impersonation;
- token replay;
- prompt injection through host-read content (including stored injection across hosts);
- exfiltration through host conversation logs;
- Windows pipe squatting.

## Amendment (2026-10-04): `merge-contacts` removed; read-only while another process writes

These are interim fixes, approved on 2026-10-04 and shipped in PR #905. A separate
architecture pass is designing the longer-term model (a live-app transport and
proposal-first writes), and it may supersede both.

**`merge-contacts` is unregistered.**

- It passed `{ winner_id, loser_id }` to `EntityMergeService.mergeEntities`, which reads
  `primary_entity_id` / `duplicate_entity_ids`. Every call therefore failed with "Primary entity
  undefined not found".
- Its success response also claimed `undo_available: true`.
- Its unit test mocked `mergeEntities`, so CI never caught this.
- The tool never completed a merge, so no user workflow depends on it, and the §Consequences
  migration-path concern does not apply.
- The planned replacement is a propose-merge tool. It will queue the merge for the user to review
  in the app instead of merging directly.

The category table from the 2026-07-17 amendment is now as below. The source of truth is
`MCP_TOOL_CATEGORIES` in `src/mcp/audit.ts`. `tests/unit/mcp/audit.test.ts` fails if a registered
tool is missing from it, or if it lists a tool that is no longer registered.

| Setting | Category | Default | Tools |
|---|---|---|---|
| `mcp_allow_read` | read | on | `find-contacts`, `get-contact`, `get-network`, `crm-summary`, `find-duplicates`, `search-graph`, `query-entities`, `get-relations`, `find-path`, `common-connections` |
| `mcp_allow_write` | write | on | `add-contact`, `update-contact`, `add-note`, `record-interaction`, `propose-contact`, `link-contacts` |
| `mcp_allow_delete` | delete | **off** | `delete-contact`, `remove-relation` |

**The MCP process opens the database read-only when it is not the writer (AD-2).**

- **Before:** the MCP connection was always read-write, and the writer lock only refused
  write/delete *tools*. Read tools still wrote, because the #744 audit sink writes an audit entity
  on every call. An agent's search while the app was open therefore wrote to the encrypted
  database.
- **Now:** at startup the MCP process tries to take `{dbPath}.writer.lock` *before* opening the
  file. If a live Electron (or other MCP) process holds the lock, the connection opens `readonly`
  for the life of the process (`MainDatabaseService.isReadOnly()`).
- **Skipped while read-only:** migrations, `journal_mode = WAL`, `PRAGMA optimize`, the
  encryption migration, and the WAL checkpoint on close.
- **Still applied:** the encryption key pragmas and the per-connection pragmas.
- **Electron is unchanged:** it still opens the database, then takes the lock unconditionally.

**Consequences:**

- **The audit trail has a gap while read-only.** A read-only connection cannot write the audit
  entity. MCP invocations are not recorded in that state; the process prints a single stderr
  notice instead (`createReadOnlyAuditSink` in `src/mcp/audit.ts`). So §4's "inclusion in the
  audit log" holds only while the MCP process is the writer.
- **Known residual gap: the lock is checked only at startup.** If the MCP server starts while the
  app is closed and the app is opened afterwards, Electron steals the lock, but the MCP connection
  stays read-write:
  - write/delete tools are refused at call time (`checkGate` re-reads the lock);
  - the audit write still runs on every call.

  Closing this needs a call-time re-check or the live-app transport. It is left to the redesign.

## Amendment (2026-10-20): one agent catalog; no delete tools; consent per call

Story 69.3, applying AD-23 and AD-25 to the headless server. It supersedes the consent tables
in the 2026-07-17 and 2026-10-04 amendments where they disagree:

- **Delete tools are unregistered.** `delete-contact` is removed; a call to it, to
  `merge-contacts`, or to any name outside the session's profile is refused with
  `NOT_AVAILABLE_TO_HOSTS` and audited with the reason "not available to hosts".
- **`remove-relation` is end-only, in the `write` category.** It requires `ended_on`
  (YYYY-MM-DD); without it the call is refused with `INVALID_INPUT` and nothing changes.
  Deleting a relation is done in the app. `mcp_allow_delete` now gates nothing; it is removed
  with per-host grants (71.3, DW-286).
- **Consent is checked per call, for every tool.** Registration lists the whole profile from
  the agent catalog (`src/mcp/catalog/`) without reading consent, so granting a category no
  longer needs a host restart. Each call goes through `checkGate`; non-read classes also need
  the writer lock.

## References

- Discovery doc: `docs/00-vision/2026-05-19-mcp-exposed-kg-discovery.md`
- Implementation plan: `docs/05-implementation/2026-05-19-mcp-exposed-kg-implementation-plan.md`
- Security spec: `docs/05-implementation/2026-05-19-mcp-exposed-kg-security-spec.md`
- Architecture spec (long form): `docs/05-implementation/2026-05-19-mcp-exposed-kg-architecture-spec.md`
- Sibling specs: hybrid search PR #466, sqlite-vec native KNN PR #467
- ADR-006 (Data Connector Architecture) — inbound counterpart
- ADR-007 (Host-Governed Connector Runtime) — host-governance principles inherited by this ADR
- ADR-008 (Architecture Governance) — governance criteria invoked
- ADR-011 (Plugin and Data Connector Layered Extension Model) — orthogonal inbound model
- ADR-012 (Vector Index as Internal Projection) — precedent for "name the projection, define its invariants"
- `src/mcp/` — existing implementation
- `src/core/composition/adapters/McpAdapter.ts` — composition site
- `src/core/composition/types.ts` — `McpServices` projection
- `src/services/kg/settings/appSettings/AppSettingsService.ts:483` — `mcp_enabled` setting
- `src/electron/handlers/migrated/settingsHandlers.ts:122` — consent audit log
- `src/plugins/linkedin/server/linkedinApiServer.ts` — local-server precedent (narrow analogue)
