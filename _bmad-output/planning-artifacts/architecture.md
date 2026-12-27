---
name: PersonalFLOW
type: architecture-spine
purpose: build-substrate
altitude: initiative
paradigm: local-first knowledge-graph desktop
scope: Electron app, Agent Surface (MCP stdio proxy + ledger dispatcher), macOS broker and App Intents, Chrome LinkedIn extension
status: final
created: 2026-01-29
updated: 2026-12-11
binds:
  - prd.md capability contract
  - prds/prd-PersonalFlow-2026-09-08/prd.md Delivery Cut 1 (Server of Record, Proposal-First Agent Writes, Per-Host Consent)
  - prds/prd-PersonalFlow-2026-11-25/prd.md Contact-Focused Release (Ollama-only generation, guided host registration, hidden sources)
sources:
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-01-28/prd.md
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-09-08/prd.md
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-09-08/addendum.md
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-09-08/reconcile-adr-013.md
  - _bmad-output/planning-artifacts/research/technical-local-first-mcp-host-compatibility-2026-10-03/research.md
  - _bmad-output/planning-artifacts/prds/prd-PersonalFlow-2026-11-25/prd.md
  - _bmad-output/planning-artifacts/research/technical-q3-host-registration-2026-12-06.md
  - _bmad-output/planning-artifacts/research/technical-q9-local-model-2026-12-06.md
  - _bmad-output/planning-artifacts/architecture/architecture-PersonalFlow-contact-focused-2026-12-06/.memlog.md
  - docs/05-implementation/2026-05-19-mcp-exposed-kg-security-spec.md
  - package.json
  - src/services/CLAUDE.md
  - src/electron/CLAUDE.md
  - src/renderer/CLAUDE.md
  - src/database/CLAUDE.md
  - tests/CLAUDE.md
companions:
  - docs/architecture-decisions/
  - docs/05-implementation/adr/
supersedes: 2026-02-04 architecture decision document (Electron 38 snapshot)
---

# Architecture Spine — PersonalFLOW

This file is the **initiative-altitude architecture spine**. It binds only the calls two independent units would otherwise choose incompatibly. Stack versions and directory layout are seed: true at this distill (2026-09-02); `package.json` and the live tree own them afterward. Enumerate directories. Do not trust file counts or version pins in older prose.

The 2026-02-04 document this replaces mixed seed (trees, counts, version pins) with invariants, then froze. Nested `CLAUDE.md` files remain the layer-local trap guides. They must not contradict an `AD` here. Layer traps (dedup thresholds, modal step-data, IPC registration ritual) stay in those guides.

Product requirements live in `prd.md`. Do not copy FR/NFR numbers into this spine — they have drifted before.

## Design Paradigm

**Local-first knowledge-graph desktop.** All durable relationship data is entities, relations, and observations in one encrypted SQLite file on the user's machine. Electron splits UI (renderer) from privileges (main). Integrations are host-loaded plugins that receive capabilities; they do not own the graph. OS surfaces (App Intents, Spotlight), the Chrome extension, and Assistant Hosts (Claude, Codex, ChatGPT desktop, local agents) are clients of a broker, of IPC, or of the Agent Surface socket. None of them is a second writer. Agents propose and the user decides.

Layer map:

| Paradigm layer | Lives in                                                                                           |
| -------------- | -------------------------------------------------------------------------------------------------- |
| Presentation   | `src/renderer/`                                                                                    |
| IPC boundary   | `src/main/preload/`, `src/renderer/src/ipc/`, `src/electron/handlers/`                             |
| Domain         | `src/services/kg/` facades and specialists                                                         |
| Persistence    | `src/repositories/`, `src/database/migrations/`                                                    |
| Extensions in  | `src/plugins/` (PluginRegistry + ConnectorRegistry)                                                |
| Extensions out | `src/mcp/` tools + stdio proxy; ledger-side socket and dispatcher in main (External Agent Surface) |
| OS broker      | `src/macos/personalflow-broker/`, `src/macos/app-intents/`                                         |

```mermaid
flowchart TB
  renderer[Renderer React]
  preload[Preload contextBridge]
  main[Electron main = Ledger Process]
  db[(Encrypted SQLite)]
  plugins[Plugins]
  helper[Swift Contacts helper]
  broker[personalflow-broker]
  intents[App Intents and Spotlight]
  host[Assistant Host]
  proxy[stdio proxy]
  renderer --> preload --> main
  main --> db
  main --> plugins
  plugins --> helper
  intents --> broker --> main
  host -- stdio MCP --> proxy -- socket or pipe --> main
```

## Invariants & Rules

### AD-1 — Knowledge graph is the system of record [ADOPTED]

- **Binds:** all contact, company, interaction, and note persistence
- **Prevents:** a parallel `contacts` table, Attio-style deal/partnership objects, or REST resources as a second model
- **Rule:** Durable CRM data is rows in `entities`, `relations`, and `observations` plus satellite tables added by migrations. New attributes go on entity properties or a migration-backed satellite. Do not introduce a relational CRM schema beside the graph. `instructions/data_model.md` is historical and must not be implemented.

### AD-2 — Single writer for the encrypted database [ADOPTED]

- **Binds:** Electron main, the Agent Surface stdio proxy, macOS extensions, Chrome extension, Swift helpers
- **Prevents:** two processes opening the same encrypted SQLite file as writers; App Intents, the extension, or an agent-path process opening the DB directly
- **Rule:** Electron main (the Ledger Process) is the only process that opens the database. App Intents, Spotlight, the Chrome extension, and the Agent Surface proxy never open SQLite. When Electron is down, the broker may queue; it must not open the DB. Agents get a typed not-running error (AD-21). The headless DB-opening MCP boot (`headlessInit` + `McpAdapter`) is retired (amended 2026-10-03, PRD Q9). Enforcement: `{dbPath}.writer.lock` (`src/database/dbWriterLock.ts`) stays as the guard against a second opener. Its `mcp` holder branch retires with headless MCP. Agent Activity audit rows are writes, so only the ledger writes them. Until the 2026-10-04 interim fix, headless MCP opened the database read-write and wrote an `AuditLog` entity on every tool call, so it was a second writer while Electron was open. PRs #901 and #905 (ADR-013 Amendment 2026-10-04) now open it read-only and skip the audit write when the writer lock is not held, and unregister `merge-contacts`. The headless path itself still retires per this AD.

### AD-3 — Renderer is unprivileged [ADOPTED]

- **Binds:** every `BrowserWindow` and webview, including the LinkedIn tab
- **Prevents:** `nodeIntegration`, disabled context isolation, unsandboxed remote content, raw `ipcRenderer` in React
- **Rule:** `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`. Preload exposes `kg` and `electron` (`platform` only) via `contextBridge`. Production `webSecurity` stays on. CSP is set on the session. Navigation is allowlisted. Do not add `window.api`. Do not load remote content with Node integration. Packaged binaries flip `electronFuses` in `electron-builder.config.cjs` (Node options / inspect off; embedded ASAR integrity + `OnlyLoadAppFromAsar` on). `RunAsNode` stays **on**: the Agent Surface stdio proxy (AD-21) runs on the installed app binary with `ELECTRON_RUN_AS_NODE=1` (`src/electron/mcp/mcpLaunchConfig.ts`), so hosts need no system Node. The proxy loads no native module (amended 2026-10-03). The old reason, loading the Electron-ABI SQLite module, ends when the headless path is removed. This is an accepted risk: with the fuse on, another local process can run the binary as Node and inherit the app's macOS permissions (CVE-2025-54871 class). The exit is a separate signed proxy executable with the fuse turned off, before public beta (see Deferred). AD-14 utilityProcess replaced in-process inference forks, not this path. Unsigned `NODE_ENV=development` packs leave fuses unset so local debugging still works.

### AD-4 — IPC is factory-registered, Zod-validated, and allowlisted [ADOPTED]

- **Binds:** every main↔renderer channel
- **Prevents:** ad-hoc `ipcMain.handle`, unvalidated payloads, channels missing from preload
- **Rule:** Register through `IPCHandlerFactory` in `src/electron/handlers/migrated/`. Zod-validate at the handler boundary (snake_case field names). Add the channel to the security allowlist, the preload module, and the contract-integrity snapshot in the same change. Checker: `npm run validate:ipc`. Handlers stay thin: parse, delegate, wrap `ServiceResult`, broadcast if mutating.

### AD-5 — snake_case behind the bridge, camelCase in React [ADOPTED]

