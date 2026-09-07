---
name: PersonalFLOW
type: architecture-spine
purpose: build-substrate
altitude: initiative
paradigm: local-first knowledge-graph desktop
scope: Electron app, MCP server, macOS broker and App Intents, Chrome LinkedIn extension
status: final
created: 2026-01-29
updated: 2026-09-03
binds:
  - prd.md capability contract
sources:
  - _bmad-output/planning-artifacts/prd.md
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

**Local-first knowledge-graph desktop.** All durable relationship data is entities, relations, and observations in one encrypted SQLite file on the user's machine. Electron splits UI (renderer) from privileges (main). Integrations are host-loaded plugins that receive capabilities; they do not own the graph. OS surfaces (App Intents, Spotlight) and the Chrome extension are clients of a broker or of IPC, never second writers.

Layer map:

| Paradigm layer | Lives in                                                               |
| -------------- | ---------------------------------------------------------------------- |
| Presentation   | `src/renderer/`                                                        |
| IPC boundary   | `src/main/preload/`, `src/renderer/src/ipc/`, `src/electron/handlers/` |
| Domain         | `src/services/kg/` facades and specialists                             |
| Persistence    | `src/repositories/`, `src/database/migrations/`                        |
| Extensions in  | `src/plugins/` (PluginRegistry + ConnectorRegistry)                    |
| Extensions out | `src/mcp/` (External Agent Surface)                                    |
| OS broker      | `src/macos/personalflow-broker/`, `src/macos/app-intents/`             |

```mermaid
flowchart TB
  renderer[Renderer React]
  preload[Preload contextBridge]
  main[Electron main]
  db[(Encrypted SQLite)]
  plugins[Plugins]
  helper[Swift Contacts helper]
  broker[personalflow-broker]
  intents[App Intents and Spotlight]
  mcp[MCP headless]
  renderer --> preload --> main
  main --> db
  main --> plugins
  plugins --> helper
  intents --> broker --> main
  mcp --> db
```

## Invariants & Rules

### AD-1 — Knowledge graph is the system of record [ADOPTED]

- **Binds:** all contact, company, interaction, and note persistence
- **Prevents:** a parallel `contacts` table, Attio-style deal/partnership objects, or REST resources as a second model
- **Rule:** Durable CRM data is rows in `entities`, `relations`, and `observations` plus satellite tables added by migrations. New attributes go on entity properties or a migration-backed satellite. Do not introduce a relational CRM schema beside the graph. `instructions/data_model.md` is historical and must not be implemented.

### AD-2 — Single writer for the encrypted database [ADOPTED]

- **Binds:** Electron main, MCP headless, macOS extensions, Chrome extension, Swift helpers
- **Prevents:** two processes opening the same encrypted SQLite file as writers; App Intents or the extension opening the DB directly
- **Rule:** Only one process at a time may hold the writer connection. Electron main is the writer while the app runs. App Intents, Spotlight, and the Chrome extension never open SQLite. When Electron is down, the broker may queue; it must not open the DB. MCP headless (`McpAdapter` over `CoreServiceRegistry`) is a separate process that can open the file — do not run it as a writer against a file Electron already holds. Enforcement: `{dbPath}.writer.lock` (`src/database/dbWriterLock.ts`); Electron always acquires (steals live MCP); MCP acquires only when free and denies write/delete tools otherwise.

### AD-3 — Renderer is unprivileged [ADOPTED]

- **Binds:** every `BrowserWindow` and webview, including the LinkedIn tab
- **Prevents:** `nodeIntegration`, disabled context isolation, unsandboxed remote content, raw `ipcRenderer` in React
- **Rule:** `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true`. Preload exposes `kg` and `electron` (`platform` only) via `contextBridge`. Production `webSecurity` stays on. CSP is set on the session. Navigation is allowlisted. Do not add `window.api`. Do not load remote content with Node integration. Packaged binaries flip `electronFuses` in `electron-builder.config.cjs` (Node options / inspect off; embedded ASAR integrity + `OnlyLoadAppFromAsar` on). `RunAsNode` stays **on**: packaged MCP launch (`src/electron/mcp/mcpLaunchConfig.ts`) runs the app binary with `ELECTRON_RUN_AS_NODE=1` so the Electron-ABI SQLite module loads. AD-14 utilityProcess replaced in-process inference forks, not this MCP path. Unsigned `NODE_ENV=development` packs leave fuses unset so local debugging still works.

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

- **Binds:** Electron boot, MCP boot, tests that construct the graph
- **Prevents:** `tsyringe` / Inversify / `container.resolve`; silent `new Service()` in random modules
- **Rule:** Wire services in `src/core/composition/` (`CoreServiceRegistry`, `ElectronAdapter`, `McpAdapter`). New construction of `MainDatabaseService`, `CoreServiceRegistry`, `ElectronAdapter`, or `McpAdapter` outside approved sites fails `tests/unit/architecture/composition-root-gate.test.ts`. The 2026-02-04 `tsyringe` decision is withdrawn. Compatibility `toLegacyServices()` exists only until typed handler containers replace the `Services` bag (ADR-008 exit).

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

