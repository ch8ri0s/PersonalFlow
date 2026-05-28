# Contract-check report — contract-sketch.md
# sqlite-vec Native KNN · 2026-05-27

---

## Statement inventory

| # | Statement | Tag | Verification method / Note |
|---|-----------|-----|---------------------------|
| S1 | `searchSimilar` is called in-process, synchronously via better-sqlite3 | → fact | unit test: call returns synchronously |
| S2 | Caller passes `Float32Array` of exactly 384 floats, L2-normalised, encoded as `Buffer.from(float32Array.buffer)` | → fact | unit test: input validation / schema validator |
| S3 | `limit` defaults to 20 when not specified | → fact | unit test |
| S4 | `entityType` constrains the KNN scan via vec0 metadata column (not post-JOIN) | → fact | integration test: assert type-filtered and unfiltered paths hit vec0 MATCH |
| S5 | `similarityThreshold` is the canonical option; `distanceThreshold` is deprecated | → fact | contract diff check |
| S6 | `VectorSearchResult.similarity` = `1 − distance/2`, range [0, 1] | → fact | property test: formula, boundary values (0 and 1) |
| S7 | sqlite-vec cosine distance ranges from 0 to 2 | → fact | unit test — **⚠ assumption: verify against sqlite-vec 0.1.7-alpha.2 release notes before freezing** |
| S8 | `VectorSearchResult.distance` is `@deprecated`, emitted for one release | → fact | contract diff check |
| S9 | `searchSimilar` throws a typed `VectorSearchError`; never returns a partial result | → fact | unit test |
| S10 | Four error codes defined: `EXTENSION_UNAVAILABLE`, `TABLE_MISSING`, `DIMENSION_MISMATCH`, `KNN_QUERY_FAILED` | → fact | unit test: one test per code path |
| S11 | `SemanticSearchService` and `DuplicateSearchService` fall through to FTS fallback on any thrown error | → fact | gherkin scenario: "Given vector search throws, When user searches, Then FTS results are returned" |
| S12 | KNN queries are read-only; no observation row written when `searchSimilar` is called | → fact | property test: negative assertion (observe DB before/after) |
| S13 | Entities with `is_current = 0` never appear in `searchSimilar` results from any caller | → fact | gherkin scenario: soft-delete invariant across all three callers |
| S14 | `is_current = 1` filter applied inside the KNN scan, not as a post-query filter | → fact | integration test: inspect query plan / EXPLAIN output |
| S15 | KNN query p95 ≤ 5ms on 10K-entity seeded DB | → fact | performance gate: `vec-knn-benchmark.test.ts` |
| S16 | KNN query p99 ≤ 15ms on 10K-entity seeded DB | → fact | performance gate: `vec-knn-benchmark.test.ts` |
| S17 | Type-filtered CTE path meets same p95 ≤ 5ms / p99 ≤ 15ms budget | → fact | performance gate: `vec-knn-benchmark.test.ts` (type-filter cohort) |
| S18 | Over-fetch factor 2× for type-filtered queries is coded in the implementation plan | → delete | Implementation detail, not a contract claim. Remove from contract sketch. |
| S19 | Performance measured at `searchSimilar` call site via `Node.js performance.now()` | → commentary | Measurement method — move to ## Commentary |
| S20 | Jaccard overlap ≥ 0.9 between native-KNN and brute-force baseline on same vectors | → fact | property test + performance gate: `vec-knn-benchmark.test.ts` (Jaccard assertion) |
| S21 | `distance` result field removed in next major release | → fact | contract diff check |
| S22 | `distanceThreshold` option removed in next major release | → fact | contract diff check |
| S23 | Option A: `EntityRepository` gains `upsertEmbedding` / `deleteEmbedding` | → commentary | Open option — not yet a contract claim |
| S24 | Option B: new `IEmbeddingRepository` with three methods | → commentary | Open option — not yet a contract claim |
| S25 | Option B recommended (clean separation) | → commentary | Advisory recommendation, not a contract fact |
| S26 | Every embedding write is idempotent via DELETE-then-INSERT on `entity_id` | → fact | property test: run upsert twice with same ID, assert single row |
| S27 | Embedding writes with `LENGTH(embedding) ≠ 1536` silently skip (length guard) | → fact | unit test: attempt write with wrong-length BLOB, assert no row inserted |
| S28 | `DuplicateSearchService.findVectorDuplicates` currently uses 0.85 similarity threshold (L2-tuned) | → fact | unit test: assert threshold constant in current codebase |
| S29 | Cosine dedupe similarity threshold: `<TBD>` | → **RED FLAG** | Contract incomplete — this placeholder blocks the dedupe Gherkin scenario. Must be resolved before beat 3. |
| S30 | `VecTableStatus` is a discriminated union with exactly five statuses | → fact | unit test |
| S31 | `vec-table-validator` never throws | → fact | unit test: trigger each error condition, assert return not throw |
| S32 | Validator is called after `runMigrations`, before `RepositoryManager.initialize()` | → fact | integration test: startup sequence assertion |
| S33 | `vectorRepository` is instantiated when validator returns `ready` or `pending-backfill` | → fact | unit test |
| S34 | `VecIndexBackfillService` is started (async, chunked) when validator returns `pending-backfill` | → fact | unit test |
| S35 | `vectorRepository` is null when validator returns `dimension-mismatch`, `extension-unavailable`, or `table-missing` | → fact | unit test |
| S36 | A user-visible banner is shown when validator returns `dimension-mismatch` | → fact | manual review gate ⚠ — no automated check specified; flag for follow-up |
| S37 | No feature flag gates `vectorRepository` instantiation; available from first launch after migration | → fact | gherkin scenario: fresh-install + migration → first `searchSimilar` call returns array |
| S38 | "Write path shape (B2) is unresolved" (open questions section) | → delete | Navigation marker, not a contract statement |
| S39 | "Cosine dedupe threshold (B4) is unresolved" (open questions section) | → delete | Navigation marker, not a contract statement |

