# KG Layer — Dedup, Merge, Intelligence

Local traps for `src/services/kg/**`. General backend conventions: `../CLAUDE.md`.

## ⚠️ Dedup/merge tests do NOT gate PR CI

`workflows/deduplication/**` and `workflows/merge/**` have no colocated tests — their tests are integration tests in `tests/integration/deduplication/` (+ fixtures in `tests/fixtures/dedup/`), which the PR gate (`test:ci:unit`) **excludes**. PRs run a _related_ subset in the "Integration (related, observe)" job, but it is **observe-only (warns, never blocks)**; the full suite runs nightly. A green PR does not prove your dedup change works:

```bash
npm run test:integration   # run locally before opening a PR that touches this dir
```

## Canonical files (these win over any other value in the tree)

- **Dedup thresholds** → `workflows/deduplication/config/DeduplicationConfig.ts` (auto-merge `0.93` / review `0.65` / no-match `0.65`). Any other threshold anywhere is a legacy default.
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
