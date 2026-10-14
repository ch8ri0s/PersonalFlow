---
project_name: 'PersonalFlow'
user_name: 'Olivier'
date: '2026-07-03'
sections_completed:
  [
    'technology_stack',
    'source_of_truth_map',
    'language_rules',
    'ipc_rules',
    'react_rules',
    'testing_rules',
    'workflow_rules',
    'critical_dont_miss',
  ]
existing_patterns_found: 24
sources: '2026-07-02 architecture review (docs/05-implementation/), MEMORY.md, CLAUDE.md, package.json v0.10.0, ADRs'
---

# Project Context for AI Agents

_Critical rules and patterns AI agents must follow when implementing code in PersonalFlow. Focused on unobvious details agents would otherwise miss. This file feeds every BMAD skill's persistent facts._

---

## Technology Stack & Versions

- **Electron ^42.0.0** · **React ^19.1.0** · **TypeScript ^6.0.2** (strict) · Node **≥22.13** · electron-vite ^5.0.0
- **better-sqlite3-multiple-ciphers ^12.11.1** (encrypted SQLite, WAL) · Electron `safeStorage` via `src/utils/keychain.ts` (not keytar)
- **@huggingface/transformers ^4.1.0** (NOT the legacy `@xenova/transformers` package) · Vercel `ai` SDK ^7.0.5 · local models: `onnx-community/gemma-3-1b-it-ONNX` (q4, generation), `Xenova/all-MiniLM-L6-v2` (384-dim embeddings) · `AIProviderManager` modes: `local` (default) / `ollama`
- Tailwind ^4.2.1 + shadcn/ui · Zod ^4.3.6 · Vitest ^4.1.6 · i18next ^26.3.1 · ESLint ^9 flat config (`--max-warnings=0`)
- ⚠️ **Version drift**: `package.json` is the truth; never trust prose counts/versions. Architecture spine stack table last distilled 2026-09-02.

## Critical Implementation Rules

### Source-of-Truth Map (read before anything else)

