# KG Layer — Dedup, Merge, Intelligence

Local traps for `src/services/kg/**`. General backend conventions: `../CLAUDE.md`.

## Dedup/merge test gates (do not confuse unit vs integration)

**PR-blocking (`test:ci:unit`)** — pure scoring / config / golden-record unit suites under `tests/unit/services/kg/workflows/deduplication/**` _do_ run on every PR. Keep these green when you touch thresholds, `ContactDeduplicationStrategy`, or `GoldenRecordBuilder`:

- `config/DeduplicationConfig.test.ts` (+ Fellegi-Sunter / survivorship siblings)
- `ContactDeduplicationStrategy.test.ts` (+ helper)
- `merge/GoldenRecordBuilder.test.ts` (+ property tests)
- `thresholdSingleSource.test.ts`

**Not covered by the unit PR job alone** — full SQLite pipeline tests under `tests/integration/**` (and fixtures in `tests/fixtures/dedup/`) are excluded from `test:ci:unit`. PRs run a related subset via **Integration (related)** (blocking — QA-01). Nightly runs the full suite. Related graph coverage can still miss a path, so run locally when touching this dir:

```bash
npm run test:integration   # run locally before opening a PR that touches this dir
```

There are no colocated `*.test.ts` files next to the production sources under `workflows/deduplication/**` / `workflows/merge/**` — the unit coverage lives under `tests/unit/...`.

## Canonical files (these win over any other value in the tree)

- **Dedup thresholds** → `workflows/deduplication/config/defaults.ts` (`DEFAULT_DEDUP_CONFIG`: auto-merge `0.93` / review `0.65` / no-match `0.65`). `config/DeduplicationConfig.ts` is the compatibility entry point that re-exports it. Any other threshold anywhere is a legacy default.
- **Merge semantics** → `workflows/merge/MergeOperationsService.ts` decides the stored VALUES. `workflows/deduplication/merge/GoldenRecordBuilder.ts` is a pure computation (no DB access) whose output `mergeProvenanceHelpers.ts` persists as provenance rows — provenance can describe a different value than what was stored; MergeOperationsService wins for stored values.
- **IPC contracts** for dedup/merge → `src/contracts/dedup/` and `specs/NNN-*/contracts/*.contract.ts`.

## Prompts are inline strings — no YAML system

Live LLM prompts are inline in `transformers/extraction/*`, `intelligence/linkedin/LinkedInProfileLLMExtractor.ts`, and `intelligence/nl-query-prompts.ts`. `src/prompts/*.yaml` + `PromptLoader` are DEAD/removed. Sanitize every untrusted field that lands in a prompt.

## Local-first AI/LLM stack

- Text generation: `onnx-community/gemma-3-1b-it-ONNX` (1B params, q4 quantized) — mind the chat-template token budget.
- Embeddings: `Xenova/all-MiniLM-L6-v2` (384 dimensions, stored as SQLite BLOBs).
- Provider: `AIProviderManager` — Ollama first, falls back to Transformers.js automatically.

## Domain semantics worth knowing before editing

- Soft delete = `is_current` flag (1=active, 0=deleted) + `valid_to` timestamp; undo flips `is_current` back (undo window 10-30s). `valid_from` is creation-only. Observations are immutable — they CASCADE delete rather than soft-delete.
- `works_at` currency lives in `properties.is_current` (relation properties), not the row flag.
- Dedup matching uses normalizers distinct from write validators — a value that matches for dedup may still fail the write validator.
