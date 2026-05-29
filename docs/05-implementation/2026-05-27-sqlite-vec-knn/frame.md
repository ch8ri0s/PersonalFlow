# Frame — sqlite-vec Native KNN

> One slice. One Frame doc. Max one page.
> Written together at the start of beat 1. Not edited mid-slice — if reality
> diverges from the Frame, re-Frame the next slice.

**Tribe:** PersonalFlow _(Personal CRM / Local-first Desktop)_

---

## 1. Outcome

A PersonalFlow user who searches for contacts by meaning gets accurate results
within milliseconds, and duplicate detection no longer silently skips the vector
path.

## 2. Appetite

7 engineer-days. Re-Frame trigger: day 8 morning.

## 3. No-gos

- **Accessibility** — No new interactive UI surfaces in this slice. If the
  dimension-mismatch error banner lands: enforced by manual a11y review
  confirming `role="alert"` + keyboard-dismissible before merge.

- **Privacy** — Embeddings never leave the device. No IPC channel exposes raw
  embedding vectors to the renderer. `exportToPlaintext` must not write
  `vec_entities` data to an unencrypted path unless the user explicitly
  triggered export — enforced by: integration test asserting the encrypted-DB
  roundtrip preserves KNN parity; egress audit confirms no outbound network
  calls from the `vec_entities` read path.

- **Audit trail** — Soft-deleted entities never appear in any search result,
  including KNN — enforced by: `vec-entities-sync.integration.test.ts`
  explicitly asserting soft-deleted rows are absent from `searchSimilar` across
  all callers (SemanticSearchService, DuplicateSearchService,
  EmbeddingHealthCheck).

- **Domain conformance** — `vec_entities` is a query-path projection, not a
  new KG entity type. No new IPC channels, facades, or entity types introduced.
  Only `VecIndexBackfillService` is added beyond the existing 7-service pattern
  — enforced by: architecture test `vec-entities-write-discipline.test.ts`
  (static grep + AST: no direct `INSERT/UPDATE/DELETE` on `vec_entities` in
  `src/` outside the canonical write path).

- **Performance / SLO** — KNN benchmark passes: p95 ≤ 5ms, p99 ≤ 15ms on
  10K-entity seeded DB; Jaccard overlap ≥ 0.9 vs. brute-force baseline;
  write-path overhead ≤ 5% on 1000-entity bulk import — enforced by:
  `vec-knn-benchmark.test.ts` and trigger overhead bench in CI.

- **Backward compatibility** — Migration is idempotent (safe to run twice).
  `VectorSearchResult.distance` stays available as `@deprecated` for one
  release. PR #466 hybrid-search top-10 result pinning passes. Cosine
  threshold rebaseline for `DuplicateSearchService` is documented in the PR
  description with the new value — enforced by: migration idempotency
  integration test + PR #466 pinning test + rebaseline acceptance criterion.

- **Service availability** — `RepositoryManager.vectorRepository` is non-null
  from the first app launch after migration for all callers (dedup, import,
  contact creation, semantic search). No feature flag gates it — enforced by:
  integration test: fresh-install DB + migration → `searchSimilar()` returns
  an array without error on the first call, before any embedding backfill
  completes.

- **Portability** _(PersonalFlow default slice-specific no-go)_ — After
  `exportToPlaintext`, a fresh import produces a working KNN index with full
  parity — enforced by: `vec-entities-encryption.integration.test.ts`
  (open encrypted DB → run migration → close → reopen → assert KNN results
  match pre-export baseline).

## 4. Out of scope

- Adopting vectorlite / LanceDB (HNSW indexing) — not this slice.
- A user-facing "rebuild vector index" settings action — dimension-mismatch
  error banner only, no actionable button — not this slice.
- `PRAGMA auto_vacuum = INCREMENTAL` — separate precursor migration — not this
  slice.
- `INTEGER PRIMARY KEY AUTOINCREMENT` on `entities` — separate schema epic —
  not this slice.

## 5. Open questions for beat 2

- **Cosine dedupe rebaseline**: what is the new similarity threshold for
  `DuplicateSearchService.findVectorDuplicates` under cosine? Needs empirical
  validation against representative contact data before the contract scenario
  is written.
- **Write path shape after BLOB removal**: does `EntityRepository` write
  embeddings directly to `vec_entities` as a `float[384]` BLOB, or does a thin
  `EmbeddingRepository` method own that write? `IVectorRepository` interface
  must settle this before Task 1 begins.

---

## Squad

- **Slice owner:** Olivier Schaer
- **Contract pair (beat 2):** Olivier Schaer + `personalflow-backend` agent
- **Reviewer:** `architect-review` agent
- **Date framed:** 2026-05-27

---

> _Exit Frame when:_ outcome agreed, appetite agreed, every no-go has a named
> check, out-of-scope listed, pair named. Then move to beat 2.