- **Schema truth = `src/database/migrations/`** (42+ files). NEVER read root `knowledge-graph-schema.sql` — it describes a schema that never ran (wrong table names, columns, type enum). _(Removed by Epic 58.)_
- **Live LLM prompts are inline strings** in `src/services/kg/transformers/extraction/*`, `src/services/kg/intelligence/linkedin/LinkedInProfileLLMExtractor.ts`, `src/services/kg/intelligence/nl-query-prompts.ts`. `src/prompts/*.yaml` + `PromptLoader` are DEAD/removed (Story 58.1); `src/electron/ai-worker/` no longer exists.
- **Dedup thresholds**: `config/DeduplicationConfig.ts` is canonical (auto 0.93 / review 0.65); the 0.8 service default and 0.7 creation-time values are known legacy divergence _(unified by Story 52.4)_.
- **Merge semantics**: `MergeOperationsService.mergeProperties` decides stored **values**; `GoldenRecordBuilder` is a pure computation whose output `mergeProvenanceHelpers.ts` persists as provenance rows — provenance can describe a different value than what was stored _(unified by Story 52.5)_.
- Root `TECHNICAL_DEBT_ANALYSIS.md` / `TEST_DEBT_ANALYSIS.md` / `PERFORMANCE_ANALYSIS.md` are **HISTORICAL (2025-11)** — do not cite as current.
- Active program: **Epics 50–59** in `_bmad-output/planning-artifacts/epics/program-architecture-remediation.md` (execution order 58 → 50 ∥ 51 → 52 → 53 → 54; checkpoints R1–R4; issues #563–#576). Epic registry: `_bmad-output/planning-artifacts/epics/index.md` — one `epic-NN-*.md` file per epic, `program-*.md` for what a multi-epic program shares. Folder map: `_bmad-output/planning-artifacts/README.md`.

### Language-Specific Rules (TypeScript)

- `import type` for type-only imports; **import leaf modules, not barrels** (barrel hygiene is actively enforced; `types/index.ts` is deliberately thin).
- Zod schemas use **snake_case field names** (they validate IPC payloads).
- `max-params: 5` — use an options object beyond 4 parameters.
- One ESLint warning fails the build (`--max-warnings=0`). SonarCloud enforces MORE sonarjs rules than local ESLint: `.sort()` on non-strings needs an explicit comparator (S2871) or the quality gate fails.

### Electron / IPC Rules

- **snake_case in IPC payloads, camelCase renderer methods** — `createIPCClient` auto-transforms both directions.
- Typed IPC clients **never throw** — always check `result.success`; error shape is `{success: false, error}`.
- **A new `kg:*` channel turns TWO tests red**: the contract-integrity snapshot (`vitest -u`, verify the diff is ONLY your channel) and the handler file's registration-count test. Fix both in the same PR.
- `window.kg.system` is a **function** (`kg:system:operation`), not a namespace — new system channels expose on the `kg` root.
- New renderer code uses typed IPC clients (`src/renderer/src/ipc/clients.ts`), never raw `window.kg.invoke` (migration in progress — don't add new direct calls).
- Plugins receive host capabilities via **`PluginContext`** (`src/plugins/core/types.ts`). ADR-011 (Accepted 2026-05-18) collapsed `IPluginContext` into it; the old name no longer appears anywhere in `src/` and survives only in historical planning artifacts (epics 34–37 and their story files), which are left as written. ESLint blocks **absolute-path** imports of `src/services/**` / `src/repositories/**` with `allowTypeImports: true`, while **relative** imports are intentionally exempt — `eslint.config.js` states the reason inline: connector plugins need shared utilities (`CompanyExtractionService`, `ContactSuggestionPipeline`, scanning infra), so the boundary targets absolute barrel imports, not file-level relative paths. ~100 relative service imports exist in `src/plugins/**` today (~75% `import type`), so a relative import is normal, not a violation. The real boundary smell is a plugin **constructing** a core service instead of receiving it — `AppleContactsSyncService` calls `new ConsentService(db, entityService)`; `appleConsentGate` shows the preferred shape, taking `Pick<ConsentService, 'getConsent'>` as an injected parameter with a type-only import.
- Main process owns SQLite (single writer). Renderer is a pure React SPA behind the preload bridge. Inference must not block or kill the writer process (architecture AD-14: `utilityProcess`; in-process embedding queues are not isolation).

### React Rules

- Keys = stable IDs (`item.id`), never array indices.
- Every dialog has `DialogDescription` (`sr-only` acceptable); icon-only buttons need `aria-label`; color is never the sole indicator.
- ALL user-facing strings via `useTranslation()` keys — zero hardcoded text.
- Multi-step modals: step data flows via `onNext(stepData)` merge; NEVER call `handleSubmit()` directly from a step.

### Testing Rules

- Unit tests are **native-module-free**: import `better-sqlite3` as type only, mock the db handle (`{pragma, prepare}`), split pure compute from DB reads — red→green must not require `npm run rebuild:node`.
- **Never run `--coverage` on the blocking renderer suite** — v8 instrumentation flakes `userEvent`/`waitFor` tests; coverage lives in a separate non-blocking CI job.
- Stryker mutation baseline on the dedup domain: **49.84%, `break=45`** — do not regress; coverage-on-new-code gate applies (ADR-014).
- Extension changes: re-run `build:extension-bundle` and `extension-bundle-sync.test.ts`.

### Development Workflow Rules

- Git Flow: `feature/<name>` from `dev`; `main`/`dev` are protected. Conventional commits (`type(scope): …`).
- Before claiming done: `npm run typecheck` && `npm run lint` && affected tests — all green.
- `.sentrux` ratchets gate CI: cycle cap 21, god-file cap 30 — do not add import cycles.
- After any user correction, append a Trigger/Rule/Evidence lesson to `MEMORY.md` in the same PR.
- Product name is **PersonalFLOW** (capital FLOW) in all user-facing text.

### Critical Don't-Miss Rules (anti-patterns with history)

- **NEVER spread-merge contact data** — `{...incoming, ...existing}` is the stale-data-wins bug (`ContactCreationWorkflow.ts:469`); reconcile per field or route through diff/apply.
- **NEVER use `updated_at` as a freshness/verification signal** — any edit resets it; use `last_verified_at` (Epic 55) for "when was this verified".
- **NEVER let external content (LinkedIn pages, emails) be interpretable as prompt instructions** — sanitize non-destructively + wrap in untrusted-content delimiters (Story 51.5 pattern); no word-denylist sanitization (it corrupts names like "Forget Me Not Ltd").
- Entity `valid_from`/`valid_to` are **dead columns today** — don't read or write them until Epic 56 resolves them; soft delete = `is_current=0` + `deleted_at`.
- **Never auto-join two records from the same source** in dedup — cross-source only; same-source pairs go to review.
- **No wall-clock comparisons in sync decisions** — opaque tokens, version counters, content hashes only; timestamps are display-only.
- Every AI suggestion is user-confirmed (never auto-applied); every applied field writes a provenance observation (`source`, `prior_value`, `new_value`).
- Deletion is an event (tombstone) to record and propagate — never just a missing row.
