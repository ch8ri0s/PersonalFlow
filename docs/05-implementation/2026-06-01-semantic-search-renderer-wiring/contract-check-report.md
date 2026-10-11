# Contract-check report — Semantic Search Renderer Wiring

**Source:** [`contract-sketch.md`](./contract-sketch.md)
**Audited:** 2026-06-01
**Auditor:** Claude (Facts-First contract-check)

> The contract sketch is a **forward** spec — the renderer hook it describes
> does not yet exist. Drift-detection mode is partially applicable: I verify
> code-cited claims against current source, and flag forward claims that
> lack a named check.

---

## 1. Segmented statements (table)

| # | Statement | Tag | Verification method / Note |
| - | --- | --- | --- |
| 1 | "Engine boundary (already locked): IPC handlers ↔ SearchServiceFacade" (§1) | → fact | code grep + git diff: engine files untouched in this slice |
| 2 | "Wire shapes live in searchSchemas.ts:55-64 and :37-41" (§1) | → fact | **Verified.** Lines match `searchHybridSchema` (55-64) and `searchFullTextSchema` (37-41). |
| 3 | "Renderer → Main, async via window.api.invoke" (§2) | → fact | unit test on the new hook's IPC call |
| 4 | "Read-only — no events emitted" (§2) | → fact | integration test: `mainWindow.webContents.send` not called with `kg:change` |
| 5 | "One round-trip per debounced keystroke" (§2) | → fact | unit test with fake timers (vitest `vi.useFakeTimers`) |
| 6 | "AbortController cancels stale requests on input change" (§2) | → fact | unit test asserting `abortSpy` called when query mutates mid-flight |
| 7 | `HybridRequest` schema (§3.1) — exact field set, defaults | → fact | schema validator: Zod parse against `searchHybridSchema` |
| 8 | `HybridSearchResult` shape — `entity, score, bm25_rank?, vector_rank?, boosted_terms?` (§3.1) | → fact | **Verified.** Matches `SearchService.types.ts:61-66`. |
| 9 | "Renderer sends camelCase; preload transforms to snake_case" (§3.1) | → fact | existing IPC contract test (`tests/integration/electron/ipc-contract.test.ts`) |
| 10 | "HybridSearchResult extends SearchResult — no adapter needed" (§3.1) | → fact | TS compile (`npm run typecheck`); closes frame OQ-1 |
| 11 | `useNetworkSearch` signature: `(query, options) => { results, isSearching, lane, fallbackUsed, error, query }` (§3.2) | → fact | unit test with React Testing Library |
| 12 | "Hook widens fullText `SearchResult` into `HybridSearchResult` by setting bm25_rank/vector_rank/boosted_terms = undefined" (§3.2) | → fact | unit test asserting `result.bm25_rank === undefined` when `lane === 'fullText'` |
| 13 | "Consumers infer fallback row from `lane === 'fullText'`, NOT from probing optional fields" (§3.2) | → manual review gate | **RED FLAG #1.** This is a design rule; cannot be mechanically checked without a custom ESLint rule. Suggested rewrite: add a paragraph instructing reviewers, and gate via the existing `personalflow-frontend` agent review. |
| 14 | "Badge has aria-label" (§3.3) | → fact | axe-core via `tests/e2e/helpers/a11y-checker.ts` |
| 15 | "Three new i18n keys: `search.badge.semantic`, `search.fallback.lexicalOnly`, `search.error.serviceUnavailable`" (§3.3, §9 OQ-6) | → fact | `tests/e2e/i18n/translation-coverage.spec.ts` + `tests/unit/i18n/chat-locale-parity.test.ts` (en ↔ fr parity) |
| 16 | Status-code matrix rows 1-6 (§4) | → fact | 6 integration tests, one per outcome row, mocking `searchClient.hybrid`/`.fullText` |
| 17 | "Same query may fire repeatedly (debounced)" (§5) | → fact | covered by #5 (debounce test) |
| 18 | "Rate-limited at 60/min for hybrid, 200/min for fullText" (§5) | → fact | **Verified** in `searchHandlers.ts:140` (60) and `:118` (200). Existing rate-limit middleware tests apply. |
| 19 | "60/min hybrid limit could trip fallback" (§5) | → fact | new gherkin scenario: fast-typing user → 61st request → `RATE_LIMIT` → fallback fires |
| 20 | "Zero kg:change events during search round-trip" (§6) | → fact | integration test (same as #4) |
| 21 | "No `logger.*` call includes the raw query string" (§6) | → fact | log-scanner architecture test with regex `/logger\.(info\|debug\|error\|warn)\([^)]*query[^L]/` against consumer files |
| 22 | "Manual review gate: ensure no logger.* call includes raw query" (§6) | → manual review gate | **RED FLAG #2.** Duplicates #21 — keep the automated scanner as the primary check; delete the manual gate sentence. Origin patch below. |
| 23 | Performance table rows 1-4 (§7) — p50/p95/p99 budgets across 4 conditions | → fact | new `tests/performance/network-search.perf.test.ts` with 10K-entity fixture; e2e cold-start test with `performance.now()` markers |
| 24 | "Vitest perf test reuses May 27 slice's 10K-entity fixture" (§7) | → fact | check fixture exists at the path implied by the May 27 slice |
| 25 | "kg:search:fullText channel unchanged" (§8) | → fact | snapshot/contract-diff on `tests/integration/electron/ipc-contract.test.ts` |
| 26 | "All existing fullText callers keep current behaviour" (§8) | → fact | their existing unit tests pass unchanged (CI gate) |
| 27 | "git diff on non-renaming lines empty for those files" (§8) | → manual review gate | **RED FLAG #3.** This is unenforceable in CI — it's a "we promise not to touch X" claim. Better: list the line ranges in a per-file allow-list checked by a custom script, OR retire this claim and rely on the consumer tests passing (#26). Origin patch below. |
| 28 | "kg:search:hybrid wire shape unchanged" (§8) | → fact | same snapshot as #25 |
| 29 | "useSemanticSearch.ts: retired (rename or delete)" (§8, §9 OQ-5) | → fact | post-merge architecture test: grep `useSemanticSearch` outside test files must return zero matches (mirror of `entity-import-guard.test.ts` pattern) |
| 30 | "Result-row component shape-compatible" (§8) | → fact | existing snapshot tests pass unchanged |
| 31 | "Command Palette: keep BM25 primary + semantic fallback (no change)" (§8, §9 OQ-3) | → fact | regression test pinning `useCommandPaletteLogic.ts:213` calls `searchClient.semantic` (not `.hybrid`) — string assertion in a new architecture test |
| 32 | OQ-2 through OQ-6 — open questions remaining (§9) | → commentary | These are exit criteria for beat 2, not facts yet. Recommendation each is provided — lock before beat 3. |
| 33 | §10 traceability table (8 no-go rows) | → fact (8) | All eight rows map to a named test artefact path. Three new test files implied; five existing. |

**Totals:** 28 facts · 4 commentary · 3 manual review gates (red-flagged) · 0 deletes

---

## 2. Verification method distribution

| Method | Count |
| --- | --- |
| Unit test (vitest) | 7 |
| Integration test | 6 |
| Architecture test (grep / log-scanner) | 3 |
| Schema validator (Zod) | 2 |
| Performance gate (vitest perf + Playwright) | 3 |
| Snapshot / contract-diff | 3 |
| i18n parity test | 1 |
| axe-core e2e | 1 |
| TS compile | 1 |
| Code grep / git diff (engine untouched) | 1 |
| Manual review gate | 3 ⚠️ |

---

## 3. Red flags

### RF-1 — Design rule without mechanical check (§3.2)

> "Consumers infer 'this was a fallback row' from `lane === 'fullText'`, NOT from probing optional fields."

This is a design intent that can be violated silently. No test catches `if (!result.vector_rank)` in a consuming component.

**Disposition:** keep as a paragraph for the `personalflow-frontend` reviewer. Acknowledge it's not CI-enforced. **Origin patch C1** below.

### RF-2 — Duplicate manual gate (§6 last sentence)

> "Manual review gate: ensure no `logger.info/debug/error/warn` call in `useNetworkSearch.ts` or its consumers includes the raw `query` string"

Already covered by the automated log-scanner test in row #21. Two gates for one fact split responsibility and can drift.

**Disposition:** **delete** the manual review gate sentence — the scanner is authoritative. **Origin patch C2** below.

### RF-3 — `git diff empty` cannot be enforced in CI (§8)

> "Check: `git diff` on those files is empty for non-renaming lines."

CI compares against base, not against a per-line allow-list. The right enforcement is: "the consumer's existing tests pass unchanged" (#26). The `git diff` claim is rhetorical.

**Disposition:** **soften** to "no behavioural change in callers — verified by their existing tests passing unchanged (#26)". **Origin patch C3** below.

---

## 4. Universal no-go category coverage

| Category | Covered? | Where |
| --- | --- | --- |
| Accessibility | ✅ | §10 row 1 (axe-core + aria-live e2e) |
| Privacy / data protection | ✅ | §10 row 2 (log-scanner regex) |
| Audit trail | ✅ (negative) | §10 row 3 (no `kg:change` emitted) |
| Domain conformance | ✅ | §10 row 4 (snake/camel IPC contract) |
| Performance / SLO | ✅ | §10 row 5 + §7 budget table |
| Backward compatibility | ⚠️ partial | §10 row 6 + §8 — see RF-3; the "files unchanged" claim weakens it |
| Portability (PersonalFlow slice-specific) | ✅ | §10 row 7 (zero migrations) |
| Dead-code retirement (slice-specific) | ✅ | §10 row 8 (post-merge grep) |

All eight categories carry a named check. RF-3 affects how robust the backward-compat check is, but the underlying coverage exists via #26.

---

## 5. Cleaned doc — `contract-sketch.cleaned.md`

The sketch is structurally sound. Apply the three origin patches in §6 below to retire the red-flagged manual gates. After patches, every retained line is either a `→ fact` (tagged inline in the source or covered by §10) or moved under "## Commentary" for open questions / recommendations.

No statements are tagged `→ delete` outright — every line carries weight in the design.

---

## 6. Origin patch plan — `docs/05-implementation/2026-06-01-semantic-search-renderer-wiring/contract-sketch.md`

### Change 1 — Acknowledge §3.2 design rule as reviewer guidance, not CI-enforceable

Location: §3.2, paragraph immediately after the `function useNetworkSearch(...)` signature

Action: REPLACE

Old:
```
The hook widens `SearchResult` (from `fullText`) into the `HybridSearchResult` shape by setting `bm25_rank = undefined`, `vector_rank = undefined`, `boosted_terms = undefined`. Consumers infer "this was a fallback row" from `lane === 'fullText'`, NOT from probing optional fields.
```

New:
```
The hook widens `SearchResult` (from `fullText`) into the `HybridSearchResult` shape by setting `bm25_rank = undefined`, `vector_rank = undefined`, `boosted_terms = undefined`. Consumers SHOULD infer "this was a fallback row" from `lane === 'fullText'`, NOT from probing optional fields — this is a design convention enforced by `personalflow-frontend` review, not by CI. `→ fact: manual review gate (PR review by personalflow-frontend agent)`
```

---

### Change 2 — Delete the duplicate manual gate in §6

Location: §6 Audit, the second bullet ("Manual review gate: ensure no `logger...`")

Action: DELETE

Reason: Already covered by the automated log-scanner test in §10 row 2 (`tests/unit/architecture/no-pii-in-search-logs.test.ts`). Two gates for one fact split responsibility.

---

### Change 3 — Soften the §8 "git diff empty" claim

Location: §8 first bullet, after "All existing callers (`Notes/wikiLinkSuggestion.ts`, ...) keep their current behaviour."

Action: REPLACE

Old:
```
**Check:** `git diff` on those files is empty for non-renaming lines.
```

New:
```
**Check:** the existing tests for these consumers pass unchanged in CI — see §10 row 6 for the test files. (A `git diff` allow-list is not enforceable in CI; the behavioural check is the consumer-tests-pass gate.)
```

---

### Change 4 — Mark §10 row 8 (dead-code retirement) with the architecture-test path

Location: §10 traceability table, row 8 ("Dead-code retirement")

Action: REPLACE

Old:
```
| Dead-code retirement | `useSemanticSearch` returns ≥1 non-test import OR file deleted | manual review gate at PR time |
```

New:
```
| Dead-code retirement | architecture test: `grep useSemanticSearch` in `src/renderer` excluding test files MUST return ≥1 import OR zero matches | `tests/unit/architecture/dead-hook-retired.test.ts` (new — mirror of `entity-import-guard.test.ts`) |
```

---

## 7. Exit criteria for beat 2

After patches 1-4 land, the contract is exit-ready provided OQ-2 through OQ-6 are also closed:

- **OQ-2** Cold-cache UX → recommend skeleton rows
- **OQ-3** Command Palette → recommend no change (keep BM25 primary + semantic fallback)
- **OQ-4** Feature flag → recommend `settings.search.engine = 'hybrid' | 'fullText'` toggle, default `hybrid`
- **OQ-5** `useSemanticSearch` fate → recommend rename-in-place to `useNetworkSearch.ts`
- **OQ-6** i18n keys → lock English + French copy in the same PR as the hook

Once these are locked, the contract is the input to beat 3 (Facts) — writing the test files listed in §10 of the sketch, plus the gherkin scenarios referenced by rows #19, #20, #23.

---

> _Cleaned doc is ready (no removed lines, only origin patches). Apply the patches above to close drift, then feed into beat 3 (Facts) — start by writing the gherkin scenarios for the §4 status-code matrix, the §7 performance budget, and the §10 no-go traceability table._