- **Binds:** SQL, services, handlers, Zod, React, hooks, stores
- **Prevents:** mixed-case payloads; a third transform site inside services
- **Rule:** Backend and IPC payloads are `snake_case`. React state and component props are `camelCase`. Typed renderer clients (`src/renderer/src/ipc/`, `createIPCClient`) deep-transform keys. Preload may apply residual per-channel transforms. Services and repositories never transform. New renderer code uses those typed clients; ESLint already blocks raw `window.kg.*` outside `src/renderer/src/ipc/`.

### AD-6 — Services throw; IPC returns ServiceResult [ADOPTED]

- **Binds:** `src/services/**`, IPC handlers, renderer clients
- **Prevents:** the 2026-02-04 "services never throw" rule fighting `src/services/CLAUDE.md`
- **Rule:** Domain services throw typed errors (`EntityNotFoundError`, `ValidationError`, and the rest listed in `src/services/CLAUDE.md`). `IPCHandlerFactory` and handlers convert to `ServiceResult`. Renderer clients never throw; callers check `result.success` / `error`. Do not return `ServiceResult` from deep domain helpers and also throw from the same layer.

### AD-7 — Composition root, not a DI container [ADOPTED]

- **Binds:** Electron boot, the Agent Surface pack builder, tests that construct the graph
- **Prevents:** `tsyringe` / Inversify / `container.resolve`; silent `new Service()` in random modules
- **Rule:** Wire services in `src/core/composition/` (`CoreServiceRegistry`, `ElectronAdapter`; the `AgentSurfaceServices` builder of AD-22 is the approved site for the agent pack). `McpAdapter` retires with headless MCP (AD-2). New construction of `MainDatabaseService`, `CoreServiceRegistry`, or `ElectronAdapter` outside approved sites fails `tests/unit/architecture/composition-root-gate.test.ts`. The 2026-02-04 `tsyringe` decision is withdrawn. Compatibility `toLegacyServices()` exists only until typed handler containers replace the `Services` bag (ADR-008 exit).

### AD-8 — Plugins receive capabilities; they do not construct core services [ADOPTED]

- **Binds:** `src/plugins/**`
- **Prevents:** plugins `new ConsentService(...)` or other core services; a marketplace of unhosted plugins
- **Rule:** Plugins implement `Plugin` and receive `PluginContext` (`src/plugins/core/types.ts`). Host-owned: IPC assembly, OAuth, secure storage, settings namespace, DB access. ESLint blocks absolute imports of `src/services/**` and `src/repositories/**` (type-only allowed). Relative imports exist and are not a lint violation; constructing a core service is the violation. Preferred shape: `appleConsentGate` (inject `Pick<ConsentService, 'getConsent'>`). Compile-time registration only.

### AD-9 — Two extension registries [ADOPTED]

- **Binds:** integrations, connector picker, boot, health
- **Prevents:** collapsing PluginRegistry and ConnectorRegistry, or inventing a third registry for the same job
- **Rule:** `PluginRegistry` owns lifecycle (load, unload, health, enable/disable). `ConnectorRegistry` owns the user-facing data-source catalog (`IDataConnector`). A plugin may publish zero connectors (Calendar does). External connectors under userData may register without a plugin wrapper. Terms: ADR-011.

### AD-10 — Silent until activated [ADOPTED]

- **Binds:** Gmail, Apple Contacts, Calendar, LinkedIn (including DMA), MCP, telemetry
- **Prevents:** network or OS access without per-integration consent; silent graph edits from enrichment
- **Rule:** Every outbound integration is default-off, consented independently, revocable, and audit-logged. AI suggestions require explicit user confirmation before graph writes (PRD local-AI bar). LinkedIn bulk scraping is prohibited; DMA is the consented EEA/CH path only.

### AD-11 — Network allowlist is binding on both stacks [ADOPTED]

- **Binds:** Chromium session traffic and main-process `fetch`
- **Prevents:** enforcing the Privacy panel list only in the renderer
- **Rule:** `src/electron/security/networkGuard.ts` must guard both `session.webRequest` and Node `fetch`. New legitimate hosts are added to `NetworkAllowlistService` with a justification. Local schemes stay unpoliced.

### AD-12 — Credentials use Electron safeStorage [ADOPTED]

- **Binds:** OAuth tokens, encryption keys, integration secrets
- **Prevents:** `keytar` as a native addon; secrets in config files or SQLite plaintext
- **Rule:** Use `src/utils/keychain.ts` (Electron `safeStorage` → OS keychain / DPAPI). The 2026-02-04 `keytar` pin is withdrawn. Database encryption remains `better-sqlite3-multiple-ciphers`.

### AD-13 — macOS App Intents are broker clients [ADOPTED]

- **Binds:** Spotlight, Shortcuts, App Intents, any future OS-launched extension
- **Prevents:** a second KG writer; a second RPC contract; queueing inside the extension
- **Rule:** ADR-0035. Intents talk JSON-RPC to `personalflow-broker` over the App Group socket. They own presentation and the Spotlight index (a disposable projection). They do not link PersonalFLOW TypeScript, do not open SQLite, and do not grow a parallel method set. New OS capability = broker contract first, then Swift. Share `AppGroupResolver`; do not copy socket-path math into a new caller.

### AD-14 — Inference must not block or kill the writer process [ADOPTED]

- **Binds:** Transformers.js, ONNX, embeddings
- **Prevents:** CPU inference on Electron main as the steady state; treating in-process "workers" as isolation
- **Rule:** Amended 2026-12-06: text generation leaves the app for Ollama (AD-29), so this AD now governs in-app inference only, which is embeddings. Long-running inference belongs in an Electron `utilityProcess` (or equivalent process isolation) with MessagePort correlation, timeout, and crash restart. Live path: `src/main/aiProcess.ts` (child, inference only) and `AIProcessManager` (parent). Main still persists embeddings (AD-2). `EntityEmbeddingService` in-process concurrency is not that isolation. Do not use `child_process.fork` for this — it fights Electron fuses (`RunAsNode`).

### AD-15 — Relation types are a closed union [ADOPTED]

- **Binds:** `RelationType` in `src/services/kg/RelationshipService.types.ts`
- **Prevents:** ad-hoc relation strings that two features cannot query together
- **Rule:** Add a new relation type only by extending the `RelationType` union in a reviewed change. The union currently allows `RelationType | string` for legacy rows; new code passes a union member, not a free string. Employment currency lives in `properties.is_current`, not a dropped column.
- **Amended 2026-12-15 (Epic 95, `sprint-change-proposal-2026-12-15.md`):** person-to-person types are one closed list in `src/shared/relations/personRelationTypes.ts`. That is the single source for the IPC schema, the MCP vocabulary and the `RelationType` union, and it holds the symmetric set and the inverse map. Each relation is stored as one row; symmetric types are read both ways, and an inverse pair (`reports_to` / `manages`) is one fact, so the second is refused as a duplicate. The user's "I know them" marker is a `knows` relation from the single `User` entity; it is the origin of intro paths and is not listed as a person relation.

### AD-16 — Mutations broadcast graph change [ADOPTED]

- **Binds:** every write path (handlers, merge, undo, importers, plugins, sync engines, the Agent Surface)
- **Prevents:** live views going stale when a writer bypasses the usual query helper
- **Rule:** After a successful graph mutation, renderers receive `kg:change` with lowercase `entityType`. Since 2026-10-03 the emission comes from the services through the `GraphChangePort` (AD-28), not from each caller. Proposals emit `entityType: 'suggestion'`; the Suggestions Inbox subscribes instead of polling. Opening a window refetches live queries, because a windowless broadcast is best-effort. Renderer caches must not gate refetch. Fix a missing emission; do not poll.

### AD-17 — Migrations own the schema [ADOPTED]

- **Binds:** SQLite shape, indexes, satellites
- **Prevents:** a root `knowledge-graph-schema.sql`, hand-edited live DBs, schema-by-prose
- **Rule:** Canonical schema is `src/database/migrations/` (enumerate; do not cite a count). New tables and columns ship as migrations. Vector indexes are projections (ADR-012), not a second system of record.

### AD-18 — MCP is an outbound agent surface [ADOPTED]

- **Binds:** `src/mcp/`, the ledger-side Agent Surface in main
- **Prevents:** treating MCP as a plugin, as a second schema, or as `kg:*` IPC
- **Rule:** ADR-013 plus its Amendment 2026-10-03. MCP is the host-governed outbound External Agent Surface and stays default-off: `mcp_enabled` is the outermost gate. The host-facing process is the stdio proxy. Tool dispatch, consent, and audit run in the Ledger Process (AD-21, AD-22). It consumes services, not repositories or `IDatabaseAccess`. There is no MCP-specific entity or relation type; new state lives in migration-backed satellites or the existing `Consent` / `AuditLog` entities. Agent writes follow AD-23 to AD-25. Delete is never on the surface. Merge appears only as a proposal.

