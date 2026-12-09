# KG Layer — Dedup, Merge, Intelligence

Local traps for `src/services/kg/**`. General backend conventions: `../CLAUDE.md`.

## Dedup/merge test gates (do not confuse unit vs integration)

**PR-blocking (`test:ci:unit`)** — pure scoring / config / golden-record unit suites under `tests/unit/services/kg/workflows/deduplication/**` _do_ run on every PR. Keep these green when you touch thresholds, `ContactDeduplicationStrategy`, or `GoldenRecordBuilder`:

- `config/DeduplicationConfig.test.ts` (+ Fellegi-Sunter / survivorship siblings)
- `ContactDeduplicationStrategy.test.ts` (+ helper)
- `merge/GoldenRecordBuilder.test.ts` (+ property tests)
- `thresholdSingleSource.test.ts`

**Not covered by the unit PR job alone** — full SQLite pipeline tests under `tests/integration/**` (fixtures in `tests/fixtures/dedup/`); the CI split is described in `tests/CLAUDE.md`. Related coverage can miss a path, so run locally when touching this dir:

```bash
npm run test:integration   # run locally before opening a PR that touches this dir
```

There are no colocated `*.test.ts` files next to the production sources under `workflows/deduplication/**` / `workflows/merge/**` — the unit coverage lives under `tests/unit/...`.

## Canonical files (these win over any other value in the tree)

- **Dedup thresholds** → `workflows/deduplication/config/DeduplicationConfig.ts` is the public entry; the values live in `config/defaults.ts` (`DEFAULT_DEDUP_CONFIG`: auto-merge `0.93` / review `0.65` / no-match `0.65` — no-match equal to review is intentional, see `config/types.ts`). Any other threshold anywhere is a legacy default.
- **Merge semantics** → `workflows/merge/MergeOperationsService.ts` decides the stored VALUES. `workflows/deduplication/merge/GoldenRecordBuilder.ts` is a pure computation (no DB access) whose output `mergeProvenanceHelpers.ts` persists as provenance rows — provenance can describe a different value than what was stored; MergeOperationsService wins for stored values.
- **IPC contracts** for dedup/merge → `src/contracts/dedup/` and `specs/NNN-*/contracts/*.contract.ts`.
- **Phonetic encoding** → `workflows/deduplication/scoring/phoneticMatching.ts` uses `natural.DoubleMetaphone`, matching `BlockingKeyService.ts` and `FellegiSunterMatcher.ts`. Commit `08bad3b81` swapped it in for a hand-rolled Simplified Double Metaphone — same similarity bands (1.0 exact primary / 0.8 cross primary-alternate / 0.7 alternate-alternate), different codes. Known shift, not a bug: some prior matches now score lower (`meier`/`meyer`, `maier`/`mayer` 1.0→0.8, e.g. a same-first-name Meier/Meyer pair drops from auto-merge territory), others now score higher (`chris`/`kris`, `yves`/`ives`, etc. 0→1.0 — "Yves/Ives Schaer" jumps enough to auto-merge on names alone). Pinned by the phonetic corpus test covering `scoring/phoneticMatching.ts` — if these numbers move again, check that test first.

## Prompts are inline strings — no YAML system

Live LLM prompts are inline in `transformers/extraction/*`, `intelligence/linkedin/LinkedInProfileLLMExtractor.ts`, and `intelligence/nl-query-prompts.ts`. `src/prompts/*.yaml` + `PromptLoader` are DEAD/removed. Sanitize every untrusted field that lands in a prompt.

## Local-first AI/LLM stack

- Text generation: the user's Ollama only (AD-29), through ONE port — `AIProviderManager` over `OllamaProvider`. Model tag, base URL, `num_ctx` and per-task `think` live in `src/services/ai/ollamaConfig.ts` (the one constant module); the model comes from `ai.model` via `resolveOllamaModel`. Callers depend on the `GenerationPort` type; `LLMProviderRegistry` is a stateless delegate. Never import `ai` / an Ollama client outside the port files.
- The prompt-level services in `transformers/extraction/*` depend on `TextGenerationPort`; production backs them with the Ollama adapter (`ai/helpers/OllamaTextGenerationAdapter.ts`). The bundled Gemma pipeline is unreachable for generation (removed in 91.3).
- Embeddings: `Xenova/all-MiniLM-L6-v2` (384 dimensions, stored as SQLite BLOBs) on Transformers.js — never Ollama.

## Domain semantics worth knowing before editing

- Soft delete = `is_current` flag (1=active, 0=deleted) + `valid_to` timestamp; undo flips `is_current` back (undo window 10-30s). `valid_from` is creation-only. Observations are immutable — they CASCADE delete rather than soft-delete.
- `works_at` currency lives in `properties.is_current` (relation properties), not the row flag.
- Dedup matching uses normalizers distinct from write validators — a value that matches for dedup may still fail the write validator.
