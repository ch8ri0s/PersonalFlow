# Frame — Semantic Search Renderer Wiring

> One slice. One Frame doc. Max one page.
> Written together at the start of beat 1. Not edited mid-slice — if reality
> diverges from the Frame, re-Frame the next slice.

**Tribe:** PersonalFlow _(Personal CRM / Local-first Desktop)_

---

## 1. Outcome

A PersonalFLOW user typing in the **Network page** contact search box sees results ranked by combined lexical + semantic relevance (so "VP eng at Stripe" surfaces a person whose stored title is "Engineering Lead, Stripe" even when no exact word matches), instead of BM25-only results.

## 2. Appetite

**2 engineer-days.** Re-Frame trigger: day 3 morning. The engine and IPC channel are already production-shape (PR #486 + the May 27 hybrid slice); this slice is purely renderer wiring + UX guards. If we overflow, semantic-match badges and skeleton-loading UI ship as a follow-up.

## 3. No-gos

Invariants that must hold regardless of feature completeness. Each names the concrete check that enforces it.

- **Accessibility** — Result list remains keyboard-navigable; result count + "semantic match" affordance announced via `aria-live="polite"`. Enforced by: axe-core check on `pages/Network/*` in the renderer test suite, plus an e2e test asserting `aria-live` region updates after a hybrid query.
- **Privacy / data protection** — Query strings MUST NOT appear in `logger.info/debug/error` calls; only `{ queryLength, resultCount, durationMs }` metadata. Enforced by: log-scanner test against `useNetworkSearch` / `useCommandPaletteLogic` / `useSemanticSearch` consumers — regex `/logger\.(info|debug|error|warn)\([^)]*query[^L]/` returns zero matches.
- **Audit trail** — Read-only search; no state mutation. Enforced by: assertion in the new hybrid-wiring integration test that no `kg:change` events are emitted during a search round-trip (consistent with existing `fullText` callers).
- **Domain conformance** — IPC payload stays `snake_case` over the wire (`entity_types`, `top_k`, etc.) while the renderer hook exposes `camelCase` (CLAUDE.md non-negotiable). Enforced by: existing IPC snake/camel contract test (`tests/integration/electron/ipc-contract.test.ts`) passes unchanged + new test that the renderer hook accepts `entityTypes` and the preload transforms it.
- **Performance / SLO** — On a 10K-entity DB, `p95(renderer perceived hybrid search latency)` ≤ 250 ms (engine p95 + IPC + React reconcile). Enforced by: vitest performance gate using the existing 10K-entity fixture from the May 27 hybrid slice; baseline + this slice's measurement recorded as a follow-up note. **Fallback gate:** if `searchClient.hybrid` rejects or times out (> 500 ms), the hook falls back to `searchClient.fullText` and surfaces a "lexical results only" affordance — covered by a dedicated test.
- **Backward compatibility** — `kg:search:fullText` consumers (Notes wiki-link, EntityOperationRouter, Network bootstrap, Command Palette primary BM25 pass) keep working bit-for-bit. Enforced by: `git diff` on `src/renderer/src/components/Notes/wikiLinkSuggestion.ts`, `EntityOperationRouter.ts`, `bootstrapHelper.ts`, `useCommandPaletteLogic.ts` (primary BM25 line) is empty for those specific lines; their tests pass unchanged.
- **Portability (slice-specific)** — No new persistent state, no migrations. Enforced by: `git diff --stat src/database/migrations/` is empty for this PR.
- **Dead-code retirement (slice-specific)** — Either delete `src/renderer/src/hooks/domain/useSemanticSearch.ts` (currently imported only by its own test) OR re-wire it as the canonical hook that Network page uses. No third option (leaving it dead). Enforced by: post-merge grep `useSemanticSearch` returns ≥ 1 non-test import OR the file no longer exists.

## 4. Out of scope

- **No new embedding model, no re-backfill.** The existing `Xenova/all-MiniLM-L6-v2` corpus is the input. Entities without embeddings still surface via the BM25 lane of hybrid (engine handles gracefully).
- **No RRF / MMR / heading-boost tuning.** Defaults from the May 27 slice stand. Tunables stay backend-only.
- **No new search UI surface or visual redesign.** Same input box, same result row component. Only a small "semantic match" badge on rows where `matchType === 'semantic'` is in scope; everything else (filter chips, sort menu, faceting) is out.
- **No replacement of `fullText` elsewhere.** Notes wiki-link, EntityOperationRouter, bootstrap stay on `fullText`. Only the Network page primary search and the Command Palette ⌘K fallback path migrate.
- **No telemetry / analytics on which lane (BM25 vs semantic) won a result.** Future Sonar / PostHog instrumentation is its own slice.

## 5. Open questions

Questions to resolve in beat 2 (Contract). Parked here, not now.

- **`hybrid` return shape vs `fullText`.** Does the existing renderer result-row component render the hybrid envelope (`{ entity, score, matchType, lane }`) correctly, or do we need a renderer-side adapter? Need to read the IPC schema + the result component.
- **Cold-cache UX.** First hybrid query after app start includes Transformers.js model load (~600 ms on warm disk). Skeleton vs spinner vs "lexical first, semantic when ready"? Lock UX in beat 2.
- **Feature flag.** Settings-table toggle (so a user can fall back to BM25-only if hybrid feels slow on their machine) or hardcoded rollout? Default ON either way.
- **`useSemanticSearch` fate.** Delete (zero callers besides its test) or rename to `useHybridSearch` and adopt as the Network page hook? Affects ~250 LOC + its test file.
- **Command Palette behaviour.** Today: BM25 primary, semantic fallback on empty results. After this slice: keep that pattern, OR also switch primary to hybrid? Lean toward keeping the fallback pattern (⌘K is latency-sensitive), but confirm in beat 2.

---

## Squad

- **Slice owner:** Olivier (`oschaer@gmail.com`)
- **Contract pair (beat 2):** Olivier + `personalflow-frontend` agent (camelCase IPC boundaries are this agent's wheelhouse; balances the May 27 slice which paired with `personalflow-backend`)
- **Reviewer:** `personalflow-frontend` agent (async)
- **Date framed:** 2026-06-01

---

## Related artefacts

- **Engine slice (merged):** [`docs/05-implementation/2026-05-27-hybrid-search/frame.md`](../2026-05-27-hybrid-search/frame.md) — explicitly out-of-scoped UI; this slice closes that loop.
- **Engine spec:** [`docs/05-implementation/2026-05-19-hybrid-search-rrf-mmr.md`](../2026-05-19-hybrid-search-rrf-mmr.md)
- **Audit findings (2026-06-01):** `searchClient.hybrid()` has zero renderer callers; `useSemanticSearch` hook is dead code (imported only by its own test); `kg:search:semantic` only fires from Command Palette empty-result fallback.

---

> _Exit Frame when:_ outcome agreed, appetite agreed, every no-go has a named check, out-of-scope listed, pair named. Then move to beat 2 (Contract).