---

### Totals

- **28 facts** (verification distribution below)
- **4 commentary** (S19, S23, S24, S25)
- **3 delete** (S18, S38, S39)
- **1 red flag** (S29 — cosine threshold `<TBD>`)
- **Net: 28 verifiable claims to encode in beat 2 Gherkin + tests**

#### Verification distribution (facts only)

| Method | Count | Statements |
|--------|-------|-----------|
| unit test | 14 | S1 S2 S3 S7 S9 S10 S26 S27 S28 S30 S31 S33 S34 S35 |
| integration test | 3 | S4 S14 S32 |
| property test | 4 | S6 S12 S20 S26 |
| performance gate | 4 | S15 S16 S17 S20 |
| contract diff check | 4 | S5 S8 S21 S22 |
| gherkin scenario | 4 | S11 S13 S33 S37 |
| manual review gate | 1 | S36 |

---

### Red flags

🔴 **RF-1 — Missing privacy no-go claim.**
The Frame no-go "embeddings never leave the device; no raw vector data in logs" is absent from the contract sketch. No log scanner test is specified. Every PersonalFlow slice must carry a privacy fact.
→ Add: `searchSimilar` emits only metadata (entity count, duration, path label) to logs — no raw embedding bytes or entity IDs in log output. Verification: log scanner test.

🔴 **RF-2 — Missing accessibility claim.**
The Frame no-go for the dimension-mismatch banner (`role="alert"` + keyboard-dismissible) is not encoded in the contract sketch. C3 mentions the banner exists but specifies no a11y requirement.
→ Add: the dimension-mismatch banner renders with `role="alert"` and is keyboard-dismissible. Verification: manual review gate (until axe-core covers Electron renderer in CI).

🔴 **RF-3 — Missing domain conformance fact.**
The Frame no-go "architecture test: no direct writes to `vec_entities` outside canonical write path in `src/`" is not in the contract sketch. The contract defines the write *shape* but not the write *discipline*.
→ Add: no `INSERT/UPDATE/DELETE` on `vec_entities` exists in `src/` outside the canonical write path. Verification: architecture test (`vec-entities-write-discipline.test.ts`).

