# Story 45.4: Populate `embedding_similar` Match Reason in Dedup

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user reviewing potential duplicates,
I want the system to flag pairs that are SEMANTICALLY similar even when their names/emails differ,
so that I catch duplicates like "Bob Smith" and "Robert Smith @ Acme" that string-based matching misses.

**Epic context:** Stories 45.1–45.3 made embeddings actually exist on entities. Story 45.4 is the **first proof-of-value consumer**: it lights up the dead `case 'embedding_similar': break;` in `DuplicateScanService` with a real cosine-similarity strategy, and surfaces the result in the duplicate-review UI. This is where the substrate pays for itself.

**Audience:** Backend (dedup strategy) + a small renderer label. The match-reason weight (0.8) was declared in `duplicateMatchStrategies` but never populated — this story populates it.

## Acceptance Criteria

1. **AC1 — Cosine strategy + threshold.** When the duplicate scan compares two contacts as a candidate pair (Story 4.1) and BOTH have computed embeddings, cosine similarity is computed between their embedding vectors (FR-SE7). If similarity ≥ `EMBEDDING_SIMILAR_COSINE_THRESHOLD` (default `0.85`), an `embedding_similar` match reason is added to the pair.

2. **AC2 — Weight contribution.** The `embedding_similar` reason contributes weight `0.8` to the pair's confidence in `calculateMultiStrategyConfidence` (matching the previously-declared-but-unpopulated weight). Confidence is the weighted mean: `Σ(similarity_i · weight_i) / Σ(weight_i)` across all reasons.

3. **AC3 — Dead switch case wired.** The `case 'embedding_similar':` in `DuplicateScanService.findMatchReasons` calls the new `checkEmbeddingSimilar(contact1, contact2, reasons)` strategy (replacing the previous no-op `break;`). The strategy pushes `{ type: 'embedding_similar', field: 'embedding', similarity, details }` onto the `reasons` array. `'embedding_similar'` is part of the default strategy list used by scans.