### AD-19 — Domain schedulers, not a generic job table [ADOPTED]

- **Binds:** Apple write-back, Gmail/DMA/calendar sync, offline queue
- **Prevents:** a fourth `scheduled_jobs` poller beside the queues that already exist
- **Rule:** Persistence of work-to-retry stays in the domain that owns it (write-back queue, offline queue, DMA scheduler, calendar auto-sync). The 2026-02-04 `JobSchedulerService` is withdrawn. A new background loop must justify why an existing domain queue cannot hold it.

### AD-20 — Architecture boundaries are CI-gated [ADOPTED]

- **Binds:** PRs
- **Prevents:** silent drift of IPC contracts, composition root, source hygiene, repo tests, coverage
- **Rule:** Keep the gates in ADR-008 and ADR-014 green: IPC contract integrity, composition-root construction sites, source hygiene, repository test coverage, diff coverage on changed lines. New privileged exceptions need an ADR-008 table row with an exit condition.

### AD-21 — The Ledger Process serves agents behind a stdio proxy

- **Binds:** the stdio proxy, the ledger-side listener and wire protocol, sessions, the app lifecycle (window close, tray, quit), every packaging artefact (AD-26)
- **Prevents:**
  - users configuring a URL or socket;
  - a proxy that grows domain logic or becomes a trust boundary;
  - proxy/ledger skew breaking a host session;
  - host or session impersonation through the wire;
  - the app auto-launching every time a host starts.
- **Rule:**
  - **Transport.** stdio is the only transport a host is configured with. MCP terminates in the proxy.
  - **Proxy.** It is pure JavaScript bundled into one file, with no native modules, no imports from `src/services/**` or `src/repositories/**`, and no SQLite.
  - **MCP revisions.** The proxy serves MCP `2025-11-25` (`initialize` handshake) and `2026-07-28` (per-request version in `_meta`, `server/discover`).
  - **Logging.** The proxy logs to stderr only, with no PII. It never retries a write, and a call timeout returns `TIMEOUT`.
  - **Wire.** Proxy and ledger talk a newline-delimited, versioned internal JSON-RPC: `hello`, `catalog`, `call`, `status`, plus a ledger-to-proxy `notify` for revoke and shutdown. It is neither MCP nor `kg:*` IPC. The ledger accepts internal protocol versions N and N−1 and returns `PROTOCOL_MISMATCH` otherwise.
  - **Endpoint.**
    - macOS and Linux: a mode-`0600` Unix socket.
    - Windows: a named pipe whose name includes the user SID and a random part, created first-instance-only with a current-user-only DACL.
    - The listener binds late and is removed on shutdown (precedent: `ExtensionIntentSocketServer.ts`).
  - **Discovery and auth.**
    - On each launch the ledger writes a `0600` descriptor file (endpoint plus per-launch key). The proxy receives that file's path as a launch argument, never through env.
    - `hello` is an HMAC challenge-response, so the key never crosses the wire. It carries the `host_id` (from `--host`), the profile (from `--profile`, AD-27), and the protocol version.
    - The ledger mints `session_id` in the `hello` reply. A session is one proxy connection. Wire-supplied session ids are ignored.
  - **Not a boundary.** The ledger re-validates every call (Zod at the dispatcher), because a local process can speak the wire directly.
  - **Ledger down.**
    - The proxy serves its build-time catalog snapshot for the declared profile, and every data tool returns `LEDGER_NOT_RUNNING`.
    - `start-personalflow` launches the app in the background (tray, no window) only on explicit request. It strips `ELECTRON_RUN_AS_NODE` from the child env. The proxy never launches the app at connect.
    - With `mcp_enabled` off, every call returns `MCP_DISABLED`.
  - **Lifecycle.** While `mcp_enabled` is on, closing the last window keeps the process alive on every platform with a minimal tray (open, Agent Activity, quit). Quit stops serving.
  - **Open at login** (amended 2026-12-14). An opt-in OS login item, off by default, set in Settings → General on packaged macOS and Windows builds (not Linux, DW-1306). The OS holds the state; there is no settings key. A login start is a background start: tray while `mcp_enabled` is on, window otherwise. It is the user's choice at login, not a host-triggered launch, so the "no auto-launch when a host starts" rule stands.
  - **No network listener.** No HTTP port, loopback TCP, or tunnel exists in v1.
  - **Upgrade.** `dist-mcp/mcp/server.js` stays the proxy entry for at least one release. A config with no `--host` maps to the reserved `legacy-unnamed` host (AD-25).

### AD-22 — One agent dispatch path in main, scoped at query time

- **Binds:** Agent Surface tools, the composition root, the services in the agent pack, the response shape of every tool
- **Prevents:**
  - tools reaching repositories in the process that holds them;
  - a second dispatch site;
  - Sensitive or system entities leaking through traversals, counts, or id arguments;
  - stored prompt injection crossing hosts;
- **Rule:**
  - **Pipeline.** One dispatcher in Electron main runs, in order: Zod validation, rate limit, consent gate (AD-25), tool, response filter, audit. The dispatcher does not broadcast; the services it calls emit through the `GraphChangePort` (AD-28).
  - **Rate limits.**
    - Keyed by `(host_id, session_id)` and checked before the gate.
    - Defaults: 60 read and 20 write calls per minute per host.
    - Per-session ceilings on distinct entities returned, bytes, and traversals (security spec §2.2), failing closed.
    - Erratum (Olivier, 2026-10-27): one per-minute budget per host, shared by all of that host's sessions; the per-session ceilings are also carried per host, so a reconnect neither resets nor multiplies them.
    - Refused-call audit is coalesced.
  - **Services.** Tools receive only `AgentSurfaceServices`, built by one builder from the `ElectronAdapter` registry; that builder is the approved construction site and replaces `McpAdapter.bootstrap()`.
    - **Adds:** suggestion workflow, `ContactSuggestionPipeline`, `JobChangeHintService`, contact interactions, the suggestion blocklist, and the Agent Sensor service.
    - **Excludes:** `IntelligenceServices`, `IntegrationServices`, repositories, and `IDatabaseAccess`. Summaries and company hints on this path are rule-based or precomputed.
  - **Scope.**
    - Every pack read service takes a mandatory `AgentReadScope` that excludes Sensitive Entities and system entity types (`AuditLog`, `Consent`, `Setting`) at query time. Traversals route around excluded nodes, and counts and duplicate hints omit them.
    - The dispatcher checks every entity-id argument against the scope. Out-of-scope ids behave as not-found.
    - Sensitive is one global flag in a new satellite, `entity_sensitivity`, written only through renderer IPC and never through the Agent Surface.
  - **Response filter.**
    - Tools return a typed envelope that declares every returned entity ref.
    - The filter applies Redaction Rules (default: email, phone, notes, and observations), Summaries Only, and strips other hosts' provenance.
    - Free text authored by agents or taken from external content is returned as `{ text, origin, authored_by }`, marked as data and never as instructions.
    - Erratum (Olivier, 2026-10-27): `authored_by` names the reading host only for its own text; text authored by another host carries a generic value ("another assistant"), consistent with stripping other hosts' provenance.
    - Field redaction never happens inside services.
  - **Enforcement.** An architecture test pins the projection and forbids imports from `src/mcp/**` and the dispatcher into repositories or `src/database/**`.

### AD-23 — Agent writes are proposals by default; merge and delete never execute from a host

- **Binds:** every mutating tool, `ai_suggestions` and its appliers, the duplicate review queue, the Agent Sensor
- **Prevents:**
  - an agent applying graph changes the user never saw;
  - an agent accepting its own proposal;
  - approval of an unknown kind falling through to "create Contact";
  - two owners of a merge candidate;
  - delete by another name;
  - proposal floods that outrank user data.