- **Binds:** Transformers.js, ONNX, embeddings, entity extraction
- **Prevents:** CPU inference on Electron main as the steady state; treating in-process "workers" as isolation
- **Rule:** Long-running inference belongs in an Electron `utilityProcess` (or equivalent process isolation) with MessagePort correlation, timeout, and crash restart. Live path: `src/main/aiProcess.ts` (child, inference only) and `AIProcessManager` (parent). Main still persists embeddings (AD-2). `EntityEmbeddingService` in-process concurrency is not that isolation. Headless MCP may keep Transformers.js in-process because it is already a separate OS process. Do not use `child_process.fork` for this — it fights Electron fuses (`RunAsNode`).

### AD-15 — Relation types are a closed union [ADOPTED]

- **Binds:** `RelationType` in `src/services/kg/RelationshipService.types.ts`
- **Prevents:** ad-hoc relation strings that two features cannot query together
- **Rule:** Add a new relation type only by extending the `RelationType` union in a reviewed change. The union currently allows `RelationType | string` for legacy rows; new code passes a union member, not a free string. Employment currency lives in `properties.is_current`, not a dropped column.

### AD-16 — Mutations broadcast graph change [ADOPTED]

- **Binds:** every write path (handlers, merge, undo, importers, plugins)
- **Prevents:** live views going stale when a writer bypasses the usual query helper
- **Rule:** After a successful graph mutation, emit `kg:change` via `broadcastKgChange()` with lowercase `entityType`. Renderer caches must not gate refetch. Fix a missing broadcast; do not poll.

### AD-17 — Migrations own the schema [ADOPTED]

- **Binds:** SQLite shape, indexes, satellites
- **Prevents:** a root `knowledge-graph-schema.sql`, hand-edited live DBs, schema-by-prose
- **Rule:** Canonical schema is `src/database/migrations/` (enumerate; do not cite a count). New tables and columns ship as migrations. Vector indexes are projections (ADR-012), not a second system of record.

### AD-18 — MCP is an outbound agent surface [ADOPTED]

- **Binds:** `src/mcp/`
- **Prevents:** treating MCP as a plugin, as a second schema, or as in-process Electron IPC
- **Rule:** ADR-013. MCP is a host-governed outbound port: `McpAdapter` over `CoreServiceRegistry`, default-off (`mcp_enabled`), process-isolated from Electron. It consumes services, not repositories or `IDatabaseAccess`. Consent and audit apply. Do not add write tools that skip confirmation or audit.

### AD-19 — Domain schedulers, not a generic job table [ADOPTED]

- **Binds:** Apple write-back, Gmail/DMA/calendar sync, offline queue
- **Prevents:** a fourth `scheduled_jobs` poller beside the queues that already exist
- **Rule:** Persistence of work-to-retry stays in the domain that owns it (write-back queue, offline queue, DMA scheduler, calendar auto-sync). The 2026-02-04 `JobSchedulerService` is withdrawn. A new background loop must justify why an existing domain queue cannot hold it.

### AD-20 — Architecture boundaries are CI-gated [ADOPTED]

- **Binds:** PRs
- **Prevents:** silent drift of IPC contracts, composition root, source hygiene, repo tests, coverage
- **Rule:** Keep the gates in ADR-008 and ADR-014 green: IPC contract integrity, composition-root construction sites, source hygiene, repository test coverage, diff coverage on changed lines. New privileged exceptions need an ADR-008 table row with an exit condition.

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
  mcp[MCP] --> core[CoreServiceRegistry]
  core --> services
  intents[App Intents] --> broker[broker]
  broker --> handlers
