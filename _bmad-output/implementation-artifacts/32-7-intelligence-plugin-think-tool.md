# Story 32.7: Intelligence Plugin — `think` Tool (Synthesized, Cited Answers)

Status: review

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

> **As-built note (dev):** Per an approved design decision (Olivier, 2026-06-15), headless synthesis uses a lean **Ollama-first** provider (`src/mcp/ai/headlessSynthesis.ts` — `createOllama` + `generateText`, lazy-imported) instead of `LLMProviderRegistry`/`NLQueryService`. The registry is Electron-coupled (`SecureConfigService` → `PlatformSecureStorage` → `keychain` statically imports `electron`'s `safeStorage`/`app`), so it crashes / always-skips headless; cloud keys are likewise undecryptable without Electron. Retrieval still reuses the shared `SearchServiceFacade.hybridSearch` primitive (NFR-AC8). Subtask wording below preserved from the spec; checkboxes reflect the as-built equivalent.

- [x] **Task 1: Make a synthesis provider available in `headlessInit.ts`** (AC: #1, #3, #6)
  - [x] 1.1: As-built — construct the lean `HeadlessSynthesisProvider` (Ollama HTTP via `ai-sdk-ollama`) in `headlessInit.ts`/`createSynthesisProvider()` instead of `LLMProviderRegistry`/`NLQueryService` (registry is Electron-coupled — see as-built note).
  - [x] 1.2: Construction wrapped in try/catch (`createSynthesisProvider`); on failure logs to `stderr` and leaves the slot `undefined` (FR60c).
  - [x] 1.3: Provider added to the returned `ServiceContainer`; DB init (WAL + `busyTimeout: 5000`), `isNewDb` behavior, and error-path `registry.shutdown()` untouched.
  - [x] 1.4: `tests/unit/mcp/headlessInit.test.ts` updated — asserts the container exposes a `synthesisProvider` with `isAvailable`/`synthesize`.

- [x] **Task 2: Add the AI service slot to `ServiceContainer`** (AC: #3, #6)
  - [x] 2.1: Added optional `synthesisProvider?: HeadlessSynthesisProvider` to `ServiceContainer` in `src/mcp/types.ts` (optional → encodes degradation; keeps `ServiceKey` skip logic working).
  - [x] 2.2: `ServiceKey = keyof ServiceContainer` resolves; `'synthesisProvider'` used in the plugin's `requiredServices`.

- [x] **Task 3: Create the `think` tool** (AC: #1, #2, #4, #5, #7)
  - [x] 3.1: Created `src/mcp/plugins/intelligence/tools/think.ts` (`registerThink`) mirroring `findDuplicates.ts` (Zod `inputSchema`, `server.registerTool`, `textResponse`/`errorResponse`).
  - [x] 3.2: Zod input schema `{ question: string min(1).max(500), max_sources?: int positive max(20) }` (500-char cap per Story 29.3).
  - [x] 3.3: Retrieval via `services.searchService.hybridSearch({ query, top_k })` — shared primitive, no new FTS/vector/RRF code (AC #5, NFR-AC8).
  - [x] 3.4: Citations `{ entity_id, name, snippet }` — snippet from `HybridSearchResult.highlights` (markup stripped), falling back to `job_title · company` / entity type. Capped to `max_sources`.
  - [x] 3.5: As-built — synthesis via `HeadlessSynthesisProvider.synthesize()` which uses `generateText` over `createOllama(...)` (not the Electron-coupled registry). System prompt enforces source-grounded / honest-gap / no-invention.
  - [x] 3.6: Honest-gap short-circuit — empty retrieval returns `{ answer, citations: [] }` WITHOUT calling the LLM (AC #2).
  - [x] 3.7: Provider-unavailable paths — missing `synthesisProvider` OR `isAvailable() === false` → `errorResponse`, never crash (AC #3).
  - [x] 3.8: Whole handler wrapped in try/catch → `errorResponse`. Success shape snake_case `{ answer, citations: [{ entity_id, name, snippet }] }`.

- [x] **Task 4: Supporting-snippet source for citations** (AC: #1)
  - [x] 4.1: As-built — used `HybridSearchResult.highlights` (the spec's preferred path). The optional `ObservationRepository.getByEntityId` was **not** required and not added (no new read method / no scope creep).
  - [x] 4.2: No direct `db.prepare` call site introduced in the tool handler (handler touches no DB).

- [x] **Task 5: Create the `intelligence` plugin** (AC: #6)
  - [x] 5.1: Created `src/mcp/plugins/intelligence/intelligence.plugin.ts` (`IntelligencePlugin extends BasePlugin`, `name='intelligence'`, `version='0.1.0'`, `requiredServices = ['searchService','synthesisProvider']` → graceful skip when AI absent).
  - [x] 5.2: `register()` calls `registerThink`; extension-point comment left for Story 32.8 `registerGapAnalysis`.
  - [x] 5.3: `new IntelligencePlugin()` added to `loadPlugins()` in `src/mcp/server.ts`; no other server changes (existing `hasRequiredServices` guard handles skip/log).

- [x] **Task 6: Unit tests** (AC: #1, #2, #3, #5, #6, #7)
  - [x] 6.1: `think.test.ts` — happy path (cited answer), empty→honest-gap (LLM not called), Ollama-unreachable error, provider-missing error, failed-search→gap, `max_sources` honored, retrieval-throw→error. 8 tests.
  - [x] 6.2: `intelligence.plugin.test.ts` — registers `think`; `requiredServices` includes `searchService` + `synthesisProvider`; name/version. 3 tests.
  - [x] 6.3: `headlessSynthesis.test.ts` — mocks `ai`/`ai-sdk-ollama` (via `vi.hoisted`) + `fetch`; covers `isAvailable` (ok/not-ok/throw/env URL) and `synthesize` (prompt shape, trim, error propagation). 6 tests. (MCP tool strings are agent-facing — no i18n.)

- [x] **Task 7: E2E test + build verification** (AC: #1, #2, #4, #6)
  - [x] 7.1: `tests/unit/mcp/plugins/intelligence/think.e2e.test.ts` — MCP-boundary E2E (`plugin.initialize → register → invoke think handler`): cited answer + honest-gap. Stubbed at the search/Ollama service boundaries, consistent with the rest of the MCP suite (global `better-sqlite3` mock); a full real-stack E2E would also need the embedding model.
  - [x] 7.2: Plugin skip-when-AI-absent verified via `intelligence.plugin.test` (`requiredServices` includes `synthesisProvider`) + `think` no-provider test.
  - [x] 7.3: All gates green — `npm run test:mcp` ✅ (126/126), `npm run typecheck` ✅, `npm run lint` ✅, `npm run build:mcp` ✅ (emits `dist-mcp/mcp/server.js`). The three pre-existing toolchain blockers (eslint-plugin-react × eslint 10; renderer `ignoreDeprecations`/`*.css`; mcp `rootDir`) were repaired in a follow-up `fix(toolchain)` commit so the DoD is fully satisfiable — see Completion Notes.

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

Claude Code (Anthropic) — dev-story workflow.

### Debug Log References

- `node_modules/.bin/vitest run tests/unit/mcp` → **23 files / 126 tests pass** (incl. 19 new: think 8, intelligence.plugin 3, headlessSynthesis 6, think.e2e 2; + headlessInit +1).
- `node_modules/.bin/tsc -p tsconfig.mcp.json --noEmit` → **exit 0** (headless build typechecks clean, incl. new files).
- `npm run typecheck` → `typecheck:main` **clean**; `typecheck:renderer` fails only on pre-existing `tsconfig.renderer.json(16,5): TS5101 baseUrl` deprecation (untouched config).
- `npm run lint` / `node_modules/.bin/eslint <file>` → repo-wide crash `react/function-component-definition: getFilename is not a function` (`eslint-plugin-react` × eslint ^10) — reproduces on untouched `findDuplicates.ts`.
- `tsc -p tsconfig.mcp.json` (emit) → pre-existing `TS5011 rootDir` (common source dir `./src` from cross-dir `src/services/**` include); `--noEmit` is clean.
- `node -e require('better-sqlite3')` → loads in node (postinstall failure was Electron-ABI only).

### Completion Notes List

- **Design decision (approved by Olivier, 2026-06-15):** Headless synthesis uses a lean **Ollama-first** provider (`src/mcp/ai/headlessSynthesis.ts`) rather than the spec's `LLMProviderRegistry`/`NLQueryService`. Root cause found while reading code: the registry → `SecureConfigService` → `PlatformSecureStorage` → `keychain.ts` **statically imports `electron`** (`safeStorage`, `app.getPath`), which throws outside Electron — so it cannot run in the headless MCP process, and cloud keys (stored in the OS keychain) are undecryptable headless. The AI SDK is **lazy-imported** (`await import('ai' | 'ai-sdk-ollama')`) so the module stays CommonJS/ESM-safe and a missing dep can't crash boot. Retrieval still reuses the shared `SearchServiceFacade.hybridSearch` primitive (NFR-AC8).
- **AC coverage:** #1 cited answer from `hybridSearch` ✅ · #2 honest-gap short-circuit (LLM not called on empty retrieval) ✅ · #3 structured error when Ollama unreachable / provider absent, no crash ✅ · #4 NFR-I6 small-call path + no artificial latency cap ✅ · #5 reuses shared `hybridSearch`, no new FTS/vector/RRF ✅ · #6 plugin requires `synthesisProvider` → loader skip + `tools/list` omits `think` when absent ✅ · #7 Zod `min(1).max(500)` on `question`, LLM answer returned as-is, no LLM string in SQL ✅.
- **Citations** are derived from retrieval (`entity_id`/`name` from `HybridSearchResult`, snippet from `highlights` with markup stripped, else `job_title · company`) so they always map to real entities regardless of model output. Did **not** add `ObservationRepository.getByEntityId` — `highlights` (the spec's preferred path) sufficed; no scope creep.
- **Pre-existing toolchain blockers — found here, fixed in a follow-up `fix(toolchain)` commit (NOT caused by this story; they reproduced on the base branch / untouched files):** (1) `npm run lint` crashed repo-wide (`eslint-plugin-react` `'detect'` path × eslint ^10, commit `6a3f452`) → pinned `settings.react.version`, turned off base `no-undef` (TS handles it), repaired 3 stale `max-lines-per-function` suppressions; (2) `typecheck:renderer` failed on `tsconfig.renderer.json` `baseUrl` (TS6) → added `ignoreDeprecations` + `*.css` ambient module; (3) `build:mcp` emit failed on `tsconfig.mcp.json` `rootDir`/common-source-dir (TS6) → set `rootDir: "./src"` (output `dist-mcp/mcp/server.js`, which the launcher already expected) + fixed stale `dist-mcp/server.js` references. **All four DoD gates (`test:mcp`, `typecheck`, `lint`, `build:mcp`) now pass.**
- **Follow-up:** Story 32.8 (`gap-analysis`) registers a second tool on `IntelligencePlugin` (extension-point comment left in `register()`); depends on Epic 49 `InsightsService.gapAnalysis`.

### File List

**New (source):**
- `src/mcp/ai/headlessSynthesis.ts`
- `src/mcp/plugins/intelligence/intelligence.plugin.ts`
- `src/mcp/plugins/intelligence/tools/think.ts`

**Modified (source):**
- `src/mcp/types.ts` — optional `synthesisProvider` on `ServiceContainer`
- `src/mcp/headlessInit.ts` — `createSynthesisProvider()` wired into the container
- `src/mcp/server.ts` — `IntelligencePlugin` added to `loadPlugins()`

**New (tests):**
- `tests/unit/mcp/ai/headlessSynthesis.test.ts`
- `tests/unit/mcp/plugins/intelligence/intelligence.plugin.test.ts`
- `tests/unit/mcp/plugins/intelligence/tools/think.test.ts`
- `tests/unit/mcp/plugins/intelligence/think.e2e.test.ts`

**Modified (tests):**
- `tests/unit/mcp/headlessInit.test.ts` — assert `synthesisProvider` wired into the container

### Change Log

| Date | Change |
| ---- | ------ |
| 2026-06-15 | Implemented Story 32.7 `think` tool + `intelligence` MCP plugin. Ollama-first headless synthesis provider (approved design change from Electron-coupled `LLMProviderRegistry`). 19 new tests; full MCP suite 126/126 green. Status → review. |
| 2026-06-15 | Follow-up `fix(toolchain)` commit: repaired the pre-existing lint / renderer-typecheck / build:mcp drift from the electron 42 / TS6 / eslint 10 bumps. All four DoD gates now pass. |
