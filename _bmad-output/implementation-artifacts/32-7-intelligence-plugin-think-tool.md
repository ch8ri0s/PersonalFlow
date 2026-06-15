# Story 32.7: Intelligence Plugin — `think` Tool (Synthesized, Cited Answers)

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As an AI agent user,
I want a `think` tool that answers a natural-language question by synthesizing across my contact graph with explicit citations and honest gaps,
so that I get the actual answer with verifiable sources — the way gbrain's `think` differs from raw `search`.

**FRs covered:** FR60h — `think` tool: synthesized, cited answer over the graph with honest gap-disclosure.
**Depends on:** Story 32.1 (server foundation + plugin loader — DONE, code exists). Story 29.1 (`LLMProviderRegistry` + Vercel AI SDK — DONE), Story 29.3 (`NLQueryService`/`NLQueryExecutor` shared retrieval — DONE).
**Note:** This is the FIRST story to introduce an `intelligence` MCP plugin and the FIRST to make `headlessInit.ts` construct an AI provider (Story 32.1 deliberately skipped all AI services). Story 32.8 (`gap-analysis`) will register a second tool on the same plugin — build the plugin so a second tool drops in cleanly.

## Acceptance Criteria

1. **Given** the MCP server is running and an AI provider is available **When** I call `think` with `question: "who do I know at Sequoia?"` **Then** the tool runs hybrid retrieval via `SearchServiceFacade.hybridSearch` (FTS5 + vector + RRF) to gather candidate entities and supporting observations, synthesizes a natural-language answer via the LLM provider (Ollama → Transformers.js / cloud per the existing fallback chain), and returns `answer` plus a `citations` array where each citation includes `entity_id`, `name`, and the supporting observation/snippet. Every factual claim in `answer` is backed by at least one citation (no uncited assertions).

2. **Given** a question with no supporting data in the graph **When** `think` executes **Then** `answer` explicitly states the gap (e.g., "I don't have anyone linked to Sequoia") rather than fabricating an answer, **And** `citations` is an empty array. The tool never invents an entity, fact, or relationship that retrieval did not surface (honest uncertainty over hallucination).

3. **Given** the local AI provider is unavailable (model fails to load / headless init constructed no AI provider) **When** `think` is called **Then** the tool returns a structured error explaining that synthesis requires an AI provider and how to enable it — the server does not crash. **And** if the provider layer has any working tier, it is used per the existing fallback chain (no hard requirement on a specific provider).

4. **Given** a simple question **When** `think` executes **Then** it completes within the NFR-I6 envelope (<2s for a simple MCP tool call). Graph-heavy synthesis over large result sets is governed by the NFR-P4 traversal exemption — consistent with Story 32.3's depth-2 carve-out — and is NOT held to the <2s budget.

5. **Given** the NL retrieval/answer layer **When** `think` is implemented **Then** it reuses the shared NL query primitives (`SearchServiceFacade.hybridSearch` and, where a structured plan is beneficial, `NLQueryService`/`NLQueryExecutor`) flagged in Epic 38 NFR-AC8 — chat + MCP share ONE query layer. No new/parallel retrieval, FTS, vector, or RRF implementation is written.

6. **Given** the `intelligence` plugin's required services are unavailable (no AI provider constructed in `headlessInit`) **When** the plugin loader runs **Then** the `intelligence` plugin is skipped with a warning log and other plugins load normally (FR60c graceful degradation), **And** `tools/list` simply omits `think`. **Given** the AI provider IS available **Then** `think` appears in `tools/list` with a name, description, and `inputSchema`.

7. **Given** `think` receives invalid input (missing `question`, empty string, or a `question` longer than 500 characters) **When** the tool executes **Then** Zod validation returns a structured, human-readable error and no synthesis is attempted. **And** the LLM-returned answer text is treated as untrusted output: it is returned as-is in the `answer` field (never executed, never concatenated into SQL); all retrieval goes through parameterized facade methods (no LLM-generated string reaches the database).

## Tasks / Subtasks