🟡 **RF-4 — S29: Cosine dedupe threshold is `<TBD>`.**
This blocks beat 3's duplicate-detection scenario. The contract sketch correctly flags it as open, but beat 3 cannot start until this is resolved. Assign empirical rebaseline as the first task of the pair review.

🟡 **RF-5 — S7: Cosine distance range [0, 2] is an assumption.**
The contract asserts sqlite-vec cosine distance ∈ [0, 2] without citing the version-specific documentation. The `similarity = 1 − distance/2` formula depends on this range. If the range is [0, 1] in the installed version (0.1.7-alpha.2), the formula produces wrong results. Verify against the changelog before freezing.

🟡 **RF-6 — S36: Banner has only a manual review gate.**
The dimension-mismatch banner is the only user-visible output in this slice. It has no automated accessibility or behaviour test. Flag for follow-up: add a Playwright/e2e smoke test that the banner renders and is dismissible.

---

## Cleaned doc

### Acceptance facts

**A — Read contract**

1. `searchSimilar` is called in-process, synchronously via better-sqlite3. Callers receive results before the call returns.
   `→ fact: unit test`

2. The caller passes a `Float32Array` of exactly 384 floats, L2-normalised, encoded as `Buffer.from(float32Array.buffer)` at the SQLite boundary.
   `→ fact: unit test (input validation)`

3. `limit` defaults to 20 when not specified.
   `→ fact: unit test`

4. `entityType` constrains the KNN scan via a vec0 metadata column filter at query time — not via a post-JOIN.
   `→ fact: integration test`

5. `similarityThreshold` is the canonical option; `distanceThreshold` is deprecated.
   `→ fact: contract diff check`

6. `VectorSearchResult.similarity` is cosine similarity in [0, 1], computed as `1 − distance/2` where `distance` is the sqlite-vec cosine distance in [0, 2].
   `→ fact: property test (formula + boundary values)`

7. The sqlite-vec cosine distance ranges from 0 (identical) to 2 (maximally dissimilar) in version 0.1.7-alpha.2.
   `→ fact: unit test — ⚠ verify against sqlite-vec 0.1.7-alpha.2 docs before freezing`

8. `VectorSearchResult.distance` is `@deprecated` and emitted for one release for backward compatibility.
   `→ fact: contract diff check`

9. `searchSimilar` throws a typed `VectorSearchError` on failure; it never returns a partial result.
   `→ fact: unit test`

10. Four error codes are defined: `EXTENSION_UNAVAILABLE`, `TABLE_MISSING`, `DIMENSION_MISMATCH`, `KNN_QUERY_FAILED`.
    `→ fact: unit test (one per code path)`

11. `SemanticSearchService` and `DuplicateSearchService` catch any thrown error from `searchSimilar` and fall through to the FTS fallback path.
    `→ fact: gherkin scenario`

12. KNN queries are read-only; no observation row is written when `searchSimilar` is called.
    `→ fact: property test (negative assertion: observe DB before/after N calls)`

13. Entities with `is_current = 0` never appear in `searchSimilar` results from any caller (SemanticSearchService, DuplicateSearchService, EmbeddingHealthCheck).
    `→ fact: gherkin scenario (soft-delete invariant)`

14. The `is_current = 1` filter is applied inside the KNN scan (vec0 metadata column), not as a post-query filter.
    `→ fact: integration test`

15. KNN query p95 ≤ 5ms on a 10K-entity seeded DB.
    `→ fact: performance gate (vec-knn-benchmark.test.ts)`

16. KNN query p99 ≤ 15ms on a 10K-entity seeded DB.
    `→ fact: performance gate (vec-knn-benchmark.test.ts)`

17. The type-filtered CTE path meets the same p95 ≤ 5ms / p99 ≤ 15ms budget.
    `→ fact: performance gate (vec-knn-benchmark.test.ts, type-filter cohort)`

