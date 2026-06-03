# Personal CRM / Local-first Desktop standards landscape

> Sector pack for **personal-scale**, **local-first** desktop applications —
> the canonical example being **PersonalFLOW** (Electron-based, privacy-focused
> CRM with a Knowledge Graph data model). Applies to any single-user / small-
> team desktop product where the data stays on-device by default and selected
> external integrations are opt-in.
>
> Unlike the other Softcom packs, the standards here are not federally
> mandated — they are **architectural invariants** that, if violated,
> destroy the product's value proposition (privacy, offline-first,
> portability). Treat them with the same rigour: every slice's facts must
> encode them.

## Foundational stack

### Knowledge Graph data model

The product's data lives as **entities**, **relations**, and **observations** —
three tables, immutable observations, soft-deleted entities/relations via
`is_current` + `valid_to`. Every domain object (contact, company, email,
event, meeting note) is an entity; every link between them is a relation;
every property is an observation.

- **`entities`** — typed nodes (`type`, `name`, `is_current`, `valid_from`,
  `valid_to`, embedding BLOB).
- **`relations`** — typed edges (`source_id`, `target_id`, `type`,
  `is_current`, `valid_from`, `valid_to`).
- **`observations`** — immutable key/value attributes attached to entities
  or relations; CASCADE-delete with their owner; never updated in place
  (a new observation supersedes an old one).

The KG schema **is the domain contract**. New entity types or relation
types are additive; renames are breaking and require a migration with a
read-side adapter. This is the local equivalent of an eCH or IEC standard:
the canonical shape of a record.

### Electron architecture

- **Main process** (Node.js) — owns SQLite, the file system, services,
  background jobs, and IPC handlers. The renderer can never touch any of
  these directly.
- **Renderer process** (Chromium) — React + TypeScript UI. Talks to the
  main process only through the typed IPC contract.
- **Preload bridge** — exposes a narrow, typed surface (`window.api.*`)
  via `contextBridge`. Anything not on this surface is unreachable from
  the renderer.
- **IPC channels** — named with the convention `<domain>:<resource>:<action>`
  (e.g. `kg:entity:create`, `kg:search:semantic`, `kg:linkedin:import`).

### Local storage

- **SQLite** (better-sqlite3) — the single source of truth. Plus FTS5
  virtual tables for full-text search and **vector embeddings stored as
  BLOB columns** for semantic search (384-dim `Xenova/all-MiniLM-L6-v2`).
- **Migrations** — forward-only, numbered, append-only. Never edit a
  shipped migration; add a new one. This is the local equivalent of an
  eCH version bump — once a migration ran on a user's machine, it has to
  stay valid forever.

### Repository & service layers

The two-layer pattern between IPC handlers and SQL:

- **Repositories** (`BaseRepository`, `EntityRepository`,
  `RelationRepository`, `AISuggestionRepository`,
  `DuplicateGroupRepository`, `MergeHistoryRepository`,
  `RepositoryManager`, etc.) — own raw SQL and return rows in
  backend-native shape (`snake_case`). No service-level logic lives here.
- **Service facades** (`EntityServiceFacade`, `RelationshipServiceFacade`,
  `SearchServiceFacade`, `IntelligenceServiceFacade`, `SettingsService`,
  `UserService`, `WorkflowService`) — compose repositories, enforce
  invariants, return a uniform `ServiceResult<T>` (`{ ok: true, data }`
  or `{ ok: false, error }`). IPC handlers only call services, never
  repositories.

This is the local-first equivalent of a layered REST stack — the
boundary between "data access" and "domain logic" is enforced by
linting (`no-restricted-imports`) and by the IPC handler factory.

### Frontend stack

- **React 19** + **TypeScript 5.9** + **Tailwind 4** + **shadcn/ui**.
- **Zod 4** for runtime validation at every IPC boundary.
- **i18next** for translation — every user-visible string goes through
  `useTranslation()`. No hardcoded copy.
- **Stable IDs** as React keys (`entity.id`, `relation.id`, `emp.relationId`),
  **never** array indices.

### Naming convention boundary

The single rule that prevents the entire codebase from drifting:

- **Backend / SQL / services / repositories / IPC payloads on the wire** →
  `snake_case` (`first_name`, `is_current`, `linkedin_url`).
- **Frontend / React / hooks / components** → `camelCase` (`firstName`,
  `isCurrent`, `linkedinUrl`).
- A **transformer layer** converts between the two at the IPC seam.
  This is the project's local equivalent of an eCH XSD adapter — never
  bypassed, always tested.

### Local LLM stack (privacy-preserving AI)

- **Text generation** — `onnx-community/gemma-3-1b-it-ONNX` (1 B params,
  q4 quantized), via Transformers.js running in the main process.
- **Embeddings** — `Xenova/all-MiniLM-L6-v2`, 384 dimensions, stored as
  SQLite BLOB columns alongside entities.