```

## Consistency Conventions

| Concern             | Convention                                                                                                                                                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Product name        | PersonalFLOW in user-facing copy; `personalflow` / `com.personalflow.crm` in identifiers                                                                                                                                          |
| IPC channel names   | Existing families stay as enumerated in `src/main/preload/` and `src/electron/CLAUDE.md`. Some use a `kg:` prefix, some do not. New families pick one prefix and register all three mirrors. Do not invent a third pattern.       |
| Handler files       | Split by operation when a file grows past maintainability; follow existing `contact/` and `company/` splits                                                                                                                       |
| Facades             | `EntityServiceFacade`, `RelationshipServiceFacade`, `SearchServiceFacade`, `IntelligenceServiceFacade`, plus settings/suggestion facades. The "7 facades" model is dead. New behavior goes on a specialist, not a growing facade. |
| Tests               | Vitest projects in `tests/CLAUDE.md`: `node` (colocated unit), `node-db` (`tests/integration`, real SQLite, sequential), `happy-dom` (React). PR CI does not run full integration.                                                |
| i18n                | `useTranslation()` for user-facing strings. App Intents `IntentDialog` literals are a documented exception (ADR-0035).                                                                                                            |
| React keys          | Stable ids, never array indexes                                                                                                                                                                                                   |
| Accessibility       | `DialogDescription` on dialogs; `aria-label` on icon-only buttons; color is never the sole indicator. Radix/shadcn for interactive controls.                                                                                      |
| Logging             | Never log tokens, passwords, full email bodies, or raw PII. Production disables debug.                                                                                                                                            |
| Auto-update         | `electron-updater` with GitHub Releases. Non-blocking; failure must not prevent app use.                                                                                                                                          |
| Graph visualization | `@xyflow/react` plus `sigma` / `graphology` as already shipped. Do not add a second graph library.                                                                                                                                |
| ADR location        | New ADRs go under `docs/05-implementation/adr/`. Cite `docs/architecture-decisions/` for the 2026-04/05 series until those files are indexed together.                                                                            |

## Stack

Seed distilled 2026-09-02 from `package.json`. The manifest wins if this table drifts.

| Name                            | Version        |
| ------------------------------- | -------------- |
| Electron                        | ^42.0.0        |
| Node engines                    | >=22.13.0      |
| TypeScript                      | ^6.0.2         |
| React                           | ^19.1.0        |
| electron-vite                   | ^5.0.0         |
| Vite                            | ^7.1.7         |
| better-sqlite3-multiple-ciphers | ^12.11.1       |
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

Credential storage is Electron `safeStorage` (no `keytar` package). Local generation model: `onnx-community/gemma-3-1b-it-ONNX`. Embeddings: `Xenova/all-MiniLM-L6-v2`. AI provider modes: local default, Ollama fallback (`AIProviderManager`).

## Structural Seed

Enumerate these roots; do not treat the list as a file-level freeze.

```text
src/
  core/composition/     # CoreServiceRegistry, ElectronAdapter, McpAdapter
  database/migrations/  # schema truth
  electron/handlers/    # IPCHandlerFactory + migrated handlers
  electron/security/    # CSP, networkGuard
  main/                 # boot, preload, db
  macos/                # broker + App Intents (Swift)
  mcp/                  # External Agent Surface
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

| Capability area                                        | Lives in                                                             | Governed by                       |
| ------------------------------------------------------ | -------------------------------------------------------------------- | --------------------------------- |
| Contact and company CRUD, career history, observations | `EntityServiceFacade`, entity/contact/company handlers               | AD-1, AD-4, AD-5, AD-16           |
| Search, dedup, merge                                   | `SearchServiceFacade`, `workflows/deduplication`, `workflows/merge`  | AD-1, `src/services/kg/CLAUDE.md` |
| Gmail import                                           | `src/plugins/gmail/`                                                 | AD-8, AD-9, AD-10, AD-11          |
| Apple Contacts                                         | `src/plugins/apple-contacts/` + Swift helper                         | AD-8, AD-13, AD-19                |
| LinkedIn capture / DMA                                 | `src/plugins/linkedin/`, `extensions/linkedin/`                      | AD-8, AD-10                       |
| Calendar                                               | `src/plugins/calendar/`, `calendar-core/`                            | AD-8, AD-9, AD-19                 |
| Local AI / embeddings                                  | `TransformersService`, `EntityEmbeddingService`, `AIProviderManager` | AD-14                             |
| Privacy, consent, audit, export                        | privacy/settings handlers, `AuditLogService`                         | AD-10, AD-11, AD-12               |
| Auto-update                                            | `electron-updater` via update handlers                               | Stack + conventions               |
| MCP queries                                            | `src/mcp/`                                                           | AD-2, AD-18                       |
| Spotlight / Shortcuts                                  | `src/macos/app-intents/`                                             | AD-2, AD-13                       |
| Network visualization                                  | renderer RelationshipGraph / graph-mode                              | conventions (sigma/graphology)    |

## Deferred

| Item                                                                   | Why it can wait                                                                       | Revisit when                                                        |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `ses.setPermissionRequestHandler` on remote sessions                   | LinkedIn tab already sandboxed                                                        | Next change to that BrowserWindow                                   |
| Collapse renderer IPC to one client module                             | Typed clients are the mandated new path; leftover `.d.ts` still confuses agents       | Next IPC family addition                                            |
| Merge ADR folders into one index                                       | Two trees exist; citing both is enough                                                | Docs cleanup, not a runtime fork                                    |
| Shard epics 50–59 into `epics/`                                        | `epics.md` is the remediation program on purpose                                      | When that program is closed                                         |
| Generic undo Command stack from 2026-02-04                             | Soft-delete undo window and merge-undo work exist; a second stack would split writers | Only if merge undo cannot be finished on the current path (Epic 43) |
| Tauri / Linux / team-shared graphs                                     | PRD Vision; would reopen AD-2 and AD-3                                                | Explicit Vision milestone                                           |
| tsyringe, `node-mac-contacts`, `keytar`, generic `JobSchedulerService` | Withdrawn. Do not implement "because the old doc said so."                            | Never, unless a new AD replaces AD-7 / AD-12 / AD-19                |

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