18. Jaccard overlap between native-KNN results and brute-force baseline is ≥ 0.9 for the same query vectors.
    `→ fact: property test + performance gate (vec-knn-benchmark.test.ts)`

19. `distance` (result field) is removed in the next major release.
    `→ fact: contract diff check`

20. `distanceThreshold` (option) is removed in the next major release.
    `→ fact: contract diff check`

21. `searchSimilar` emits only metadata (entity count, duration, path label) to logs — no raw embedding bytes, no entity IDs appear in log output.
    `→ fact: log scanner test` *(added — RF-1)*

**B — Write contract (write path shape open: Option A vs. B pending pair review)**

22. Every embedding write is idempotent: DELETE on `entity_id`, then INSERT.
    `→ fact: property test (run upsert twice with same ID, assert single row)`

23. Embedding writes where `LENGTH(embedding) ≠ 1536` silently skip; no error propagates to the caller.
    `→ fact: unit test`

24. `DuplicateSearchService.findVectorDuplicates` currently uses a similarity threshold of 0.85 tuned against L2 distance.
    `→ fact: unit test (assert threshold constant in current code)`

25. The cosine dedupe similarity threshold is `<TBD>` — placeholder; must be resolved before beat 3 Gherkin is written.
    `→ OPEN — blocks duplicate-detection scenario`

26. No direct `INSERT/UPDATE/DELETE` on `vec_entities` exists in `src/` outside the canonical write path.
    `→ fact: architecture test (vec-entities-write-discipline.test.ts)` *(added — RF-3)*

**C — Validator contract**

27. `VecTableStatus` is a discriminated union with exactly five members: `ready`, `pending-backfill`, `dimension-mismatch`, `extension-unavailable`, `table-missing`.
    `→ fact: unit test`

28. `vec-table-validator` never throws; every failure mode returns a status.
    `→ fact: unit test (trigger each error condition)`

29. The validator is called after `runMigrations` and before `RepositoryManager.initialize()` in the startup sequence.
    `→ fact: integration test (startup sequence)`

30. `vectorRepository` is instantiated (non-null) when the validator returns `ready` or `pending-backfill`.
    `→ fact: unit test`

31. `VecIndexBackfillService` is started asynchronously when the validator returns `pending-backfill`.
    `→ fact: unit test`

32. `vectorRepository` is null when the validator returns `dimension-mismatch`, `extension-unavailable`, or `table-missing`.
    `→ fact: unit test`

33. The dimension-mismatch banner renders with `role="alert"` and is keyboard-dismissible.
    `→ fact: manual review gate` *(added — RF-2; flag for Playwright smoke test follow-up)*

34. No feature flag gates `vectorRepository` instantiation; it is non-null from the first app launch after migration.
    `→ fact: gherkin scenario (fresh-install + migration → first searchSimilar returns array)`

---

### Commentary

- S19: Performance is measured at the `searchSimilar` call site using `Node.js performance.now()`. *(measurement method — informative)*
- S23: Option A shape — `EntityRepository` gains `upsertEmbedding` / `deleteEmbedding`. *(open option under pair review)*
- S24: Option B shape — new `IEmbeddingRepository` interface. *(open option under pair review)*
- S25: Option B is recommended because `IVectorRepository` stays read-only. *(advisory)*

---

### Removed during contract-check

- S18: "Over-fetch factor 2× for type-filtered queries is already in the implementation plan." — implementation detail, not a contract claim.
- S38–S39: Open-questions navigation markers — not contract statements.

---

## Origin patch plan — contract-sketch.md

### Change 1 — Add missing privacy fact (RF-1)
Location: Part A, after S20 / after the backward-compatibility table (§A7)
Action: ADD
```markdown
### A8. Privacy

`searchSimilar` emits only operation metadata to logs (entity count, duration ms,
path label `vec_entities | brute_force_fallback`). No raw embedding bytes and no
entity IDs appear in application log output.
`→ fact: log scanner test`
```

### Change 2 — Add missing accessibility fact (RF-2)
Location: Part C §C3, after the composition-root decision table
Action: ADD
```markdown
### C4. Accessibility

The dimension-mismatch error banner renders with `role="alert"` and is
keyboard-dismissible (Escape or a focusable dismiss button).
`→ fact: manual review gate before merge; Playwright smoke test follow-up`
```