- **Rule:**
  - **Write classes.**
    - `read`.
    - `write`: `add-contact`, `update-contact`, `add-note`, `link-contacts`, `add-interaction`, `end-relation`. Erratum (Olivier, 2026-10-05): the registered names are the shipped `record-interaction` and `remove-relation` with its end branch only, kept for host-catalog stability; `add-interaction` and `end-relation` name the same tools. These are routed through proposals (kinds `new_contact`, `update_contact`, `add_observation`, `new_relation`, …), not retired, so existing host catalogs stay stable. Mode is `off` / `propose` / `direct`, default `propose`, with `direct` starting off. `direct` means the proposal is auto-approved; there is no other agent write path. Clearing a non-empty field or shrinking a list is always `propose`, whatever the grant. `direct` can be granted only to additive kinds on an existing contact inside `AgentReadScope`: `add-note` (`add_observation`) and `record-interaction`. `add-contact`, `update-contact`, `link-contacts` and the end branch of `remove-relation` stay `propose` under any grant (Olivier, 2026-10-27, `reviews/sprint-change-proposal-2026-10-27-mcp-first.md` D2). Amended 2026-12-15 (Olivier, `sprint-change-proposal-2026-12-15.md` D3): `link-contacts` is served. It writes a `new_relation` proposal and never a relation; its applier validates against AD-15's person list. The end branch of `remove-relation` stays unserved.
    - `propose-only`: `propose-contact`, `propose-batch` (≤500), `emit-envelope`.
    - `merge`: `propose-merge` only. It has its own per-host grant line (off or propose, default off), separate from the write grant. No grant makes merge direct.
    - `dismiss-proposal`: dismisses by id and reports the Inbox count. Accepting a proposal happens only in the Review Console (FR-30 narrowed, 2026-10-03).
  - **Proposals.**
    - Proposals are rows in `ai_suggestions` with `source_context = 'agent:<host_id>'` and the stamp in `payload.provenance`. There is no new proposal table.
    - Kinds are a closed union with exactly one applier each, and approving a kind with no applier throws.
    - Agent proposals get a fixed confidence (the agent's value stays in the payload). They are auto-approved only under a `direct` grant, never by a confidence threshold.
    - Pending proposals are capped per `(host, session)`. `dismissed_email_blocklist` applies.
  - **Merge.**
    - `propose-merge` replaces `merge-contacts`. It feeds the existing duplicate review queue, which carries the canonical thresholds (`DeduplicationConfig`) and merge undo (`merge_history`). It creates or reuses a pending duplicate group (`detection_method = 'agent:<host_id>'`), and that queue is the single owner of merge-candidate state. The decision named `duplicate_suggestions`, but the queue the console's Duplicates review reads is `duplicate_groups` (`DuplicateGroupRepository`, `duplicate:get-groups`). `duplicate_suggestions` has no review UI since its IPC was removed (`duplicateHandlers.ts:140-149`) (confirmed by Olivier, 2026-10-03).
    - A console merge archives pending agent proposals that target the loser.
  - **Not registered.** `merge-contacts`, `delete-contact`, and the delete branch of `remove-relation`.
  - **Ending a relation.** `endRelation` is a write limited to a closed set of temporal relation types (employment and education class), with a date in `[valid_from, today]`. Structural relations (`has_email`, `has_phone`, `tagged_with`) are refused.
  - **Unknown tools.** A call to an unregistered name is refused and audited with reason "not available to hosts".
  - **Agent Sensor.** It is an in-bound plugin in `PluginRegistry` implementing `IEmailHeaderEmittingPlugin` / `IScanCapablePlugin`; the Agent Surface implements no plugin contract. Every write it causes is an `agent:<host_id>` proposal, with `source_ref` minted by the ledger and never supplied by the agent.
  - **Schema.** One Cut 1 migration owns every `ai_suggestions` kind widening, the `before_json` column on `ai_suggestion_audit`, and the `contact_interactions` agent source, so no two stories rebuild those tables. Purely additive new tables (`agent_host_grants`, `entity_sensitivity`) are created by the story that needs them (Olivier, 2026-10-03).

### AD-24 — Approved proposals are the change record for agent writes

- **Binds:** proposals, the approval path (console and auto-approval), `ai_suggestion_audit`, interaction observations and `contact_interactions` signal rows, entity `created_by` / `updated_by`, session undo, field-level provenance display
- **Prevents:**
  - a second agent write path beside proposals;
  - provenance shapes that differ by tool;
  - provenance leaking into entity properties;
  - an agent change with no before-values;
  - undo overwriting or orphaning later user work;
  - a general change-log built for one consumer.
- **Rule:**
  - **Stamp.** `{ host_id, session_id, tool, origin: user_request | pasted_content | host_connector, at }`. `origin` is agent-declared and best-effort. It lives in `payload.provenance`, never in entity properties.
  - **One write path.** Approved proposals are the only path for agent changes. Approval runs through the existing approval path (`SuggestionWorkflowService`), the same one for console and auto-approval, and that path owns the transaction. Inside one transaction it reads the before-values, runs the kind's applier, and records the approval in `ai_suggestion_audit`: action, `entity_id` of each row created or changed, and a new `before_json` column. Every row the approval creates or changes is reachable from its proposal, the proposal carries `session_id`, and the actor is `agent:<host_id>`. Field-level provenance (FR-8) is derived from approved proposals.
  - **Undo.**
    - Undoing a session reverts that session's auto-approved proposals (those approved under a `direct` grant), newest-first, from their `before_json`. Proposals approved in the console are user decisions and are kept, as in PRD FR-9 (confirmed by Olivier, 2026-10-03).
    - A target is "kept" when it was updated after the approval by an actor other than this session, or when a dependent row (relation, observation, interaction, merge) was created after the approval by another actor.
    - Undoing a create that has later dependents is "kept".
  - **Interactions.**
    - The content (topic, next step, channel) is an observation (`observation_type = 'interaction'`, observer `agent:<host_id>`), matching the broker `log_interaction` precedent.
    - The same approval writes a `contact_interactions` signal row (`source = 'agent:<host_id>'`, `source_ref` = the observation id; the table stays metadata-only), so `last_interaction_at` and the edge weight keep one source.
    - Interaction observations are embedded like other observations [OPEN: revisit when the FR-17 golden prompts run]. Agent notes stay ordinary observations.
  - **No general change log.** There is no general change-log table (`EntityLifecycleRepository.getEntityHistory` returns one row by primary key). One is added only when a non-agent need appears.

### AD-25 — Consent is per Assistant Host, evaluated per call

- **Binds:** consent storage, the gate chain, the settings host matrix, Agent Activity, notices, migration of existing installs
- **Prevents:**
  - per-category consent surviving beside per-host grants;
  - grants that need a host restart;
  - two consent vocabularies or writers;
  - a revoke that does not apply;
  - an unknown host inheriting rights.
- **Rule:** This reverses all three points of the ADR-013 2026-07-17 amendment.
  - **Storage.**
    - `ConsentService` owns each host's lifecycle (enable, revoke, audit) through one `Consent` entity per host. Per-tool mode (including the separate merge line, AD-23), `redacted_fields`, and `summaries_only` live in a migration-backed satellite, `agent_host_grants`, keyed by `host_id`. Its single writer is the consent settings handler, and its single reader is the dispatcher's gate.
    - `IntegrationType` gains one member, `agent_host`, and `host_id` is a property.
    - `host_id` is self-asserted, an accepted limit (PRD §8.2).
  - **Gate.**
    - Order: `mcp_enabled`, then host grant, then tool mode, then declared profile (AD-27). The check runs on every call against an in-memory cache that every grant or lifecycle write invalidates, so grants and revokes apply on the next call.
    - `tools/list` lists the profile's full catalog whatever the grant, because hosts ignore `notifications/tools/list_changed`. A tool that is off is refused with `TOOL_OFF` ("enable in PersonalFLOW"). Tool registration is a pure, complete enumeration: registration reads neither services nor the gate.
  - **Unknown hosts.** An unknown `host_id` gets a disabled pending grant and a notice. Its calls are refused with `HOST_NOT_ENABLED` until the user enables it.
  - **Notices.** The first call of every session raises a native notice naming the host (FR-15).
  - **Agent Activity.** Calls are logged through `AuditLogService` with `{ at, host_id, session_id, profile, tool, outcome, reason, entity_ids_returned, params_hash }` and never raw params. Erratum (Olivier, 2026-10-27): `at` (timestamp) and the session's declared `profile` (full/slim, AD-27) added.
  - **Replaces the security spec's per-call prompt.** Static Redaction Rules and the Sensitive flag replace the per-call sensitive-field escalation prompt (security spec §2.3 / §7.4) in v1.
  - **Upgrade.** An install with `mcp_enabled` on migrates to one grant, "Unnamed host (before upgrade)", bound to `legacy-unnamed`: read on, write mapped to `propose`, delete dropped [ASSUMPTION: deviates from FR-11's literal wording]. The `mcp_allow_*` settings retire.

### AD-26 — Every install artefact is rendered from one launch config and one catalog

- **Binds:**
  - the `.mcpb` Bundle;
  - the Claude plugin;
  - per-host snippets: Claude Code, Codex / ChatGPT desktop `config.toml`, Cursor, Goose, LM Studio / AnythingLLM `mcpServers` JSON, Hermes `config.yaml`;
  - the Skill Pack.
- **Prevents:**
  - artefacts that disagree on path, host id, profile, or tool list;
  - a core flow that fails on hosts without MCP prompts;
  - a Skill that drifts from the catalog.
- **Rule:**
  - **Single source.** `mcpLaunchConfig.ts` and the tool catalog render every artefact. Each artefact bakes in `--host`, `--profile`, and the descriptor path as arguments; values never pass through env, which some hosts filter. A CI snapshot test covers every artefact and the Skill.
  - **Runtime.**
    - Snippets and the Claude plugin run the proxy on the installed app binary (AD-3).
    - The `.mcpb` uses `server.type: node` with the bundled proxy and declares a `compatibility.runtimes.node` floor.
  - **Claude plugin layout.** `.claude-plugin/plugin.json`, `skills/<name>/SKILL.md`, and a root `.mcp.json` stdio entry.
  - **Where snippets apply.** Renderers refuse to emit snippets while the app runs from a translocated path. Snippets are local-only: a remote or containerised host cannot spawn the binary.
  - **No URLs.** No artefact asks for a URL.
  - **Prompts.** MCP prompts may exist, but no core flow depends on them; `who-is-this`, `just-met-someone`, and `weekly-review` are mirrored into Skill sections and tool descriptions.
  - **Host tiers.**
    - First tier: Claude Desktop, Claude Code, Codex.
    - Secondary: ChatGPT desktop.
    - Unsupported: ChatGPT web. PersonalFLOW hosts no relay.

### AD-27 — Tool profiles are declared by the artefact; Zero-Cloud is a documented configuration

- **Binds:** the catalog and Skill rendering, the call-time gate, the local-host install path, Zero-Cloud docs and defaults
- **Prevents:**
  - a global "slim mode" that degrades cloud hosts;
  - slim tools with different semantics from full tools;
  - a hidden tool that still executes;
  - promising Zero-Cloud users the agentic mail workflows.
- **Rule:**
  - **Profiles.**
    - The profile is `full` or `slim`, and the install artefact declares it (`--profile`). Hosts never refresh their tool list, so the profile must be known before the ledger answers.
    - The call-time gate refuses tools outside the declared profile with `NOT_AVAILABLE_TO_HOSTS`. Changing profile means reinstalling the artefact.
    - Slim is a curated subset (about six to eight) of the same tools, with no composite tools in Cut 1. Catalog and Skill render per profile.
  - **Zero-Cloud Profile.** A local Assistant Host labelled "experimental — lookup and Q&A". Its defaults are read plus propose and the slim profile. Its documented config sets a context of at least 32k explicitly in the model runtime (for Ollama, `OLLAMA_CONTEXT_LENGTH` or the app setting).
  - **Limits.** PersonalFLOW cannot verify where the model runs, so Zero-Cloud is documented configuration plus defaults, not an enforced mode. Zero egress is proven by the documented process-level connection check (PRD FR-32).

### AD-28 — Services emit graph changes through an injected port (amends AD-16)

- **Binds:** every service method that commits a graph or Inbox mutation, `TransactionManager`, the composition root (AD-7), the Electron adapter, the 14 current direct `broadcastKgChange` call sites
- **Prevents:**
  - each new caller (socket dispatcher, broker, sync engine, plugin) having to remember to broadcast;
  - services importing Electron;
  - a broadcast for a write that rolled back;
  - two outward change channels.
- **Rule:**
  - **The port.** Services emit `{ entity_type, operation, entity_ids }` through a `GraphChangePort` that the composition root injects. The Electron adapter implements the port by calling `broadcastKgChange` and coalesces changes per tick: one broadcast per `(entity_type, operation)`, with the ids merged. Tests inject a recording port; other compositions inject a no-op. Services import no Electron.
  - **After commit.**
    - An emission inside a `TransactionManager` scope is buffered and flushed after the outermost COMMIT, and dropped on ROLLBACK.
    - The scope must survive across `await`s (for example, `AsyncLocalStorage`), because `withTransaction` runs async callbacks on the shared connection.
    - An emission outside any scope flushes immediately.
  - **Existing emitters.** `EntityEventEmitter` and `RelationshipEventEmitter` stay in-domain for workflow subscribers. They emit before commit, so they are not the outward channel and adapters must not broadcast from them.
  - **Migration.**
    - The 14 direct call sites (handlers, initialization, the calendar plugin) move to the port.
    - Until its service emits, a path keeps its handler broadcast.
    - Coalescing makes transient double emission harmless, but the end state is one emitter per mutation.
  - **CI gate (AD-20).**
    - A ratchet baseline of direct `broadcastKgChange` and `kg:change` `sendToRenderer` call sites outside the Electron adapter; the count may only shrink.
    - No `electron` imports under `src/services/**`.
    - Each service write method's test asserts its emission through a recording port.
  - **Trade-offs accepted.**
    - Services gain an outward side-effect dependency.
    - After-commit buffering couples emission to `TransactionManager` scope tracking.
    - Bulk operations rely on coalescing to avoid broadcast storms.
    - No static gate proves every mutation emits; the ratchet only proves nobody bypasses the port.
    - The rejected alternative (each non-IPC caller broadcasts, as handlers do) keeps services pure but repeats the missing-broadcast bug class for every new ingress.

### AD-29 — All text generation goes through one provider port; Ollama is the only backend

- **Binds:**
  - `AIProviderManager` (the port) and `OllamaProvider`;
  - `LLMProviderRegistry` and its callers: chat, chat extraction, plain-language queries (`NLQueryService`), `LLMExtractionHelpers`, the `ai.useRegistryForDedup` path;
  - `EntityExtractionService`, `DuplicationAnalysisService` (the dedup LLM band), `SenderClassificationService`;
  - the AD-14 child (`src/main/aiProcess.ts`, `huggingFacePipelines.ts`);
  - the handlers that probe Ollama (`aiHandlers.ts`, `aiProviderHandlers.ts`), the `ai.*` settings, `ai.config.ts`, the Ollama setup screens.
- **Prevents:**
  - a feature that keeps running on, or silently breaks without, the bundled model;
  - two Ollama clients, two default models, or two availability checks that disagree;
  - a missing model turning a dedup pair into an automatic merge;
  - generation that differs by machine because the model tag, context size or thinking flag drifts.
- **Rule:**
  - **One port.** `AIProviderManager` is the only generation client and the only code that talks to Ollama. `LLMProviderRegistry` either delegates to it or retires; it keeps no client, cache, default model or setting of its own. Extraction, sender classification and the dedup LLM band move from the bundled Transformers pipeline to Ollama through the port. The Ollama base URL, model tag, `num_ctx` and the `think` flag live in one constant module.
  - **Ollama only.** `ai.mode` collapses to `ollama`, and `local` and `cloud` migrate to it (AD-32). No cloud generation SDK is called. No `text-generation` pipeline is ever created, and the AD-14 child keeps only embeddings.
  - **Model.** The default is pinned by exact tag, `qwen3.5:4b-q4_K_M`. The user may choose `qwen3.5:9b-q4_K_M` ("better answers, slower", 16 GB or more) or another installed model that offers tool calls and fits the memory floor. The choice is saved once as `ai.model`. Every request sends `num_ctx` explicitly, because the default is 4096 and per community reports overflow truncates silently. Queries and extraction send `think: false`. A minimum Ollama version is pinned next to the tag.
  - **Availability.** One status read is the only poller. It reports `os_unsupported`, `not_installed`, `not_running`, `ollama_outdated`, `model_missing`, `other_model_available`, `below_memory_floor` or `ready`. Every caller and every screen, including setup screens that recheck while open, reads it; none probes Ollama itself. The memory floor is 8 GB on Apple Silicon and 16 GB on Windows or other CPU-only machines. A call that fails after `ready` is reported the same way as a status that is not `ready`.
  - **Degradation.** When the status is not `ready`, generation features turn off and say why, with a link to setup. Embeddings and built-in semantic search (AD-14) do not depend on Ollama. A dedup pair that would have needed the LLM band goes to the review band. It is never auto-merged and never marked `llm_verified`.
  - **CI gate (AD-20).** Outside the port and the constant module, these are forbidden:
    - imports of `TextGenerationService`, `ai-sdk-ollama`, `ollama` and `@ai-sdk/*`;
    - a `'text-generation'` pipeline task;
    - the `11434` literal.

    Each generation-dependent service has a test that runs with the status not `ready`.

  - **Confirmed (Story 91.6, 2026-12-11).** The evaluation set `eval/nl-query/` (20 intents in English, French and German, `think: false`, k = 20) confirms the default tag, keeps the minimum Ollama version at 0.40.0, and sets SM-L4 at pass@1 ≥ 0.65 on the default model, overall and in each language (`eval/nl-query/gate.json`; `npm run eval:nl-query` is the release gate). Changing the default tag is a seed change to this Rule, not a new AD.

### AD-30 — One writer registers PersonalFLOW in an assistant's own configuration

- **Binds:** the guided registration flow (PRD FR-L33), Claude Desktop `claude_desktop_config.json`, Codex / ChatGPT desktop `~/.codex/config.toml`, the skills folder `~/.agents/skills/`, the Skill Pack export, `ASSISTANT_HOST_IDS`, AD-25 grants, AD-26 rendering
- **Prevents:**
  - a second renderer of launch arguments that drifts from AD-26;
  - two hosts that share one config file overwriting each other's entry and host id;
  - an install that drops another tool's servers, the host's own keys or comments;
  - a half-written config after a crash;
  - registration that reports success for a step that still needs the user;
  - a grant written outside the AD-25 writer, or a grant nobody asked for;
  - an entry whose launch command breaks on the next update and fails without the user seeing it;
  - a revoked host whose entry stays in its config, or comes back on the next launch.
- **Rule:**
  - **Host table.** AD-26 owns one table that gives each host its config file, server key (`personalflow`) and `--host` id. Two hosts that read the same file share one row and one id. ChatGPT desktop and Codex both read `~/.codex/config.toml`, so they share one entry and one grant. A CI snapshot rejects one file and key mapped to two ids.
  - **Content.** The entry and the skills come from the AD-26 renderers (`mcpLaunchConfig.ts`, the Skill Pack). The writer only places them and never builds arguments. The AD-26 translocation refusal applies.
  - **One unit, in main.** A single host-config writer in main does every write to an assistant's files, skills included (AD-3). The renderer asks through typed IPC. Whether an assistant is connected is read from the AD-25 grant and the writer's own check of the file, never from a third source.
  - **Merge, never rewrite.**
    - The writer reads the file and adds or replaces only the PersonalFLOW entry. Every other key, table and comment is kept.
    - Claude's JSON is parsed and merged. Codex's TOML is edited as text; the `codex` CLI is not run.
    - Before each write the original is backed up. The write goes to a temporary file and is renamed into place.
    - A second run gives the same file. An existing entry from the `.mcpb` or the plugin is detected and reported, not duplicated.
  - **Stable launch path.**
    - The entry's command is a path that survives updates: the installed app's own stable executable, as AD-26 renders it.
    - It is never a versioned or toolchain path, such as a Homebrew Cellar path or the `process.execPath` of a dev build.
    - Hosts fail silently on a missing command: ChatGPT shows nothing in chat, and Claude Desktop only writes to its log.
    - So on every PersonalFLOW launch the writer re-checks the entry of each host with an active grant against the current AD-26 render. If the entry is stale or its command is missing, it rewrites only that entry under the merge rules above, and the app reports that the assistant must be restarted. A host without an active grant never gets an entry back from this check.
  - **Skills.** For ChatGPT / Codex the writer copies the skills into `~/.agents/skills/<name>/`. Claude Code reads the same folder, and so does the Code tab in Claude Desktop. Claude Desktop cannot take skills silently, so its skills are a guided step. The app saves the Skill Pack ZIP and shows where to upload it (Customize > Skills), noting that code execution must be on.
  - **Results.** Each step reports separately: server registered, skills installed (or "one step left" for Claude), and "restart the assistant". A failed step that can be retried shows no manual instructions. A host known not to support self-registration goes straight to the AD-26 snippet (manual setup).
  - **Consent.** The one confirmation does two things through the consent settings handler:
    - It writes that host's AD-25 grant (read and propose, default redaction). Re-registering an existing host keeps its settings.
    - It turns `mcp_enabled` on if it is off.

    Turning the switch on from this path never creates the `legacy-unnamed` grant. That grant is still created where Story 71.3 decision A creates it today: when the user turns agent access on in Settings outside this flow, and in the AD-25 upgrade step. So the guided path must turn `mcp_enabled` on without going through `enableLegacyOnAgentAccess()`. This narrows decision A for new users. The writer itself writes no consent state.

  - **Revoke removes the entry.**
    - Revoking a host goes through the consent settings handler. It first revokes the AD-25 grant, so calls are refused at once. It then asks the writer to remove the PersonalFLOW entry from that host's config, under the merge rules above, and the skill folders it copied into `~/.agents/skills/`.
    - ChatGPT desktop and Codex share one entry and one grant, so revoking one disconnects both. The confirmation says so.
    - An entry the writer did not place (from the `.mcpb` or the plugin) is not edited. The app tells the user where to remove it. Skills the user uploaded to Claude Desktop stay too, and the app shows where to delete them.
    - If the removal fails, the grant stays revoked and the app reports the leftover entry with a retry. The launch check also removes any PersonalFLOW entry it finds for a host whose grant is revoked.

  - **Verified on macOS (Q3 hands-on, 2026-12-07).**
    - Claude Desktop and ChatGPT desktop each started a stdio server from an entry written by another program, after a restart. Both answered a tool call: Claude in a regular chat and in the Code tab, ChatGPT on the Free plan.
    - ChatGPT loaded the skill from `~/.agents/skills/`.
    - Each app rewrote its own config file and kept the entry.
    - Windows paths and plan gating are documented, not tested. Plan gating can change, so the release smoke test repeats the checklist.

### AD-31 — Hidden sources are switched off in code, from one list

- **Binds:**
  - the Gmail, LinkedIn, calendar and Outlook plugins and their schedulers, and `PluginRegistry`;
  - core handler groups that serve those sources (`linkedinTabHandlers`, `emailTagWorkflowHandlers` and the like), the OAuth callback routes, startup backfills, `loadExternalConnectors()`;
  - the AD-26 tool catalog and Skill Pack text;
  - renderer routes, menus, empty states and prompts (PRD FR-L7 to FR-L9, FR-L23).
- **Prevents:**
  - a hidden source that comes back because a user setting or a default re-enables it;
  - a handler, callback route, backfill, job, notice, prompt or tool description that leaks a hidden feature;
  - each screen keeping its own list of what is hidden;
  - deleting code the product wants back later.
- **Rule:**
  - **One list.** A build-time constant names the hidden sources. It is not a user setting, and `PluginRegistry`'s per-plugin `enabled` setting cannot override it (today that setting defaults to enabled).
  - **Every startup site reads it.** For a hidden source:
    - the composition root skips the plugin's `onLoad`, so its schedulers never start;
    - core handler groups, callback routes, backfills and external connectors for that source are not registered;
    - the catalog and Skill renderers name no hidden source;
    - renderer surfaces read the same list through typed IPC and render no entry point.

    The code stays in the tree.

  - **Release gate (AD-20).** A CI boot test with the list active asserts that no hidden channel family is registered and that no catalog or Skill text names a hidden source. The SM-L6 walkthrough (fresh and upgraded install) is the manual check.
  - **Upgrade.** Credentials and consent for hidden sources are handled once by AD-32, not by the hidden plugins, which never load.

### AD-32 — One ordered upgrade runner handles the Contact-Focused upgrade

- **Binds:** PRD FR-L28 (every row), the `ai.mode` migration (AD-29), bundled-model deletion, hidden-source credentials and consent (AD-31), the one upgrade dialog, onboarding state, the AD-25 consent backfill
- **Prevents:**
  - three "run once" steps with their own markers, order and retry rules;
  - two upgrade dialogs, or none;
  - a model file deleted before `ai.mode` moves, which makes the app download the bundled model again;
  - deleting the shared models folder and breaking embeddings;
  - credentials gone while Consent and integration entities still say "connected";
  - onboarding progress read in two ways.
- **Rule:**
  - **One runner in main.** It runs before the consent backfill and other startup backfills. Each step has its own marker and is retried on the next launch until it succeeds. Steps run in this order:
    1. Migrate `ai.mode` to `ollama`.
    2. Delete the bundled generation model by its exact model id. A test asserts the embeddings model survives.
    3. For each hidden source, first withdraw its Consent through `ConsentService` (audited `consent_change`, reason `hidden_source_upgrade`) and mark its integration entities disconnected. Then try the provider revoke as host-owned code (AD-8), while the token still exists. Then delete stored credentials by the keychain service names in `oauth-core/providers.ts`, across every `integration_id` of that source. Graph data is kept. If the revoke fails (offline), the credentials are still deleted and the user is told how to revoke at the provider. Each sub-step is idempotent, so a retry after an interruption resumes at the first unfinished one; at no point are credentials gone while Consent still says "connected".
    4. Show the single FR-L28 dialog once, with no "remind me later", then seal it.
  - **Untouched.** The runner never calls the AD-30 writer. Connected assistants keep their grants and entries and are not re-confirmed.
  - **Onboarding first.** On an upgraded install that never finished onboarding, steps 1 to 3 run at once and the dialog waits until onboarding ends. Onboarding state has one reader, `UserService.getOnboardingStatus` (the raw SQL in `earlyHandlers.ts` moves to it). The upgrade maps old step numbers onto the new three-step flow.

```mermaid
flowchart LR
  renderer[renderer] --> clients[ipc clients]
  clients --> preload[preload]
  preload --> handlers[IPCHandlerFactory]
  handlers --> services[kg services]
  services --> repos[repositories]
  repos --> sqlite[SQLite]
  plugins[plugins] --> ctx[PluginContext]
  ctx --> services
  proxy[stdio proxy] --> socket[ledger socket]
  socket --> dispatcher[Agent Surface dispatcher]
  dispatcher --> tools[agent tools]
  tools --> pack[AgentSurfaceServices]
  pack --> services
  intents[App Intents] --> broker[broker]
  broker --> handlers
```

Agent write path (AD-21 to AD-25, AD-28):

```mermaid
sequenceDiagram
  participant H as Assistant Host
  participant P as stdio proxy
  participant D as Dispatcher (main)
  participant G as Consent gate
  participant S as Services
  participant I as Suggestions Inbox
  H->>P: tools/call (MCP)
  P->>D: call {host_id, session_id, tool, args}
  D->>G: mode for (host, tool)
  alt propose
    D->>S: create ai_suggestions row + provenance
    S-->>I: pending proposal
  else direct
    D->>S: proposal auto-approved via applier, before_json recorded (one tx)
  else off or unregistered
    D-->>P: refused, audited
  end
  S-->>D: GraphChangePort emits after commit
  D->>D: response filter, audit
  D-->>P: typed envelope
  P-->>H: MCP result
```

## Consistency Conventions

| Concern              | Convention                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product name         | PersonalFLOW in user-facing copy; `personalflow` / `com.personalflow.crm` in identifiers                                                                                                                                                                                                                                                                                                                      |
| IPC channel names    | Existing families stay as enumerated in `src/main/preload/` and `src/electron/CLAUDE.md`. Some use a `kg:` prefix, some do not. New families pick one prefix and register all three mirrors. Do not invent a third pattern.                                                                                                                                                                                   |
| Handler files        | Split by operation when a file grows past maintainability; follow existing `contact/` and `company/` splits                                                                                                                                                                                                                                                                                                   |
| Facades              | `EntityServiceFacade`, `RelationshipServiceFacade`, `SearchServiceFacade`, `IntelligenceServiceFacade`, plus settings/suggestion facades. The "7 facades" model is dead. New behavior goes on a specialist, not a growing facade.                                                                                                                                                                             |
| Tests                | Vitest projects in `tests/CLAUDE.md`: `node` (colocated unit), `node-db` (`tests/integration`, real SQLite, sequential), `happy-dom` (React). PR CI does not run full integration.                                                                                                                                                                                                                            |
| i18n                 | `useTranslation()` for user-facing strings. App Intents `IntentDialog` literals are a documented exception (ADR-0035).                                                                                                                                                                                                                                                                                        |
| React keys           | Stable ids, never array indexes                                                                                                                                                                                                                                                                                                                                                                               |
| Accessibility        | `DialogDescription` on dialogs; `aria-label` on icon-only buttons; color is never the sole indicator. Radix/shadcn for interactive controls.                                                                                                                                                                                                                                                                  |
| Logging              | Never log tokens, passwords, full email bodies, or raw PII. Production disables debug.                                                                                                                                                                                                                                                                                                                        |
| Auto-update          | `electron-updater` with GitHub Releases. Non-blocking; failure must not prevent app use.                                                                                                                                                                                                                                                                                                                      |
| Intro paths          | One implementation (`IntroPathService`), used by `kg:search:findPath` and MCP `find-path`. Path ranking never reads `relationship_scores` or any signal derived from a hidden source (AD-31). Added 2026-12-15 (Epic 95).                                                                                                                                                                                     |
| Graph visualization  | `@xyflow/react` plus `sigma` / `graphology` as already shipped. Do not add a second graph library.                                                                                                                                                                                                                                                                                                            |
| Agent tool names     | Existing kebab-case verbs (`find-contacts`, `propose-contact`). Proposal tools start with `propose-`. No `kg:` prefix on agent tools.                                                                                                                                                                                                                                                                         |
| Agent actor / source | `agent:<host_id>` in `created_by` / `updated_by`, `source_context`, and observation `observer`. The `contact_interactions` signal rows use `source = 'agent:<host_id>'`. `host_id` is kebab-case from the closed `AssistantHostId` union in one module (`claude-desktop`, `claude-code`, `codex-cli`, `chatgpt-desktop`, `cursor`, `goose`, `hermes`, `lm-studio`, `anythingllm`, reserved `legacy-unnamed`). |
| Agent errors         | Typed codes in the tool result, never an empty success: `LEDGER_NOT_RUNNING`, `MCP_DISABLED`, `HOST_NOT_ENABLED`, `CONSENT_REVOKED`, `TOOL_OFF`, `NOT_AVAILABLE_TO_HOSTS`, `RATE_LIMITED`, `PROTOCOL_MISMATCH`, `TIMEOUT`. Every response carries the "via PersonalFLOW" marker.                                                                                                                              |
| ADR location         | New ADRs go under `docs/05-implementation/adr/`. Cite `docs/architecture-decisions/` for the 2026-04/05 series until those files are indexed together.                                                                                                                                                                                                                                                        |

## Stack

Seed distilled 2026-09-02 from `package.json`. The manifest wins if this table drifts.

| Name                            | Version        |
| ------------------------------- | -------------- |
| Electron                        | ^42.0.0        |
| Node engines                    | >=22.14.0      |
| TypeScript                      | ^6.0.2         |
| React                           | ^19.1.0        |
| electron-vite                   | ^5.0.0         |
| Vite                            | ^7.1.7         |
| better-sqlite3-multiple-ciphers | ^13.0.3        |
| sqlite-vec                      | ^0.1.7-alpha.2 |
| electron-updater                | ^6.6.2         |
| Zod                             | ^4.3.6         |
| Zustand                         | ^5.0.11        |
| Tailwind CSS                    | ^4.2.1         |
| i18next                         | ^26.3.1        |
| Vitest                          | ^4.1.6         |
| onnxruntime-node                | ^1.24.3        |
| graphology                      | ^0.26.0        |
| sigma                           | ^3.0.2         |
| App (package version)           | 2.0.4          |
| @modelcontextprotocol/sdk       | ^1.27.1        |

The MCP SDK row is seed: AD-21 requires serving MCP `2026-07-28`, which the 1.x line predates. The proxy story picks and pins the SDK line that serves both revisions. Credential storage is Electron `safeStorage` (no `keytar` package). Text generation: Ollama only (AD-29), default model `qwen3.5:4b-q4_K_M`, alternative `qwen3.5:9b-q4_K_M`; Ollama 0.40.x was current at the 2026-12-06 amendment. The bundled `onnx-community/gemma-3-1b-it-ONNX` model is retired. Embeddings: `Xenova/all-MiniLM-L6-v2` on Transformers.js, independent of Ollama.

## Structural Seed

Enumerate these roots; do not treat the list as a file-level freeze.

```text
src/
  core/composition/     # CoreServiceRegistry, ElectronAdapter, AgentSurfaceServices builder
  database/migrations/  # schema truth
  electron/handlers/    # IPCHandlerFactory + migrated handlers
  electron/security/    # CSP, networkGuard
  main/                 # boot, preload, db
  macos/                # broker + App Intents (Swift)
  mcp/                  # External Agent Surface: tools, stdio proxy, skill render
  plugins/              # gmail, apple-contacts, linkedin, calendar, oauth-core
  repositories/
  renderer/src/         # inner src/ required by electron-vite; do not flatten
  services/kg/          # facades + specialists
  utils/keychain.ts     # safeStorage
extensions/linkedin/    # Chrome capture extension
```

Boot: composition root builds infrastructure → KG core → plugins `onLoad` → `registerHandlers` before window creation.

## Capability → Architecture Map

Mapped to PRD areas, not FR numbers.

| Capability area                                                                                         | Lives in                                                                                          | Governed by                       |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------- |
| Contact and company CRUD, career history, observations                                                  | `EntityServiceFacade`, entity/contact/company handlers                                            | AD-1, AD-4, AD-5, AD-16           |
| Search, dedup, merge                                                                                    | `SearchServiceFacade`, `workflows/deduplication`, `workflows/merge`                               | AD-1, `src/services/kg/CLAUDE.md` |
| Gmail import                                                                                            | `src/plugins/gmail/`                                                                              | AD-8, AD-9, AD-10, AD-11          |
| Apple Contacts                                                                                          | `src/plugins/apple-contacts/` + Swift helper                                                      | AD-8, AD-13, AD-19                |
| LinkedIn capture / DMA                                                                                  | `src/plugins/linkedin/`, `extensions/linkedin/`                                                   | AD-8, AD-10                       |
| Calendar                                                                                                | `src/plugins/calendar/`, `calendar-core/`                                                         | AD-8, AD-9, AD-19                 |
| Local AI: Ollama generation, embeddings                                                                 | `AIProviderManager` (generation), `TransformersService`, `EntityEmbeddingService` (embeddings)    | AD-14, AD-29                      |
| Privacy, consent, audit, export                                                                         | privacy/settings handlers, `AuditLogService`                                                      | AD-10, AD-11, AD-12               |
| Auto-update                                                                                             | `electron-updater` via update handlers                                                            | Stack + conventions               |
| Agent Surface: live-app serving, not-running behaviour, host session (Assistant Front-End FR-1 to FR-3) | `src/mcp/` proxy + ledger-side socket and dispatcher in main                                      | AD-2, AD-3, AD-18, AD-21, AD-22   |
| Proposal-first writes, provenance, session undo, Direct Write (FR-4 to FR-10)                           | dispatcher, `ai_suggestions` + `ai_suggestion_audit`, duplicate review queue, Agent Sensor plugin | AD-16, AD-23, AD-24, AD-28        |
| Per-host consent, redaction, Agent Activity, first-use notice (FR-11 to FR-15)                          | `ConsentService`, `AuditLogService`, settings host matrix                                         | AD-10, AD-25                      |
| Skill Pack, Bundle, plugin, snippets (FR-16 to FR-19)                                                   | `src/mcp/skill/`, `mcpLaunchConfig.ts` renderers                                                  | AD-26                             |
| Guided assistant registration (Contact-Focused FR-L33)                                                  | host-config writer in main, consent settings handler                                              | AD-25, AD-26, AD-30               |
| Hidden sources (Contact-Focused FR-L7 to FR-L9, FR-L23)                                                 | composition root, `PluginRegistry`, handler groups, catalog renderers                             | AD-8, AD-26, AD-31                |
| Contact-Focused upgrade and onboarding state (FR-L28, FR-L31, FR-L32)                                   | upgrade runner in main, `UserService`                                                             | AD-12, AD-25, AD-29, AD-32        |
| Zero-Cloud Profile (FR-31 to FR-33)                                                                     | docs + per-host defaults                                                                          | AD-27                             |
| Spotlight / Shortcuts                                                                                   | `src/macos/app-intents/`                                                                          | AD-2, AD-13                       |
| Network visualization                                                                                   | renderer RelationshipGraph / graph-mode                                                           | conventions (sigma/graphology)    |

## Deferred

| Item                                                                   | Why it can wait                                                                                                                         | Revisit when                                                                                  |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `ses.setPermissionRequestHandler` on remote sessions                   | LinkedIn tab already sandboxed                                                                                                          | Next change to that BrowserWindow                                                             |
| Collapse renderer IPC to one client module                             | Typed clients are the mandated new path; leftover `.d.ts` still confuses agents                                                         | Next IPC family addition                                                                      |
| Merge ADR folders into one index                                       | Two trees exist; citing both is enough                                                                                                  | Docs cleanup, not a runtime fork                                                              |
| Shard epics 50–59 into `epics/`                                        | `epics.md` is the remediation program on purpose                                                                                        | When that program is closed                                                                   |
| Generic undo Command stack from 2026-02-04                             | Soft-delete undo window and merge-undo work exist; a second stack would split writers                                                   | Only if merge undo cannot be finished on the current path (Epic 43)                           |
| Tauri / Linux / team-shared graphs                                     | PRD Vision; would reopen AD-2 and AD-3                                                                                                  | Explicit Vision milestone                                                                     |
| Loopback TCP fallback for sandboxed hosts (Claude Cowork VM bridge)    | Not needed until proven; AD-21 forbids network listeners                                                                                | A hands-on test shows the bridge cannot reach the socket — then amend AD-21                   |
| Streamable HTTP port, ChatGPT web, MCP Apps widgets                    | No host in Cut 1/2 needs them; ChatGPT web needs a relay PersonalFLOW will not host                                                     | A host requires it and the no-relay rule still holds                                          |
| Composite slim-profile tools                                           | Subset first; composite tools would fork semantics                                                                                      | In-house local-model eval (research R6) shows the subset fails                                |
| Dedicated agent-activity table                                         | `AuditLog` entities suffice at single-user volume                                                                                       | Agent Activity queries exceed the panel's one-second budget                                   |
| Google Calendar grant re-home (PRD Q1), query expressiveness (PRD Q12) | Not Cut 1                                                                                                                               | Cut 3 design; Cut 2 golden prompts                                                            |
| General change-log table                                               | Approved proposals are the agent change record (AD-24); no other consumer needs one yet                                                 | A non-agent need appears (user-edit history, audit export)                                    |
| Separate signed proxy executable; `RunAsNode` fuse off                 | Accepted risk for Cut 1 (AD-3); the artefact runtime is re-rendered from one launch config (AD-26)                                      | Before public beta                                                                            |
| A CLI (`pflow`) as a second client of the ledger wire                  | Withdrawn from Cut 1 (Olivier, 2026-10-05); its DB-opening standalone mode retires with the headless path (AD-2). It was never packaged | A user need for a terminal surface appears — then amend AD-21 to admit a second wire client   |
| Claude plugin stdio loading in Claude Desktop 3P mode                  | Documented for org plugins, inferred for user-installed                                                                                 | Hands-on test before onboarding promises it; fallback is Skill upload + Developer stdio entry |
| Windows host registration and plan gating (AD-30)                      | Documented only; macOS is the first target                                                                                              | Before onboarding claims Windows support — run the Q3 checklist on Windows                    |
| Default model tag and SM-L4 threshold (AD-29)                          | Confirmed by Story 91.6 on one 64 GB Apple Silicon machine; speed at the 8 GB floor and Ollama 0.40.0–0.40.20 are unmeasured (DW-1231)  | A run on an 8 GB or Windows machine misses the gate; Windows floor may rise                   |
| tsyringe, `node-mac-contacts`, `keytar`, generic `JobSchedulerService` | Withdrawn. Do not implement "because the old doc said so."                                                                              | Never, unless a new AD replaces AD-7 / AD-12 / AD-19                                          |

## Withdrawn (2026-02-04)

These were decisions in the previous distill. They are not binding. Implementing them is a regression.

| Old decision                                                             | Replaced by                                 |
| ------------------------------------------------------------------------ | ------------------------------------------- |
| Electron 38 / TypeScript 5.9 as the stack                                | `package.json` (AD stack seed)              |
| `tsyringe` + `@singleton()`                                              | AD-7 composition root                       |
| `node-mac-contacts`                                                      | Swift helper + plugin (AD-8, AD-13)         |
| `keytar`                                                                 | AD-12 `safeStorage`                         |
| Services never throw; always `ServiceResult`                             | AD-6                                        |
| Transform keys only in IPC handlers                                      | AD-5                                        |
| Tests only as `*.test.ts` beside source                                  | `tests/CLAUDE.md` (three Vitest projects)   |
| Generic SQLite `JobSchedulerService`                                     | AD-19                                       |
| "7 facade services" as the model                                         | Facades + specialists + plugins (enumerate) |
| Channel shape strictly `domain:action` with no `kg:` prefix              | AD-4 plus existing family prefixes          |
| Architecture "READY / HIGH confidence" checklist with frozen file counts | This spine; counts are not invariants       |

## Withdrawn (2026-10-03)

These were binding before the Assistant Front-End PRD (Cut 1). They are reversed. Implementing them is a regression.

| Old decision                                                                                                                                        | Replaced by         |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Headless MCP opens the DB; writes refused while the app runs                                                                                        | AD-2, AD-21         |
| Per-category MCP consent (`mcp_allow_read` / `_write` / `_delete`)                                                                                  | AD-25               |
| Granting a category needs an MCP server restart                                                                                                     | AD-25               |
| `merge-contacts` classified as an ordinary write; delete tools on the surface                                                                       | AD-23               |
| Write tools default on                                                                                                                              | AD-23, AD-25        |
| User-run tunnel to a loopback HTTP port for ChatGPT web                                                                                             | AD-21, AD-26        |
| Per-call sensitive-field consent prompt (security spec §2.3 / §7.4); blocking first-connection prompt (§6.3); headless read-only fallback (§6.4 B2) | AD-21, AD-22, AD-25 |
| Callers broadcast `kg:change`; services never broadcast                                                                                             | AD-28               |
| `merge-contacts` as an agent tool; direct agent writes outside proposals                                                                            | AD-23, AD-24        |