- **Provider abstraction** — `AIProviderManager` with **Ollama → Transformers.js**
  fallback. Cloud providers are explicitly out-of-band: a slice that
  introduces a cloud LLM call is **breaking the local-first contract**
  and must declare it loudly (separate no-go, see no-go-preset).

### Plugin / connector system

External integrations (LinkedIn, Gmail, Apple Contacts) ship as
**connector plugins** implementing `IConnectorPlugin` and consuming an
`IPluginContext`. Plugins **cannot** import from `src/services/` or
`src/repositories/` directly — `no-restricted-imports` enforces this.
The plugin context is the only sanctioned surface.

A plugin owns:

- a **status** (`enabled`, `disabled`, `error`),
- a **scope** of IPC channels it owns (e.g. `kg:linkedin:*`),
- a **lifecycle** (`init`, `start`, `stop`, `error`) with error isolation
  so a misbehaving plugin can never crash the host app.

### LinkedIn Chrome extension boundary

- **Extension** (`/extensions/linkedin/`) — JS, runs in the browser.
- **Local HTTP server** in the main process (`src/electron/linkedinApiServer.ts`)
  — exposes `/api/linkedin/*` routes restricted to `chrome-extension://`
  origins. Uses a **per-session token** (`X-PF-Token` header) fetched
  from `/api/linkedin/auth`. The token never persists to disk.

This boundary is its own domain contract: the extension is treated as
a third-party client of a tightly-scoped local API.

## Domain-specific schema families

| Domain                | Schema / contract                                                                     | Notes                                                                                           |
| --------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **Contacts / People** | `entity.type = "person"` + observations for `email`, `phone`, `linkedin_url`, `notes` | Core type. Linked via `relation.type = "works_at"`, `"knows"`, `"emailed"`, etc.                |
| **Companies**         | `entity.type = "company"` + observations for `domain`, `industry`, `size`             | Linked via `"works_at"` (person→company), `"acquired"` (company→company).                       |
| **Communications**    | `entity.type = "email" \| "meeting" \| "linkedin_message"`                            | Each carries `subject`, `body`, `sent_at` observations; linked to participants via `"sent_to"`. |
| **Tasks / Workflows** | `entity.type = "task"` + workflow observations                                        | Soft-delete via `is_current = 0`.                                                               |
| **AI suggestions**    | Stored separately in `ai_suggestions` table (not an entity).                          | Lifecycle independent of the KG; accepted suggestions create / modify entities.                 |
| **Duplicate groups**  | Materialised in `duplicate_groups` table.                                             | Resolved by merging — `merge_history` table records every merge.                                |

## Glossary

- **KG** — Knowledge Graph (the entities + relations + observations triad).
- **IPC** — Inter-Process Communication (Electron main ↔ renderer).
- **ServiceResult** — uniform `{ ok, data | error }` return shape from
  service facades.
- **Soft delete** — set `is_current = 0` + `valid_to = now()`; do not
  hard-delete. 10-30 s undo window expected in UI.
- **Transformer layer** — code that maps `snake_case` ↔ `camelCase` at
  the IPC seam.
- **FTS5** — SQLite full-text search virtual tables.
- **Embedding BLOB** — 384-dim `Float32Array` serialised as SQLite BLOB.
- **AIProviderManager** — abstraction over Ollama (preferred when present)
  and Transformers.js (always available, bundled).
- **`IPluginContext`** — narrow facade through which connector plugins
  access core services.
- **nLPD / nFADP / RGPD / GDPR** — data-protection regulations relevant
  to the user's locale; PersonalFLOW defaults to _local-first_, so the
  regulatory surface is narrow but non-zero (export paths, optional
  sync).

## Cross-Tribe references

Even though this pack covers a personal / single-user product, several
standards from the other Softcom Tribes apply when integrations are
introduced:

- **AGOV / SwissID** (eGov) — would apply if a slice authenticates the
  user against a federal identity provider (rare for a personal CRM,
  possible for an enterprise variant).
- **nLPD log scanner** (eGov) — same regex bank applies if the user's
  data is Swiss (AVS pattern, full names, addresses).
- **OCPP / OCPI** (Energy / Mobility) — not directly applicable.
- **GeoAdmin API** (cross-Tribe) — if a slice geocodes contact addresses,
  prefer GeoAdmin over a cloud provider to stay local-first.

## Versioning

The standards here are **architectural** rather than externally published,
so versioning is owned by the project itself:

- **KG schema version** — tracked by the migration file count + the
  migration hash at install time. Migrations are forward-only.
- **IPC contract version** — implicit per release; if an IPC channel's
  payload shape changes, it's a breaking change and the renderer's Zod
  schema must move in the same commit (see THE NON-NEGOTIABLE).
- **Plugin context version** — every breaking change to `IPluginContext`
  bumps a `contextVersion` field and existing plugins are revalidated
  on app start.