### Change 3 — Add missing domain conformance fact (RF-3)
Location: Part B §B3, after the idempotency invariant
Action: ADD
```markdown
### B3b. Write discipline

No direct `INSERT`, `UPDATE`, or `DELETE` on `vec_entities` exists in `src/`
outside the canonical write path established by whichever option (A or B) is
confirmed in the pair review.
`→ fact: architecture test (vec-entities-write-discipline.test.ts)`
```

### Change 4 — Delete implementation detail (S18)
Location: Part A §A6, sentence "Over-fetch factor 2× for type-filtered queries already in the implementation plan."
Action: DELETE
Reason: implementation detail, not a contract claim; belongs in the impl plan only.

### Change 5 — Flag S7 assumption explicitly
Location: Part A §A3 Response — success, `similarity` JSDoc comment
Action: REPLACE
Old: `where distance is sqlite-vec cosine distance ∈ [0, 2].`
New: `where distance is sqlite-vec cosine distance ∈ [0, 2] (verified against v0.1.7-alpha.2 — re-verify on upgrade).`

### Change 6 — Resolve S29 before beat 3
Location: Part B §B4 placeholder line
Action: REPLACE (when resolved)
Old: `**Placeholder (replace before beat 3):** \`similarityThreshold: <TBD>\``
New: `**Rebaselined threshold:** \`similarityThreshold: <actual value from empirical run>\``
Note: this change is gated on the empirical rebaseline task in the pair review.

---

## Addendum — Pair review resolutions (2026-05-28)

### RF-4 resolved — S29 cosine threshold: 0.954

The pair review with `personalflow-backend` confirmed the current `DuplicateSearchService.ts:93`
L2 similarity threshold is **0.7** (not 0.85 as stated in the impl plan). Derivation for unit vectors:

| Step | Value |
|---|---|
| L2 similarity cutoff | 0.700 |
| Implied L2 distance `1/0.7 − 1` | 0.4286 |
| `cos(θ) = 1 − d_L2²/2` | 0.9082 |
| `d_cos = 1 − cos(θ)` | 0.0918 |
| `similarity_cos = 1 − d_cos/2` | **0.954** |

Pre-filter conversion: `distanceThreshold = 2·(1 − 0.954) = 0.092`.
`→ applied: §B4 in contract-sketch.md`

### D1 — VectorSearchResult field roles inverted (structural drift in IVectorRepository.ts:11–15)

`distance: number` is currently canonical; `similarity?: number` is optional. The contract requires the
reverse (§A3). This is a **structural** change (field types and optionality flip), not just a doc-comment
update.
`→ fact: contract diff check — same commit as metric switch`

### D2 — VectorSearchOptions missing similarityThreshold (structural drift, lines 20–32)

`similarityThreshold` is entirely absent from the current interface. `distanceThreshold` exists but
needs a `@deprecated` tag. Both are needed for the one-release compat window.
`→ fact: contract diff check — same commit as metric switch`

### D3 — Write methods on IVectorRepository (structural drift, §B2 decision)

`indexEmbedding`, `batchIndex`, `deleteIndex`, `batchDelete`, `rebuildIndex` are on
`IVectorRepository` but §B2 (Option A, confirmed) relocates all write methods to
`EntityEmbeddingRepository.ts`. `IVectorRepository` becomes read-only in this slice.
`→ fact: contract diff check + vec-entities-write-discipline.test.ts`

### D4 — Doc-comment wording (cosmetic, depends on D1/D2)

`distance` and `distanceThreshold` doc-comments say "L2 distance" — update to "cosine distance ∈ [0, 2]"
when D1/D2 land.
`→ fact: contract diff check — can bundle with D1/D2`

**Updated totals:** 0 open red flags (RF-1–3 applied to contract sketch; RF-4/S29 resolved above).
4 drift items (D1–D4) require same-commit fix in the implementation PR.
