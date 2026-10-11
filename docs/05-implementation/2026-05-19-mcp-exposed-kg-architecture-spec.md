# MCP-Exposed Knowledge Graph — Architecture Integration Specification

> **Document type**: Architecture integration spec — layer naming, sequencing, ADR rationale
> **Date**: 2026-05-19
> **Status**: Draft (companion to ADR-013)
> **2026-10-04 update**: two things have changed since this snapshot. (1) `merge-contacts` has been removed: it never completed a merge, because it passed the wrong argument shape to `mergeEntities`. (2) The MCP server now opens the database read-only while another process holds the writer lock. See ADR-013, Amendment 2026-10-04. The tool counts and lists below are as of 2026-05-19.
> **Companion docs**: `docs/00-vision/2026-05-19-mcp-exposed-kg-discovery.md` (strategic discovery), `docs/05-implementation/2026-05-19-mcp-exposed-kg-implementation-plan.md` (technical impl), `docs/05-implementation/2026-05-19-mcp-exposed-kg-security-spec.md` (threat model + mitigations), `docs/architecture-decisions/ADR-013-external-agent-surface.md` (ADR draft)

---

## Preamble: The discovery doc materially mis-states the starting position

**PersonalFLOW already has a shipped, working MCP server.** It lives at `src/mcp/` (`server.ts`, `headlessInit.ts`, `plugins/contacts/`, `plugins/relationships/`, `plugins/maintenance/`). It exposes **15 tools and prompts**, including write tools (`add-contact`, `update-contact`, `add-note`, `merge-contacts`, `link-contacts`). It is wired into the composition root through `McpAdapter` (`src/core/composition/adapters/McpAdapter.ts`), gated by an `mcp_enabled` settings flag (default `false`, see `src/services/kg/settings/appSettings/AppSettingsService.ts:483`), audit-logged on consent change (`src/electron/handlers/migrated/settingsHandlers.ts:122`), referenced by name in ADR-008 as a recognised architectural surface (`McpAdapter` in the composition-root gate at `tests/unit/architecture/composition-root-gate.test.ts`), and packaged through `build:mcp` / `start-mcp-server.cjs` / `tsconfig.mcp.json`. Stories 32.1–32.6 and 30.5 are referenced in plugin file headers.

This is **not** a v1 greenfield proposal. It is a **re-positioning** of an existing surface as the strategic "memory-of-who-you-know" for AI agents, paired with a deliberate scope contraction (drop write tools, formalise as a product surface, fix discoverability, plug into the new hybrid-search and native-KNN infrastructure).

The work has three pillars:

1. **Promote** the existing `src/mcp/` from "Story 32 infrastructure" to a first-class architectural layer with a name, an ADR (ADR-013), and a layered place in the model.
2. **Reform** the existing surface (contract the tool set, formalise the read-only posture, wire the new search infrastructure once it lands).
3. **Compose** with #466 / #467 so the agent-side query latency and quality match the discovery doc's positioning bet.

---

## 1. Architecture positioning

### 1.1 What it is not

- **Not a service facade.** The 7-service facade pattern owns KG data and business invariants. The MCP server **consumes** these facades. It cannot own data or invariants; it can only project them outward.
- **Not a Plugin (ADR-011 sense).** A Plugin is a host-loaded lifecycle bundle that consumes `PluginContext` and may publish a `DataConnector`. The MCP server is the inverse direction: consumed *by* external processes through `ServiceContainer`.
- **Not a Data Connector (ADR-006).** A `DataConnector` pulls data **in**. The MCP server pushes data **out**.
- **Not a generic IPC namespace.** The KG IPC channels (`kg:entity:*`, `kg:search:*`, etc.) are the **internal** transport between renderer and main process. MCP tools are the **external** transport between an untrusted agent process and PersonalFLOW.

### 1.2 What it actually is — the External Agent Surface

> **External Agent Surface.** A host-governed outbound boundary that exposes a controlled, read-biased projection of the Knowledge Graph and selected workflow operations to **external processes** — typically AI coding agents — over a transport that the host owns end-to-end (today: stdio MCP). The External Agent Surface is owned by the composition root, consumes the 7-service facade contract through the `ServiceContainer` projection, and never reaches past facades into repositories. Unlike a Plugin, it has no `onLoad` hook that the host calls; unlike a Data Connector, it has no `fetchData` direction. It is the only canonical layer with the property *"the caller is not the same process as the application."*