4. **AC4 — Skip silently when an embedding is missing.** When one or both contacts lack a computed embedding, the check returns without adding a reason (no error). Other reasons (`email_exact`, `name_fuzzy`, `phone_match`) still apply. The pair is naturally re-evaluated on the next dedup pass once both embeddings land (via Story 45.3's pipeline / Story 45.5 backfill).

5. **AC5 — Dimension-mismatch / malformed-BLOB guard.** The BLOB→`Float32Array` reinterpretation guards against a byte length not divisible by 4 and against unequal vector lengths — either condition returns without adding a reason (defensive against a partially-migrated or model-swapped corpus).

6. **AC6 — Human-readable label in review UI.** When the duplicate review queue (Story 4.2) shows a pair carrying an `embedding_similar` reason, the UI surfaces a human-readable label (e.g. "Embedding Similarity" with the percentage) alongside other reasons (FR-SE8), via an i18n key (NFR-SE4) — no hardcoded string.

7. **AC7 — Performance bar preserved.** On a dataset up to 1,000 entities, adding the embedding-similar check keeps the scan within 30 seconds (NFR-SE3, Story 4.1 AC). The added cost is bounded by the candidate-pair count from blocking, NOT entity-count-squared — the check runs only on already-blocked candidate pairs, and cosine over two 384-float vectors is O(384).

## Tasks / Subtasks

- [ ] **Task 1 — `checkEmbeddingSimilar` strategy** (AC: 1, 3, 4, 5)
  - [ ] 1.1 In `src/services/kg/workflows/duplicateMatchStrategies.ts`, add `export const EMBEDDING_SIMILAR_COSINE_THRESHOLD = 0.85;` and `export function checkEmbeddingSimilar(contact1, contact2, reasons): void`.
  - [ ] 1.2 Read `contact.embedding` (Buffer BLOB) off each entity; `if (!e1 || !e2) return;` (AC4).
  - [ ] 1.3 `bufferToFloat32(buf)` reinterprets the SQLite BLOB as a `Float32Array` view (zero-copy); guard `byteLength % 4 !== 0` → empty, and `v1.length === 0 || v1.length !== v2.length` → return (AC5).
  - [ ] 1.4 `const sim = cosineSimilarity(v1, v2)` (from `src/services/ai/helpers/TransformersHelpers`); if `sim >= THRESHOLD`, push `{ type: 'embedding_similar', field: 'embedding', similarity: sim, details: 'Semantic similarity: ${Math.round(sim*100)}%' }`.

- [ ] **Task 2 — Weight** (AC: 2)
  - [ ] 2.1 In `calculateMultiStrategyConfidence`, the `weights` record includes `embedding_similar: 0.8` (alongside `email_exact: 1.0, phone_match: 0.9, name_fuzzy: 0.7`).

- [ ] **Task 3 — Wire the switch case** (AC: 3)
  - [ ] 3.1 In `src/services/kg/workflows/DuplicateScanService.ts`, `findMatchReasons`'s `case 'embedding_similar':` calls `checkEmbeddingSimilar(contact1, contact2, reasons); break;`.
  - [ ] 3.2 Confirm `'embedding_similar'` is in the default `strategies` array for scans.

- [ ] **Task 4 — Review-UI label** (AC: 6)
  - [ ] 4.1 Ensure the `embedding_similar` reason renders in the duplicate-review detail component with a `t(...)` i18n label + percentage. Add/confirm the i18n key in `src/renderer/src/i18n/locales/en.json` (and mirror in `fr.json`).

- [ ] **Task 5 — Tests** (AC: 1–7)
  - [ ] 5.1 Strategy unit tests: both above threshold → reason added; below threshold → not added; one missing embedding → skipped; mismatched dimensions → skipped; malformed BLOB (odd byte length) → skipped.
  - [ ] 5.2 Confidence test: a pair with only `embedding_similar` at sim 0.9 → confidence = 0.9 (single-weight mean); a pair with `name_fuzzy` + `embedding_similar` → weighted mean matches formula.
  - [ ] 5.3 Scan integration: two contacts with near-identical embeddings but different names/emails → flagged with `embedding_similar`; assert other reasons still fire on a separate string-matched pair.
  - [ ] 5.4 Performance smoke: 1,000-entity fixture scan stays < 30s with the strategy enabled (may be a benchmarked/annotated test).

## Dev Notes

### Current implementation state (READ FIRST — this consumer already exists)

Story 45.4 code is present in the branch. Verify against ACs, fill test gaps, do not re-architect.

- **Strategy present:** `src/services/kg/workflows/duplicateMatchStrategies.ts` — `EMBEDDING_SIMILAR_COSINE_THRESHOLD = 0.85` (line 30); `checkEmbeddingSimilar` (lines 125–147) with `bufferToFloat32` (lines 154–157) zero-copy reinterpret + the `%4` and length guards; `cosineSimilarity` imported from `TransformersHelpers`. Weight `embedding_similar: 0.8` in `calculateMultiStrategyConfidence` (line 168). **AC1/AC2/AC4/AC5 satisfied.**
- **Switch wired:** `src/services/kg/workflows/DuplicateScanService.ts:319–321` — `case 'embedding_similar': checkEmbeddingSimilar(...)`. Default strategies at line 103 = `['email_exact', 'name_fuzzy', 'embedding_similar']`. **AC3 satisfied.**
- **Reason type:** `src/types/duplicate.ts` — `MatchReasonType` union already contains `'embedding_similar'`; `MatchReason = { type, field?, similarity?, details? }`.
- **UI label:** `src/renderer/src/components/intelligence/DuplicateCardDetails.tsx:74–77` renders `embedding_similarity * 100` + `t('duplicates.review.embeddingSimilarity')`; key present in `en.json` (`duplicates.review.embeddingSimilarity` = "Embedding Similarity") and `fr.json`. **AC6 satisfied** — BUT see Open Question 1 (the epic suggested a different key name and "Semantic similarity: X%" copy; the shipped label reads "Embedding Similarity").

Residual work most likely = the performance/benchmark test (AC7) and reconciling the UI-label wording/i18n-key (Open Question 1). The vector-analysis surface (`DeduplicationReviewPanel.types.ts:47 embedding_similarity: number`) is a separate pre-existing field — confirm the `embedding_similar` MATCH REASON (from `checkEmbeddingSimilar`) actually reaches the card, vs. only the `vectorAnalysis.embedding_similarity` number.

### Patterns and constraints

- **Zero-copy BLOB view.** `new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4)` reuses better-sqlite3's Buffer bytes — do not `Buffer.from`/copy. The `%4` guard is required because a truncated/partial BLOB would otherwise throw.
- **Cost is per candidate-pair, not per entity².** The strategy runs inside `findMatchReasons`, which is only called for pairs already surfaced by blocking (`createPairKey` / blocks map). Do not lift the cosine loop to a full cross-product (MEMORY-adjacent perf trap).
- **snake_case on the reason payload** (NFR-SE5): the `MatchReason.type` literal is `'embedding_similar'`; `field: 'embedding'`. Renderer consumes camelCase via the transform layer.
- **i18n mandatory** (CLAUDE.md): no hardcoded label text in the renderer; use `useTranslation()` + a key.
- **Do NOT reroute matching through validators** (MEMORY: `normalizer-for-matching-not-validator`) — the email/name normalizers here intentionally preserve malformed inputs for cross-row comparison.

### Testing strategy

- Fixture two entities with hand-authored `embedding` Buffers (e.g. via `embedName` helper in `tests/integration/kg/hybrid-search.test.ts`) whose cosine is deterministically ≥ 0.85 and one pair < 0.85.
- Assert the `break;`-only regression can't return: a test that a semantically-similar, string-dissimilar pair IS flagged would have failed before this story.
- Keep the 30s performance assertion resilient (generous CI margin) or mark it as a benchmark, not a hard gate, to avoid flakiness.

### What this story does NOT do

- Does NOT generate embeddings (Stories 45.3 / 45.5 own that). It only reads existing `entities.embedding` BLOBs.
- Does NOT add a user-tunable threshold UI (deferred; `0.85` is the substrate default).
- Does NOT change blocking/candidate-generation — it only adds one reason to already-generated pairs.

### Project Structure Notes

Files (already present — verify, do not recreate):

- `src/services/kg/workflows/duplicateMatchStrategies.ts` (`checkEmbeddingSimilar`, threshold const, weight)
- `src/services/kg/workflows/DuplicateScanService.ts` (switch case + default strategies)
- `src/types/duplicate.ts` (`MatchReasonType` includes `embedding_similar`)
- `src/renderer/src/components/intelligence/DuplicateCardDetails.tsx` + i18n `en.json`/`fr.json` (label)

### References

- Epic file: `_bmad-output/planning-artifacts/epics/epic-45-semantic-embedding-substrate.md` § "Story 45.4: Populate `embedding_similar` Match Reason in Dedup".
- Design spec: `docs/superpowers/specs/2026-05-07-semantic-dedup-substrate-mvp-design.md`.
- Cosine helper: `src/services/ai/helpers/TransformersHelpers.ts` (`cosineSimilarity`).
- Dedup contract: `src/contracts/dedup/duplicate-detection.contract.ts` (references the `embedding_similar` strategy).
- Story 4.1 (AI-powered duplicate detection, 30s/1000 perf bar) + 4.2 (view duplicate suggestions): `_bmad-output/implementation-artifacts/4-1-ai-powered-duplicate-detection.md`, `4-2-view-duplicate-suggestions.md`.
- MEMORY.md → `normalizer-for-matching-not-validator`, `service-result-not-discriminated`.

## Previous Story Intelligence (Stories 45.1–45.3)

- **Embeddings now exist on entities** via the 45.1 bus → 45.3 listener → 45.2 provider → `updateEmbeddingFull` write. `entities.embedding` is a `Float32Array`-backed BLOB; `embedding_status='ready'` marks a usable vector. This story reads those BLOBs directly off the `Entity` (`contact.embedding`).
- **Missing embeddings are expected during rollout** (backfill in progress, provider unavailable) — hence AC4's silent-skip: dedup must degrade to string/phonetic matching, never error, when a vector is absent.
- **384-dim MiniLM** from 45.2 → the length-equality guard (AC5) protects against a future model swap producing a different dimensionality mid-corpus.

## Open Questions for Architect (resolve before merging the story PR)

1. **i18n key + copy mismatch.** The epic AC specified key `dedup.matchReason.embeddingSimilar` and copy "Semantic similarity: 92%"; the shipped renderer uses `duplicates.review.embeddingSimilarity` = "Embedding Similarity". Decide the canonical key/copy and align (a one-key rename + string edit) — the strategy's `details` field already emits "Semantic similarity: X%".
2. **Match reason vs vectorAnalysis number.** Confirm the `embedding_similar` MATCH REASON produced by `checkEmbeddingSimilar` is what the review card renders, not only a separate `vectorAnalysis.embedding_similarity` number — otherwise the reason is computed but never shown.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