- [ ] **Task 1: Extend `headlessInit.ts` to optionally construct the AI/NL-query layer** (AC: #1, #3, #6)
  - [ ] 1.1: In `src/mcp/headlessInit.ts`, after the existing `McpAdapter` bootstrap, attempt to construct the LLM provider layer: `LLMProviderRegistry` (call `await registry.initialize()`) and an `NLQueryService` (wiring `NLQueryExecutor` over the existing `searchService` + `relationshipService`). The Transformers.js tier works fully headless; Ollama is used if reachable; cloud tiers require keys/consent.
  - [ ] 1.2: Wrap construction in try/catch. On failure (no provider, model load error), do NOT throw — leave the new service slots `undefined` and log a warning to `stderr` (`console.error`). This is the graceful-degradation contract (FR60c): the server still boots with the other plugins.
  - [ ] 1.3: Add the new service(s) to the returned `ServiceContainer` (see Task 2). Do NOT change the DB init (WAL + `busyTimeout: 5000` stays as-is). Do NOT remove the existing "skip AI" comments without replacing them with the new optional-construction note.
  - [ ] 1.4: Update `tests/unit/mcp/headlessInit.test.ts` — assert the AI/NL service is constructed when the registry initializes, and that headlessInit still returns a usable container when registry init throws (no crash, slot is `undefined`).

- [ ] **Task 2: Add the AI/NL service slots to `ServiceContainer`** (AC: #3, #6)
  - [ ] 2.1: In `src/mcp/types.ts`, add the new service(s) to the `ServiceContainer` interface as **optional** members (e.g., `nlQueryService?: NLQueryService;` and/or `llmRegistry?: LLMProviderRegistry;`). Optional is mandatory — it encodes "may be absent under degradation" and keeps `ServiceKey`-based skip logic working (`server.ts:loadPlugins` skips a plugin when a `requiredServices` key is `null`/absent).
  - [ ] 2.2: Confirm `ServiceKey = keyof ServiceContainer` still resolves and the new keys are usable in a plugin's `requiredServices` array.

- [ ] **Task 3: Create the `think` tool** (AC: #1, #2, #4, #5, #7)
  - [ ] 3.1: Create `src/mcp/plugins/intelligence/tools/think.ts` exporting `registerThink(server: McpServer, services: ServiceContainer): void`. Mirror the established tool pattern from `src/mcp/plugins/maintenance/tools/findDuplicates.ts` exactly (Zod `inputSchema` object, `server.registerTool(name, config, handler)`, `textResponse`/`errorResponse` from `src/mcp/utils.ts`).
  - [ ] 3.2: Zod input schema: `{ question: z.string().min(1).max(500).describe('Natural-language question to answer over your contact graph'), max_sources: z.number().int().positive().max(20).optional().describe('Max citations to retrieve (default 8)') }`. The 500-char cap matches Story 29.3's NL input cap.
  - [ ] 3.3: Retrieval — call `services.searchService.hybridSearch({ query: question, top_k: max_sources ?? 8 })`. Reuse this shared primitive; do NOT write new FTS/vector/RRF code (AC #5, NFR-AC8). Handle `ServiceResult` shape (`{ success, data, error }`).
  - [ ] 3.4: Citation assembly — for each retrieved `HybridSearchResult`, build `{ entity_id, name, snippet }`. Source the snippet from the result's `highlights` if present; otherwise fetch the entity's most-relevant supporting observation content (see Task 4). Cap to `max_sources`.
  - [ ] 3.5: Synthesis — pass the question + the retrieved entities/snippets to the LLM via `generateText` (Vercel AI SDK) using a model from `services.llmRegistry.selectModel('query')` (same selection path as Story 29.3). The system prompt MUST enforce: (a) answer ONLY from the provided sources, (b) every factual claim references a provided source, (c) if sources are empty/insufficient, say so plainly and do not invent. Do NOT use `AIProviderManager.generateEmbedding` (embeddings only) and do NOT hand-roll an Ollama call — go through the registry's selected model.
  - [ ] 3.6: Honest-gap path — if `hybridSearch` returns zero results, short-circuit: return `{ answer: <explicit "no data" sentence>, citations: [] }` WITHOUT calling the LLM (saves latency and removes hallucination surface). AC #2.
  - [ ] 3.7: Provider-unavailable path — if `services.llmRegistry`/`nlQueryService` is absent OR `selectModel('query')` returns null, return `errorResponse('The think tool needs an AI provider for synthesis. Enable a local model (Ollama) or a cloud provider in Settings → AI Providers, then restart the MCP server.')`. Never crash. AC #3.
  - [ ] 3.8: Wrap the whole handler in try/catch → `errorResponse(...)` on any thrown error, matching the maintenance/contacts tool convention. Response success shape is snake_case: `{ answer: string, citations: Array<{ entity_id, name, snippet }> }`.

- [ ] **Task 4: Supporting-observation lookup for citations** (AC: #1)
  - [ ] 4.1: Determine the snippet source. Preferred: use `HybridSearchResult.highlights` / snippet already returned by `hybridSearch`. If richer per-entity observation text is needed, add a read-only `getByEntityId(entityId: string): ObservationRow[]` to `src/repositories/ObservationRepository.ts` (no such read method exists today — observation reads currently use ad-hoc SQL) and extract `content` from the observation `data` JSON. Keep it read-only; observations are immutable.
  - [ ] 4.2: If you add the repository method, expose it via the container only if needed; otherwise read through an already-available service. Do NOT introduce a new direct `db.prepare` call site in the tool handler — route through the repository (project rule: repository pattern, no leaked direct SQLite calls).

- [ ] **Task 5: Create the `intelligence` plugin** (AC: #6)
  - [ ] 5.1: Create `src/mcp/plugins/intelligence/intelligence.plugin.ts` — `export class IntelligencePlugin extends BasePlugin`. Set `name = 'intelligence'`, `version = '0.1.0'`, and `requiredServices` to the keys the tool needs (at minimum `'searchService'` plus the new AI/NL key, e.g. `'nlQueryService'`). Because the AI key is only present when `headlessInit` constructed it, declaring it as required gives the graceful-skip behavior for free (FR60c).
  - [ ] 5.2: Implement `register(server)` to call `registerThink(server, this.services)`. Leave a clear extension point comment for Story 32.8's `registerGapAnalysis`.
  - [ ] 5.3: In `src/mcp/server.ts` `loadPlugins()`, add `new IntelligencePlugin()` to the `allPlugins` array (alongside `ContactsPlugin`, `RelationshipsPlugin`, `MaintenancePlugin`). No other server changes — the existing `hasRequiredServices` guard handles the skip/log.

- [ ] **Task 6: Unit tests** (AC: #1, #2, #3, #5, #6, #7)
  - [ ] 6.1: `tests/unit/mcp/plugins/intelligence/tools/think.test.ts` — follow the `findDuplicates.test.ts` pattern (mock `McpServer`, capture handler via `registerTool`, mock services). Cover: (a) happy path returns `answer` + non-empty `citations` with `entity_id`/`name`/`snippet`; (b) empty retrieval → honest-gap answer + `citations: []` and **LLM not called** (spy); (c) provider absent → `errorResponse`, no crash; (d) invalid input (empty / >500 chars) rejected; (e) snake_case response keys.
  - [ ] 6.2: `tests/unit/mcp/plugins/intelligence/intelligence.plugin.test.ts` — registers `think`; `requiredServices` includes the AI/NL key; plugin name is `intelligence`.
  - [ ] 6.3: Mock `ai` (Vercel SDK `generateText`) and `LLMProviderRegistry.selectModel` at module level — same approach as Story 29.3's tests and the existing MCP tool tests. Add any new i18n/user-facing strings to the test setup if applicable (MCP tool strings are not i18n — they are agent-facing English, so no `en.json`/`fr.json` changes are required here).

- [ ] **Task 7: E2E test + build verification** (AC: #1, #2, #4, #6)
  - [ ] 7.1: `tests/unit/mcp/plugins/intelligence/think.e2e.test.ts` (real SQLite via the established `headlessInit` E2E pattern) — seed a small graph; `think` returns an answer + non-empty citations; empty-graph `think` returns the honest-gap answer with `citations: []`. Mock only the LLM synthesis boundary (real retrieval against real SQLite).
  - [ ] 7.2: Confirm the plugin is skipped cleanly when the AI service is absent (boot the loader with a container lacking the AI key → `tools/list` omits `think`, no throw).
  - [ ] 7.3: Run `npm run test:mcp`, `npm run typecheck`, and `npm run lint` (must be zero errors / zero warnings). `npm run build:mcp` must still produce an executable `dist-mcp/server.js`.

## Dev Notes

### What this story changes vs. what it must preserve

| File | Action | Current state → Required change |
| ---- | ------ | ------------------------------- |
| `src/mcp/headlessInit.ts` | **UPDATE** | Today it bootstraps via `CoreServiceRegistry` + `McpAdapter` and **deliberately skips all AI** (Story 32.1). Add OPTIONAL construction of `LLMProviderRegistry` + `NLQueryService`; on failure leave the slot `undefined`. Preserve: DB init (WAL, `busyTimeout: 5000`), `isNewDb` migration/bootstrap behavior, error-path `registry.shutdown()`. |
| `src/mcp/types.ts` | **UPDATE** | Add the new AI/NL service(s) to `ServiceContainer` as **optional** members. Preserve all 12 existing required services. |
| `src/mcp/server.ts` | **UPDATE** | Add `new IntelligencePlugin()` to `loadPlugins()`'s `allPlugins` array. Preserve the `hasRequiredServices` skip/log logic and the `mcp_enabled` gate. |
| `src/repositories/ObservationRepository.ts` | **UPDATE (only if needed)** | Add read-only `getByEntityId`. Preserve immutability — no writes/deletes. Recently aligned to schema (commit #469); match that schema (`data` JSON column holds `content`). |
| `src/mcp/plugins/intelligence/intelligence.plugin.ts` | **NEW** | New plugin class extending `BasePlugin`. |
| `src/mcp/plugins/intelligence/tools/think.ts` | **NEW** | The `think` tool. |
| `tests/unit/mcp/plugins/intelligence/**` | **NEW** | Unit + E2E tests mirroring source layout. |

> A story implementation must leave the system working end-to-end. After this story, the existing 3 plugins (contacts, relationships, maintenance) and their tools/prompts MUST still load and pass tests unchanged. Adding the AI layer to `headlessInit` must NOT change behavior for callers that don't use it.

### Existing code to reuse — DO NOT reinvent

| Component | Location | Usage in `think` |
| --------- | -------- | ---------------- |
| `SearchServiceFacade.hybridSearch` | `src/services/kg/SearchServiceFacade.ts:178` | **Retrieval.** `hybridSearch({ query, top_k, candidate_multiplier?, rrf_k?, similarity_threshold? })` → `ServiceResult<HybridSearchResult[]>`. Pipeline = FTS5 (BM25) + vector + RRF + MMR + score-normalize, all in `src/services/kg/search/HybridSearchService.ts:90`. Helpers `rrfFusion`/`headingBoost`/`mmrRerank` live in `src/services/kg/search/helpers/` — never duplicate them. |
| `HybridSearchResult` | `src/services/kg/SearchServiceFacade.ts` | `{ entity: Entity, score: number (0..1), bm25_rank?, vector_rank?, boosted_terms?, highlights? }`. Use `entity.id`/`entity.name` for citations; `highlights` for snippets. |
| `NLQueryService` / `NLQueryExecutor` | `src/services/kg/intelligence/NLQueryService.ts`, `NLQueryExecutor.ts` | The Epic 29.3 shared NL layer (NFR-AC8). `query({ query })` → `{ success, data: { results: NLQueryResultItem[], query_plan, total }, error, error_code }`. Reuse where a structured plan helps; otherwise call `hybridSearch` directly. **Do not build a second NL stack.** |
| `LLMProviderRegistry` | `src/services/ai/LLMProviderRegistry.ts` | **Synthesis model selection.** `await initialize()`; `selectModel('query')` → modelId or `null`; `getModel(id)` → `LanguageModel`. Priority chain: user `ai.mode` → Ollama → cloud (Anthropic/OpenAI/Mistral) → local Gemma fallback. Cloud models come PRE-WRAPPED with Story 29.2 `PrivacyMiddleware`; never bypass it. |
| Vercel AI SDK `generateText` | package `ai` (v6) | Synthesis call. Pattern (from Story 29.3 dev notes): `const { text } = await generateText({ model: registry.getModel(modelId), prompt })`. For structured output use `Output.object({ schema })` — but `think`'s answer is free prose, so plain `generateText` returning `text` is correct. |
| `AIProviderManager` | `src/services/ai/AIProviderManager.ts` | DO NOT use for synthesis. `generateEmbedding()` is embeddings-only (all-MiniLM-L6-v2, 384d); `chat()` is Ollama-only with no cross-mode fallback. Synthesis goes through `LLMProviderRegistry`. |
| `BasePlugin` | `src/mcp/plugins/base.plugin.ts` | Abstract base: set `name`/`version`/`requiredServices`, implement `register(server)`. `initialize()`/`healthCheck()`/`shutdown()` are inherited. |
| Tool pattern + response helpers | `src/mcp/plugins/maintenance/tools/findDuplicates.ts`, `src/mcp/utils.ts` | `registerXxx(server, services)` → `server.registerTool(name, { title, description, inputSchema: z.object({...}) }, async (args) => ...)`. Success: `textResponse(data)` (JSON in `content[0].text`). Error: `errorResponse(msg)` (adds `isError: true`). |
| `ObservationRepository` | `src/repositories/ObservationRepository.ts` | Observation `content` lives in the `data` JSON column. Read-only access for citation snippets. |

### MCP type/interface reference (verbatim, from `src/mcp/types.ts`)

```typescript
// MCPPlugin — what IntelligencePlugin satisfies via BasePlugin
export interface MCPPlugin {
  readonly name: string;
  readonly version: string;
  readonly requiredServices: readonly ServiceKey[]; // missing key → plugin skipped
  initialize(services: ServiceContainer): Promise<void>;
  register(server: McpServer): void;
  healthCheck(): Promise<{ ok: boolean; message?: string }>;
  shutdown(): Promise<void>;
}

// ServiceContainer (12 existing required services). ADD optional AI/NL slot(s):
//   nlQueryService?: NLQueryService;   // and/or  llmRegistry?: LLMProviderRegistry;
export type ServiceKey = keyof ServiceContainer;
```

### Tool handler shape to copy (from `findDuplicates.ts`)

```typescript
const inputSchema = {
  question: z.string().min(1).max(500).describe('...'),
  max_sources: z.number().int().positive().max(20).optional().describe('...'),
};

export function registerThink(server: McpServer, services: ServiceContainer): void {
  server.registerTool(
    'think',
    { title: 'Think', description: 'Synthesize a cited answer over your contact graph.', inputSchema: z.object(inputSchema) },
    async (args) => {
      try {
        // 0. provider guard → errorResponse if no AI/NL service (AC #3)
        // 1. hybridSearch retrieval (AC #1, #5)
        // 2. empty → honest-gap, return WITHOUT LLM (AC #2)
        // 3. assemble citations { entity_id, name, snippet }
        // 4. generateText synthesis with "cite-only / no-invention" system prompt
        // 5. return textResponse({ answer, citations })  // snake_case
      } catch (error: any) {
        return errorResponse(`Error: ${error.message || 'think failed'}`);
      }
    }
  );
}
```

### Security: LLM output is untrusted (inherited from Story 29.3)

- `think` is read-only. Retrieval is via `hybridSearch`/facade methods using prepared statements — **no LLM-generated string is ever concatenated into SQL**.
- The synthesized `answer` is returned verbatim to the agent; it is never executed, never used to build a query.
- Input cap: `question ≤ 500` chars (Zod). This mirrors the Story 29.3 NL input cap and bounds prompt size.
- The system prompt is the integrity boundary for "no uncited claims" and "honest gap" — write it explicitly and test the empty-retrieval short-circuit (LLM not called) so a compromised/hallucinating model cannot fabricate citations on empty data.
- Cloud synthesis (if `ai.mode = cloud`) flows through Story 29.2 `PrivacyMiddleware` because the registry returns cloud models pre-wrapped — do not unwrap.

### Graceful degradation contract (FR60c)

Two distinct layers — implement both:
1. **Load-time skip**: `intelligence` plugin declares the AI/NL key in `requiredServices`. If `headlessInit` constructed no provider, the key is absent → `server.ts:loadPlugins` logs `Skipping plugin "intelligence" — missing required services: ...` and continues. `tools/list` omits `think`. (AC #6)
2. **Call-time error**: if the service is present but `selectModel('query')` returns null or generation throws, return a structured `errorResponse` (AC #3) — never throw out of the handler.

### Performance

- **NFR-I6**: MCP simple tool call < 2s (budget: graph query <1s + serialization <500ms + transport <500ms). `think` over a small result set must fit this.
- **NFR-P4 exemption**: graph-heavy synthesis / large retrieval is exempt from <2s, same carve-out Story 32.3 uses for depth-2 traversal. Don't add artificial latency caps that would truncate legitimate synthesis.
- Honest-gap short-circuit (skip LLM on empty retrieval) is both a correctness and a latency win.

### Testing standards

- Framework: **Vitest 4**. MCP tests live under `tests/unit/mcp/**`, mirroring `src/mcp/**`.
- Tool unit-test pattern (from `tests/unit/mcp/plugins/maintenance/tools/findDuplicates.test.ts`): `vi.mock('@modelcontextprotocol/sdk/server/mcp.js')`, mock services as `Partial<ServiceContainer>`, capture the handler through `registerTool`'s 3rd arg, call `await tool_handler(args)`, `JSON.parse(result.content[0].text)`.
- Mock the `ai` package (`generateText`) and `LLMProviderRegistry` at module level (Story 29.3 precedent).
- E2E: real SQLite through `headlessInit` (the `headlessInit.test.ts` mock-the-bootstrap pattern, or a seeded temp DB) — mock only the LLM synthesis boundary so retrieval is exercised for real.
- Required gates before "done": `npm run test:mcp`, `npm run typecheck` (0 errors), `npm run lint` (0 warnings), `npm run build:mcp` (executable `dist-mcp/server.js`).

### Naming conventions

- MCP tool name: kebab-case `think`. Response fields: **snake_case** (`entity_id`, `citations`, `answer`) — consistent with every other Epic 32 tool. MCP tool I/O is **not** transformed to camelCase (no renderer boundary here).
- These tool strings are agent-facing English, **not** i18n keys (MCP runs headless, outside the React i18n system). No `en.json`/`fr.json` changes.

### Project Structure Notes

- New plugin follows the established convention `plugins/<name>/<name>.plugin.ts` + `plugins/<name>/tools/*.ts` (one `registerXxx` per file), matching `contacts/`, `maintenance/`, `relationships/`.
- Story 32.8 (`gap-analysis`) adds `plugins/intelligence/tools/gapAnalysis.ts` to THIS plugin and updates the `weekly-review` prompt to reference it — leave the `register()` method easy to extend.
- `gap-analysis` (32.8) depends on Epic 49 `InsightsService.gapAnalysis` (`src/services/kg/intelligence/InsightsService.ts` exists; the deterministic `gapAnalysis` method is added by Epic 49 Story 49.1). Out of scope for THIS story — do not implement `gap-analysis` here, but do not structure the plugin in a way that blocks it.
- Build is TypeScript → `dist-mcp/` (CommonJS) via `tsconfig.mcp.json`; `build:mcp` runs `test:mcp` first. The new files are under `src/mcp/**` which `tsconfig.mcp.json` already includes; the `ai` / `@ai-sdk/*` packages and `src/services/ai/**` must resolve in the MCP build — verify the build includes them (they are pulled in transitively via `src/services/**`).

### Previous-story intelligence (Story 32.6, Story 29.3)

- **32.6** added `mcp_enabled` to `SettingsService` and the `server.ts:96-106` enable gate — already in place; `think` is governed by the same on/off switch (no extra consent surface needed for this story).
- **29.3** is the closest precedent: it built `NLQueryService`/`NLQueryExecutor`/`nl-query-types.ts` with the hardened `KGQueryPlan` Zod schema, `LLMProviderRegistry.selectModel('query')` selection, and the Vercel AI SDK `generateText` + `Output.object` pattern. Reuse its retrieval layer and its security posture (LLM output is adversarial). Its test approach (module-mock `ai`, canned model outputs) is the template here.
- Recent commit `4e56e7e fix(observations): align ObservationRepository to migration schema (#469)` — if you touch `ObservationRepository`, match the current `data` JSON schema, don't reintroduce drift.

### References

- [Source: `_bmad-output/planning-artifacts/epics/epic-32-mcp-server.md#Story 32.7` — story statement, AC, tasks, FR60h, NFR-I6/NFR-P4 framing]
- [Source: `_bmad-output/planning-artifacts/epics/epic-38-ai-chat.md` lines 15, 220-221 — NFR-AC8: NL query patterns reusable by MCP; "same service invoked from chat AND MCP without duplication"]
- [Source: `_bmad-output/planning-artifacts/epics/epic-49-profile-gap-analysis.md` — context for sibling Story 32.8 / `InsightsService.gapAnalysis` (out of scope here)]
- [Source: `_bmad-output/planning-artifacts/prd.md:822 — NFR-I6 (<2s MCP latency budget); :764 NFR-S7 (input sanitization, no SQL injection); :767 NFR-S10 (privacy-by-design)]
- [Source: `_bmad-output/implementation-artifacts/29-3-natural-language-knowledge-graph-query.md` — shared NL layer, hardened-schema + untrusted-LLM security model, `generateText`/`Output.object` invocation pattern, test approach]
- [Source: `src/mcp/types.ts` — `MCPPlugin`, `ServiceContainer` (12 services), `ServiceKey`]
- [Source: `src/mcp/headlessInit.ts` — current service construction (AI skipped), DB WAL + `busyTimeout: 5000`]
- [Source: `src/mcp/server.ts:51-85,88-142` — `loadPlugins` hardcoded plugin list, `hasRequiredServices` skip/log, `mcp_enabled` gate, stdio transport]
- [Source: `src/mcp/plugins/base.plugin.ts` — `BasePlugin` abstract class]
- [Source: `src/mcp/plugins/maintenance/maintenance.plugin.ts` + `tools/findDuplicates.ts` — plugin + tool template to mirror]
- [Source: `src/mcp/utils.ts` — `textResponse`, `errorResponse`, `mapEntityToContact`]
- [Source: `src/services/kg/SearchServiceFacade.ts:178` (`hybridSearch`) + `src/services/kg/search/HybridSearchService.ts:90-164` (FTS5+vector+RRF+MMR pipeline) + `src/services/kg/search/helpers/` (rrfFusion, headingBoost, mmrRerank)]
- [Source: `src/services/ai/LLMProviderRegistry.ts` — `initialize`, `selectModel('query')`, `getModel`; Ollama→cloud→local chain]
- [Source: `src/services/kg/intelligence/NLQueryService.ts`, `NLQueryExecutor.ts`, `nl-query-types.ts` — shared NL query primitives (Epic 29.3)]
- [Source: `src/repositories/ObservationRepository.ts` — observation `data` JSON `content` for citation snippets]
- [Source: package `@modelcontextprotocol/sdk` ^1.27.1; `ai` (Vercel AI SDK v6); `tsconfig.mcp.json` → `dist-mcp/`]

## Dev Agent Record

### Agent Model Used

### Debug Log References

### Completion Notes List

### File List