The layer is **singular** — there is one External Agent Surface in PersonalFLOW today. It has multiple **ports** under it (today one: MCP stdio). Future ports (e.g. an embedded UI agent's in-process tool API, a constrained REST surface) would be additional ports on the same surface, not a new layer.

### 1.3 Layer model placement

```
                       ┌──────────────────────────────────────┐
                       │   External Agent Surface (NEW)       │
                       │   port: MCP stdio (existing /src/mcp/)│
                       └──────────────┬───────────────────────┘
                                      │ consumes
                                      ▼
                       ┌──────────────────────────────────────┐
                       │   ServiceContainer projection of     │
                       │   SharedServices / McpServices       │
                       └──────────────┬───────────────────────┘
                                      │
        ┌─────────────────────────────┼─────────────────────────────┐
        │                             │                             │
        ▼                             ▼                             ▼
  7 Service Facades            Plugin layer                Data Connector layer
  (EntityServiceFacade,        (ADR-011)                   (ADR-006/007)
   SearchServiceFacade,        in-bound lifecycle          in-bound data sources
   …)                          + DataConnectors            (Gmail, LinkedIn,
                               (Calendar, Apple)            Apple Contacts)
        │                             │                             │
        └─────────────────────────────┴─────────────────────────────┘
                                      │
                                      ▼
                              Repository layer
                                      │
                                      ▼
                              SQLite (KG + entities_fts + vec_entities)
```

The External Agent Surface sits **above** the facades, **horizontally peer to the Plugin layer and Data Connector layer**, and is **owned by the composition root** for instantiation, lifecycle, and shutdown.

### 1.4 The `linkedinApiServer.ts` analogy is real but narrow

| Dimension | `linkedinApiServer.ts` | External Agent Surface |
|---|---|---|
| Client | Single, known (LinkedIn Chrome extension) | Many, unknown (any MCP-compliant agent) |
| Trust posture | Origin-restricted + session-token auth | Process-level (stdio inheritance) |
| Transport | HTTP on a local TCP port | stdio JSON-RPC inherited from launcher |
| Scope | Single domain (LinkedIn ingest) | Whole-KG read projection |
| Owner | LinkedInPlugin under host-owned HTTP server (ADR-007) | Composition root via `McpAdapter` |
| Architectural status | A Plugin's contributed route | A new architectural layer (ADR-013) |

LinkedIn shows the precedent that PersonalFLOW already runs local server processes that consume facades on behalf of external clients. It does not scale up to "any agent can introspect any entity" — that scaling step is what makes the External Agent Surface its own layer.

---

## 2. Architectural principles check

| Principle | Upholds (+) / Stresses (−) | Notes |
|---|---|---|
| **Knowledge-Graph-first** | + | The MCP server projects KG primitives directly. No alternative data model. |
| **7-service facade pattern** | + (read tools) / − (write tools) | All v1 tools route through facades. **However, the existing `merge-contacts` MCP tool (`src/mcp/plugins/maintenance/tools/mergeContacts.ts`) calls `entityMergeService.mergeEntities()` directly** — that's still a facade-side workflow service, but the MCP-side preview/execute branching is business logic not present in the facade. Future write tools must not leak facade-internal concepts back into MCP tool code. |
| **Privacy by Design** | + | Surface is default-off (`mcp_enabled = false`), never reaches past facades, consent changes audit-logged. |
| **Local-first** | + | stdio transport is loopback-by-construction. `McpServices` projection excludes `IntegrationServices` so PostHog/Opik are structurally out. |
| **Repository pattern** | + | MCP tools consume facades only. Made invariant by architecture test in §6. |
| **Layered extension model (ADR-011)** | + (orthogonal) | The Plugin/DataConnector model is **in-bound**; External Agent Surface is **out-bound**. Orthogonal, no collision. |
| **Composition root pattern** | + | `McpAdapter` already in ADR-008's composition-root gate. No new privileged construction. |

**Net stress points (architectural only):**
- The **read-only-at-v1 promise** in the discovery doc must be reconciled with the **existing write tools**. ADR-013 chooses *freeze writes behind per-tool consent flags (default off)*.
- The **`(services.entityService as any)` cast pattern** in existing tools is technical debt that should be repaid as the read-only contraction lands.

---

## 3. Sequencing against PR #466 and #467

### 3.1 Hard dependencies (MCP reform cannot ship without these)

| Deliverable | From PR | Why hard |
|---|---|---|
| `SearchServiceFacade.hybridSearch()` with `ServiceResult<HybridSearchResult[]>` envelope | #466 | The MCP `kg:search` tool must route through hybrid search to honour the discovery doc's quality positioning. Without it, the tool degrades to FTS-only or semantic-only — both documented as sub-par. |
| Graceful-degradation contract in `HybridSearchService` (FTS-only fallback) | #466 | MCP surface inherits this degradation. Without it, transient vector failures become MCP tool failures. |
| `vec_entities` virtual table + triggers in place | #467 | Without native KNN, semantic-arm latency on >10K entities makes the MCP tool unresponsive. |
| `ai.vector_search.enabled` settings flag wiring | #467 | Gates whether `vectorRepository` is `null` vs. wired. MCP tool must read this flag (or feel-through `hybridSearch`'s degradation). |
| `IVectorRepository`'s metric-agnostic `similarity` interface (per ADR-012) | #467 | MCP tool returns `similarity` to agents. If `distance` still leaks, contract leaks implementation detail. |

### 3.2 Soft dependencies (improve UX but not required)

| Deliverable | From PR | Why soft |
|---|---|---|
| MMR diversity rerank | #466 | Without MMR, agents get near-duplicate results. Annoying, not breaking. Ship with `mmr_lambda = 1.0` (relevance-only) until MMR lands. |
| Heading / name-match boost | #466 | Exact-name matches still land via BM25; just lower-ranked. |
| RRF tuning parameters exposed to MCP callers | #466 | Defaults work; exposing them is power-user territory (see §5). |
| `VecIndexBackfillService` complete | #467 | While backfill is in progress, vector arm returns partial results. Hybrid search degrades gracefully. |
| Distance threshold filtering on KNN scan | #467 | Agents can apply threshold client-side over a larger result set. |

### 3.3 Anti-dependencies (must NOT land before)

- **Any further write-tool additions to `src/mcp/plugins/`** — the "read-only v1" positioning collapses if a new write tool ships during reform.
- **Removal of `entities.embedding` BLOB column (ADR-012's far-future cleanup)** — MCP path's degradation strategy depends on BLOB readability as a fallback.
- **Generalised plugin marketplace** — must come *after* External Agent Surface is named and its capability pack locked.

### 3.4 Minimum viable subset to unblock the MCP reform

**Unblock condition for `kg:search` MCP tool to ship through hybrid search:**
1. `SearchServiceFacade.hybridSearch` method exists with `ServiceResult` envelope (PR #466 §5.2).
2. Graceful FTS-only degradation works when vector repository is unavailable (PR #466 §4).
3. `SearchService` type exposes `hybridSearch` to MCP tools without `(as any)` cast.

**Unblock condition for acceptable MCP tool latency at 10K+ entities:**
4. `vec_entities` virtual table + triggers (PR #467 §3.1, §3.3).
5. `SqliteVecRepository` wired through `RepositoryManager` (PR #467 §3.7).
6. Backfill running (need not be complete).

**Not required for MCP reform to ship:** MMR, heading boost, cosine metric switch, distance threshold inside KNN scan, telemetry "savings" surfacing.

**Failure modes:**
- **#467 slips, #466 ships:** MCP `kg:search` can ship using hybrid backed by brute-force vector repo. Latency suffers above ~10K entities. Acceptable for early access; not for positioning launch.
- **#466 slips, #467 ships:** MCP falls back to FTS-only. Polaris-quality recall lost. Not acceptable for positioning launch.
- **Both slip:** MCP server reform stalls at contraction phase — can still freeze writes, harden consent, add audit per security spec, but positioning bet stalls.

---

## 4. Composition root and lifecycle integration

### 4.1 Where the MCP server is constructed (existing)

```
scripts/start-mcp-server.cjs
   │
   ├─ verifies native module ABI (better-sqlite3-multiple-ciphers)
   ├─ spawns: node dist-mcp/mcp/server.js
   │
   └─> src/mcp/server.ts:main()
         │
         ├─ headlessInit(cliDbPath)
         │     │
         │     ├─ new CoreServiceRegistry()  → .bootstrap({ dbPath, busyTimeout })
         │     └─ new McpAdapter()  → .bootstrap(shared, notesDir)
         │
         ├─ checks settings.mcp_enabled — exits 1 if false
         ├─ new McpServer({ name: 'personalflow', ... })
         ├─ loadPlugins(server, services)
         └─ server.connect(new StdioServerTransport())
```

This is correct and load-bearing. ADR-013 does not propose changes here. Two observations:

1. The `mcp_enabled` check happens **after** `headlessInit` returns. SQLite is opened and WAL files created even when the flag is off. Wasted I/O for rejected sessions. Tag for follow-up; not v1 blocker.
2. The MCP path runs **its own DB connection**. Does not share Electron main's connection. SQLite + WAL handles concurrent readers + one writer correctly.

### 4.2 Coexistence with `linkedinApiServer.ts` and the Electron main process

Three processes can be alive simultaneously:

| Process | DB connection | Started by | Lifecycle owner |
|---|---|---|---|
| Electron main | Main DB connection (R/W) | User launches app | Electron app lifecycle |
| `linkedinApiServer` HTTP server | Shares Electron main's DB | LinkedInPlugin's `onLoad` | Plugin lifecycle + host HTTP server |
| MCP server | **Its own DB connection** | Spawned by external agent | Its own process; SIGTERM/SIGINT in `server.ts:139` |

The discovery doc §3 floats "bus into running app via Unix socket" — a transport change, not process consolidation. **Defer to v2 architecture amendment.** Current side-process model is fit for v1.

Constraint: **migrations run by Electron main can race with MCP startup.** Both call `runMigrations` via `CoreServiceRegistry.bootstrap`. The umzug runner's `BEGIN/COMMIT` wrapping plus busy retry mostly mitigates. ADR-013 commits to keeping `runMigrations` idempotent and safe under contention.

### 4.3 Window lifecycle vs. MCP server

| Scenario | Behaviour |
|---|---|
| Window closed, MCP active | Fine. MCP keeps serving. User sees writes after WAL checkpoint. |
| Window open, MCP active | Fine. Each has own DB connection. WAL provides isolation. |
| App quit (`before-quit`) | Does **not** kill MCP server. MCP is a child of the agent process. |
| MCP SIGTERM during connection | `server.ts:126-137` does graceful shutdown — iterates `plugin.shutdown()` then `services.db.close()`. WAL checkpoints on close. |

### 4.4 Settings change mid-session

The `mcp_enabled` flag is checked **at MCP server startup** (`server.ts:96-106`).

- **Off → On**: Next agent invocation that launches MCP picks it up. Currently-running agent doesn't get a new MCP server until it restarts. **Acceptable.**
- **On → Off**: Currently-running MCP server **continues serving** — it already passed startup gate. **This is a security gap** (security spec must address). Architectural commitment: **mid-session disable must produce session termination within bounded time (≤ 30 s)**. Implementation can poll setting every 30s OR subscribe to a signal file. Detail in implementation spec.

---

## 5. Backward compatibility with #466 and #467

### 5.1 `kg:search` as a consumer of `hybridSearch`

After ADR-013 lands, the `kg:search` MCP tool routes through `hybridSearch`. PR #466 commits to `ServiceResult<HybridSearchResult[]>` envelope.

**What if hybrid search isn't deployed yet?** Architecturally misframed — MCP server is shipped *with* the application; both ship in the same dist artefact. No version skew possible.

**What if hybrid search is implemented but environment can't run it** (e.g. `ai.vector_search.enabled = false`)? PR #466's graceful-degradation contract takes over — falls back to FTS-only. MCP tool sees success; agent never knows. Score distribution shifts but contract holds.

### 5.2 `kg:search` performance with vec0 KNN

If `ai.vector_search.enabled = false` (default for existing users post-ADR-012), vector arm unavailable; degrades to FTS-only. Acceptable for v1.

If `ai.vector_search.enabled = true` but backfill in progress, vector arm returns partial results. MCP tool quality progressively improves as backfill completes. Agents may notice early-session results "improving" — potentially good as a "first-launch evolves" experience.

### 5.3 Should the MCP server expose hybrid-search tuning parameters?

| Approach | Pros | Cons |
|---|---|---|
| Hide tuning, expose defaults only | Smaller schema. Defaults well-tuned. | Power users can't tune. |
| Expose all tuning parameters | Maximum flexibility. | Bigger schema. Risk of pathological tuning (e.g. `mmr_lambda=0`). |
| Expose `top_k` only | Smallest expansion. Matches Polaris precedent. | All other tuning implicit. Defaults must be perfect. |

**Recommendation:** Expose `top_k`, `entity_types[]`, `similarity_threshold` only. Hide `rrf_k`, `candidate_multiplier`, `heading_boost`, `mmr_lambda`. Agents are not the right audience for those knobs. Power users tune via Settings.

---

## 6. Future architectural debt — the v1/v2 boundary

### 6.1 The read/write boundary

| Boundary candidate | Verdict |
|---|---|
| Tool name prefix (`kg:read:*` vs `kg:write:*`) | Cleanest but breaks existing tool names. |
| **Capability metadata on registration** (each tool declares `kind: 'read' \| 'write'`) | **Recommended.** Doesn't break names. Enables write-tool consent gates at registration. Lets audit log capture intent. Lets Settings UI render groups. |
| Separate plugins | Over-structured. |
| No boundary | Insufficient — users won't audit by name. |

### 6.2 Does v1 leave room for v2?

If v1 ADR-013 commits to (a) tool metadata `kind` field, (b) default-off write tools still registered in "consent required" state, then v2 can:
- Add new write tools without breaking surface
- Move existing writes from "frozen" to "supported" without renaming
- Add `kg:traverse` without breaking `kg:search`
- Add a new port (Streamable HTTP) by composing transport with existing plugin registration

### 6.3 v1 design choices to avoid

1. **Static `tools/list` response that hardcodes tool set.** Existing code does this correctly (loops over plugins). Don't regress.
2. **Coupling tool names to backend method names.** Tool layer mediates — resist "just be `searchService.search`."
3. **`kg:search` schema hardcoded to `HybridSearchResult`.** Agent-facing schema must be **stable** independent of backend. Project to a stable agent type.

---

## 7. Risks (architectural only)

| Risk | Likelihood | Severity | Mitigation |
|---|---|---|---|
| **Polaris analogy doesn't map onto KG cleanly.** Agents asking "who at Stripe knows about Series B" need *traversal*, not just ranking. | High | Medium | Ship `kg:search` v1 as ranked-entity-list. Plan `kg:traverse` (discovery doc open Q2) as v1.5. Don't claim graph-RAG until traversal ships. |
| **MCP server becomes a god-object.** Surface bloats from 15 to 50+ tools. | High | High | ADR-013 commits to fixed v1 tool ceiling. New tools require ADR amendment. "Two adapters make a real seam" — don't add until two agents ask. |
| **Sequencing slip on #467.** If native KNN slips, MCP `kg:search` is sub-Polaris-quality on >10K entities. | Medium | High | Ship the MCP reform independent of #467. Defer only positioning launch. Reform stands on own — security, governance, naming are valuable without search-quality bet. |
| **"External Agent Surface" name invites every outbound channel proposal.** | Medium | Medium | ADR-013 names layer with **specific properties** (out-of-process, agent-shaped, host-governed). Hold the line on definition. |
| **MCP tool schemas duplicate facade type definitions.** Drift accumulates. | Medium | Medium | Architecture test: assert tool Zod schema derives from facade input type. Or manual review on every facade signature change. |
| **Tools hold facade refs across requests, causing leaks.** | Low | Low | Facades aren't swapped at runtime in MCP path. Document invariant. |
| **Second port built parallel to `src/mcp/`** without surface concept. | Medium | Medium | ADR-013 commits to surface name. Either rename `src/mcp/` → `src/external-agent-surface/mcp/` later OR keep README anchoring concept. |
| **Architecture test for "no MCP tool imports repository" never gets added.** | Medium | Medium | File plan §8 lists test file explicitly. DoD for implementing PR includes test passing. |

---

## 8. File plan (architecture-layer only)

NEW files:

| Status | File | Responsibility |
|---|---|---|
| **NEW** | `docs/architecture-decisions/ADR-013-external-agent-surface.md` | The ADR draft (committed alongside this spec). |
| **NEW** | `tests/unit/architecture/external-agent-surface-boundary.test.ts` | Architecture test: (1) no file in `src/mcp/` imports from `src/repositories/` or `src/services/kg/search/FullTextSearchService.ts`; (2) MCP plugin registry exposes canonical tool list (snapshot test); (3) `McpAdapter` constructed only in `src/mcp/headlessInit.ts`. |

MODIFY files (architecture-layer only — implementation files in sibling spec):

| Status | File | Change |
|---|---|---|
| **MODIFY** | `docs/04-specification/00-architecture-overview.md` | Add "External Agent Surface" to layer model. Add one-paragraph definition pointing to ADR-013. |
| **MODIFY** | `docs/architecture-decisions/ADR-008-architecture-governance.md` | Add entries to Compatibility Layers table for the four entries in ADR-013's table. |
| **MODIFY** | `CLAUDE.md` | Add one-line entry noting External Agent Surface and ADR-013. |
| **MODIFY** | `src/services/kg/settings/appSettings/AppSettingsService.ts` | Add per-write-tool consent flags as siblings to `mcp_enabled` (default false). |
| **MODIFY** | `src/electron/handlers/migrated/settingsHandlers.ts` | Extend `mcp_enabled` audit-logging branch to per-tool toggles. |
| **MODIFY** | `src/core/composition/adapters/McpAdapter.ts` | Ensure `McpServices` stays minimal — no Electron-only services. |
| **MODIFY** | `src/mcp/types.ts` | Phase out flat `ServiceContainer` in favour of typed `McpServices`. |

---

## 9. Open questions (architecture-specific)

**Q1: Rename `src/mcp/` to `src/external-agent-surface/mcp/`?**
- Recommendation: **No, not in this PR.** Import-path churn, breaks Story 32 file headers. Leave as `src/mcp/` with README + ADR anchoring the concept. Revisit if second port joins.

**Q2: Expand ADR-011's "two registries" to "three"?**
- Recommendation: **No.** Surface has one server, one port today. `McpServer` instance is itself the registry. Don't add meta-registry until second port exists.

**Q3: ADR-013 commits to "bus into running app via Unix socket" transport variant?**
- Recommendation: **No, but flag it.** ADR-013 names current side-process as v1; deferred to follow-up ADR.

**Q4: Per-tool consent flags vs. tool groups (read/write/AI-augmented)?**
- Recommendation: **Per-tool flags, grouped in Settings UI.** Per-tool gives security spec granularity; grouping keeps toggle count manageable.

**Q5: Move `mcp_enabled` out of `AppSettingsService` into dedicated `ExternalAgentSurfaceSettings`?**
- Recommendation: **No, leave in `AppSettingsService`.** Premature factoring.

**Q6: Architecture test in `tests/unit/architecture/` or `tests/integration/mcp/`?**
- Recommendation: `tests/unit/architecture/` — boundary-invariant test, peer to existing gates. Fast, runs in CI.

**Q7: `start-mcp-server.cjs` location under `scripts/` or `dist-mcp/`?**
- Recommendation: **Stays at `scripts/`.** Part of source repo, not distributed artefact.

**Q8: Versioning policy for the External Agent Surface tool contract?**
- Recommendation: **Yes, weak commitment.** Tool names + required-field schemas stable within major release; optional fields backwards-compatible; deprecations get one release of dual-availability.

---

## 10. Verdict

The architecture story for the MCP-Exposed KG is **sound, but the discovery doc's framing must be re-anchored on the existing shipped surface**. The work decomposes into three architecturally tractable pieces — *naming the layer*, *reforming the existing surface's tool boundary*, *composing with hybrid-search and native-KNN infrastructure* — each with clean owner, clear scope, exit condition. ADR-011's layered extension model is orthogonal so no commitment is broken. The composition root pattern, 7-service facade pattern, KG-first promise all survive intact.

**Mandatory artifact set before implementation work starts:**

1. **ADR-013** (drafted) — committed in this PR.
2. **Architecture test stub** at `tests/unit/architecture/external-agent-surface-boundary.test.ts` — even initially `.skip`, file existing reserves slot and forces implementation PR to fill it.
3. **Updates to ADR-008's Compatibility Layers table** — existing `McpAdapter` and `ServiceContainer` entries get exit conditions extended; new entries for per-tool consent flags and frozen write tools.
4. **Decision on hard dependencies §3.1** — specifically, whether MCP reform may ship before PR #466 lands hybrid-search graceful degradation. Recommendation: yes, with FTS-only fallback as interim quality posture.

**Optional but valuable:**

5. Long-form architecture spec (this document) at `docs/04-specification/06-external-agent-surface-architecture.md`.
6. CONTEXT.md update if it exists.
7. One-line CLAUDE.md addition anchoring "External Agent Surface" vocabulary.

The architectural risk profile is dominated by **sequencing slip on #467** (medium-likelihood, high-severity) and by **the Polaris analogy not mapping** (high-likelihood, medium-severity). Both have viable mitigations that keep work moving. Remaining risks manageable through CI gates and ADR-008 governance.
