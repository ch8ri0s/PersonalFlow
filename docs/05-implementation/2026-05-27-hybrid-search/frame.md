# Frame — Hybrid Search (RRF + Heading Boost + MMR)

> One slice. One Frame doc. Max one page.
> Written together at the start of beat 1. Not edited mid-slice — if reality
> diverges from the Frame, re-Frame the next slice.

**Tribe:** PersonalFlow _(Personal CRM / Local-first Desktop)_

---

## 1. Outcome

A PersonalFLOW user types a natural-language query (e.g. "recruiter at Stripe") and sees the right entity in the top results, even when neither name match nor semantic match alone would surface it.

## 2. Appetite

3 engineer-days. Re-Frame trigger: day 4 morning. If the integration tests are still red by then, we ship RRF + heading-boost only and defer MMR to a follow-up slice.

## 3. No-gos

Invariants that must hold regardless of feature completeness. Each names the concrete check that enforces it.

- **Accessibility** — *Deferred to consumer-UI slice.* This slice ships IPC + service only, no UI. Enforced by: the next slice (search-bar UI) must inherit `DialogDescription`, `aria-label`, and keyboard-nav requirements from `docs/04-specification/patterns/kg-development-patterns.md` before merge.
- **Privacy / data protection** — Hybrid search runs entirely on local data; no cloud egress, no telemetry on query content. Enforced by: `grep -r "fetch\|http\|api\\.openai" src/services/kg/search/HybridSearchService.ts` returns zero matches; offline-mode integration test passes.
- **Audit trail** — Soft-deleted entities (`is_current = 0`) MUST NOT appear in hybrid results, even if the FTS index hasn't synced. Enforced by: `tests/integration/kg/hybrid-search.test.ts` → "Soft-delete race tolerance" must be green in CI.
- **Domain conformance** — IPC payload uses `snake_case`; renderer-facing preload translates to `camelCase` (CLAUDE.md non-negotiable). Enforced by: IPC contract test (`tests/integration/electron/` snake/camel transform suite) passes; manual spot-check of the `kg:search:hybrid` payload at handler + preload boundaries.
- **Performance / SLO** — `p95(hybridSearch)` ≤ `max(p95(fts), p95(semantic)) + 15ms` on a 10K-entity DB. Enforced by: a perf-bench script under `scripts/` measuring all three p95s after seeding 10K entities; baseline recorded in this slice's follow-up note. Spec §8 criterion 7.
- **Backward compatibility** — Existing `kg:search:fullText` and `kg:search:semantic` channels remain behaviour-identical to pre-slice state. Enforced by: `tests/integration/kg/SearchServiceFacade.test.ts` passes unchanged (no test diffs); IPC channel registration count for `fullText`/`semantic` unchanged in `tests/integration/electron/ipc-contract.test.ts`.
- **Portability (slice-specific)** — This slice introduces no new persistent state. Enforced by: `git diff --stat src/database/migrations/` is empty for this PR.
- **FTS limit-change regression (slice-specific risk)** — The new default `LIMIT 100` on `FullTextSearchService.fullTextSearch` MUST NOT regress any existing caller. Enforced by: all callers of `fullTextSearch(` reviewed across `src/` before merge (cheap grep); existing FTS integration tests pass; new caller request sizes ≤ 100 documented.

## 4. Out of scope

- **No UI surface.** This slice ships service + IPC channel only. No renderer component, no search-input wiring. UI integration is a separate slice with its own a11y no-gos.
- **No `DuplicateSearchService` integration.** MMR diversity for dedup suggestion lists is a follow-up slice (per spec §9 OQ 2).
- **No replacement of `fullTextSearch` / `semanticSearch`.** Both pure-modality channels stay untouched. No "while we're here" consolidation.
- **No new embedding model, no chunk-level retrieval.** Entities remain the unit. `Xenova/all-MiniLM-L6-v2` stays the only embedder (spec §2).
- **No properties-level name-match boost.** Boost applies only to `entity.name`. Boosting `properties.company_name` is deferred (spec §9 OQ 3).

## 5. Open questions

Questions to resolve in beat 2 (Contract). Parked here, not now.

- **IPC parameter surface.** Expose all tunables (`top_k`, `rrf_k`, `heading_boost`, `mmr_lambda`, `candidate_multiplier`) on the renderer-facing API, or hardcode defaults and reveal them only via a future settings UI?
- **Diagnostics access.** Should `hybridSearchRaw()` (unnormalised scores, per spec §3.5) be exposed as a `protected` test-only method on `HybridSearchService`, or never escape the service?
- **Mock embeddings in integration tests.** Deterministic stub vectors (recommended) vs. real Transformers.js inside Vitest. Confirms test-stability strategy before writing the contract.
- **FTS limit default.** The plan defaults `limit=100` when omitted on `fullTextSearch`. Confirm whether existing callers can rely on that cap or whether the default should preserve today's behaviour (no cap on FTS branch; 50-cap on LIKE branch).

---

## Squad

- **Slice owner:** Olivier (`oschaer@gmail.com`)
- **Contract pair (beat 2):** Olivier + `personalflow-backend` agent (already reviewed the source spec on 2026-05-19 and caught five BLOCKER-class gaps — high-precedent reviewer for this subsystem)
- **Reviewer:** `personalflow-backend` agent (async)
- **Date framed:** 2026-05-27

---

## Related artefacts

- **Source spec (reviewed):** [`docs/05-implementation/2026-05-19-hybrid-search-rrf-mmr.md`](../2026-05-19-hybrid-search-rrf-mmr.md)
- **Executable implementation plan:** [`docs/superpowers/plans/2026-05-23-hybrid-search-rrf-mmr.md`](../../superpowers/plans/2026-05-23-hybrid-search-rrf-mmr.md)

> Note: the executable plan was authored *before* this Frame. Treat this Frame as a retroactive lock on no-gos and out-of-scope — the plan's tasks are still authoritative, but the no-go checks here gate merge.

---

> _Exit Frame when:_ outcome agreed, appetite agreed, every no-go has a named check, out-of-scope listed, pair named. Then move to beat 2 (Contract).
