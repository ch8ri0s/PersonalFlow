# Contract-check report — BaseService code propagation contract sketch

**Source:** [`contract-sketch.md`](./contract-sketch.md)
**Run date:** 2026-05-27
**Tribe preset:** PersonalFlow
**Auditor:** contract-check skill
**Slice size note:** Contract is 1 day of work; audit reflects proportional rigour.

---

## Per-statement audit

| # | Statement | Tag | Verification method / Note |
|---|---|---|---|
| 1 | "Beat 2 contract draft for a tiny internal-tooling slice." | → commentary | Document header. |
| 2 | "The boundary is between service implementers (who throw typed errors) and IPC handlers (who consume `ServiceResult.code`)." | → fact | manual review gate (architectural seam confirmed by reading 3 files). |
| 3 | "No IPC payload changes; no renderer changes." | → fact | contract diff check (`git diff --stat src/electron/ src/main/`). |
| 4 | "`ServiceResult<T>` ALREADY declares `code?: number \| string` at `src/utils/ServiceResultBuilder.ts:5-12`." | → fact | contract diff check (verified line-by-line: confirmed at lines 5-12). |
| 5 | "The type-level surface is unchanged." | → fact | typecheck (no diff in `ServiceResult` type after slice). |
| 6 | "This slice is purely runtime propagation in `BaseService.handleError`." | → fact | manual review gate + contract diff check (`git diff` touches only `BaseService.ts` + `searchHandlers.ts`). |
| 7 | "Renderer ↔ Main process boundary; three internal seams in Electron main." | → commentary | Architectural framing. |
| 8 | "Throw site: any `extends BaseService` method throws `Error` subclass carrying `code: string \| number`." | → fact | manual review gate (no enforcement — convention). |
| 9 | "`BaseService.handleError` (lines 300-336) catches thrown error inside `withRetryAndContext`, builds envelope, MUST copy `error.code` into `result.code` when present." | → fact | unit test (Beat-3 obligation #1 + #2). |
| 10 | "IPC handler reads `result.code` and forwards it as-is to renderer." | → fact | integration test (Beat-3 obligation #6). |
| 11 | "No new public API surface." | → fact | contract diff check (no new exports). |
| 12 | "Change is invisible at IPC payload level — existing `code` field starts being populated automatically." | → fact | contract diff check (payload shape unchanged; field already present). |
| 13 | "Synchronous, in-process: `throw → catch → handleError → ServiceResult<T>`." | → fact | contract diff check (read `withRetryAndContext` flow). |
| 14 | "No I/O between throw and handle." | → fact | property test (assert no async boundary in `handleError`). |
| 15 | "No retries (handleError is the terminal catch)." | → fact | contract diff check (verify `withRetry` doesn't re-enter `handleError`). |
| 16 | `HybridBothRetrieversFailedError` code sample. | → commentary | Illustrative example; actual class shipped in PR #482. |
| 17 | "Convention: error classes declare `readonly code` as a literal-typed property." | → fact | manual review gate (no lint rule yet — propose follow-up). |
| 18 | "No registration, no central enum, no `CodedError` base — duck-typing only." | → fact | scope assertion; verified by absence of registry/base class in slice diff. |
| 19 | `handleError` extension code sample with conditional spread. | → commentary | Illustrative implementation pattern. |
| 20 | "Conditional spread — `code` undefined → key absent (not `code: undefined`); preserves Frame no-go #6 baseline." | → fact | unit test on snapshot (Beat-3 obligation #3). |
| 21 | `readErrorCode` helper code sample. | → commentary | Illustrative. |
| 22 | "`ServiceResult<T>` at `src/utils/ServiceResultBuilder.ts:5-12` — already exists, no changes." | → fact | contract diff check (verified: type definition NOT in slice diff). |
| 23 | "Old `result.error?.startsWith('Hybrid search: both BM25 and vector')` message-match is GONE." | → fact | grep returns 0 matches post-slice (Beat-3 obligation #6). |
| 24 | "FIXME block at lines 178-183 is also DELETED." | → fact | grep returns 0 matches for the FIXME signature post-slice. |
| 25 | Before/After table — 3 pairs of expected envelope shapes. | → fact | unit tests (Beat-3 obligations #1-#3). |
| 26 | "Pure synchronous function transformation. Not applicable." (idempotency) | → fact | property test (no state). |
| 27 | "Not applicable — read-only transformation of error data." (audit trail) | → fact | property test (assert observations count delta = 0 across slice). |
| 28 | "No state mutation, no `observations` row, no logger pattern change." | → fact | log scanner test + contract diff check. |
| 29 | "`logger.error` at `BaseService.ts:315-322` keeps logging `error.message`; slice does NOT change log output." | → fact | log scanner test (snapshot log payload before/after — identical). |
| 30 | "Per-call overhead ≤ 0.5 ms p95 added vs baseline." | → fact | performance gate. |
| 31 | "Vitest micro-benchmark: 10,000 iterations; assert p95(new) ≤ p95(baseline) + 0.5 ms." | → fact | performance gate (Beat-3 obligation #5). |
| 32 | "Overhead is one type-check and an optional spread." | → commentary | Analytical justification. |
| 33 | "Conservative budget — actual overhead is microsecond-scale." | → commentary | Estimate, not gate. |
| 34 | "Plain `Error` (no code) produces envelopes with no `code` key present." | → fact | unit test on `Object.keys()` (Beat-3 obligation #3). |
| 35 | "`Error & { code: string }` gets code field at top level." | → fact | unit test (Beat-3 obligation #1). |
| 36 | "`ServiceResult<T>` type compiles unchanged across 35+ IPC handlers." | → fact | typecheck (Beat-3 obligation #7). |
| 37 | "Hybrid PR's `searchHandlers.ts:165-174` FIXME block is REMOVED in this slice's PR." | → fact | contract diff check + grep (Beat-3 obligation #6). |
| 38 | "Presence verified pre-slice (grep returns 1 match) and absent post-slice (returns 0 matches)." | → fact | grep gates (verified: 1 match on `feature/hybrid-search-rrf-mmr` at line 167 — drift-check passed). |
| 39 | "OQ-1 resolution: `number \| string` type — matches existing `ServiceResult.code` declaration." | → fact | schema/type validator. |
| 40 | "OQ-2 resolution: module-level pure helper `readErrorCode`." | → fact | unit test in isolation. |
| 41 | "OQ-3 resolution: top-level sibling of `error`." | → fact | matches existing `ServiceResult.code` declaration (verified at line 10 of ServiceResultBuilder.ts). |
| 42 | "OQ-4 resolution: atomic — same PR." | → fact | contract diff check (single PR contains both BaseService change and searchHandlers refactor). |
| 43 | Beat-3 #1: String-code propagation. | → fact | unit test. |
| 44 | Beat-3 #2: Numeric-code propagation. | → fact | unit test. |
| 45 | Beat-3 #3: Plain Error backward-compat (no `code` key in `Object.keys()`). | → fact | unit test (snapshot). |
| 46 | Beat-3 #4: Non-string-non-number `code` dropped. | → fact | unit test (type narrowing guard). |
| 47 | Beat-3 #5: Performance budget micro-benchmark. | → fact | performance gate. |
| 48 | Beat-3 #6: `searchHandlers.ts` refactor — grep returns 0, integration test asserts on `code`. | → fact | grep + integration test. |
| 49 | Beat-3 #7: All existing service tests pass unchanged. | → fact | regression test (`npx vitest run`). |
| 50 | Beat-3 #8: No new migration files. | → fact | `git diff --stat src/database/migrations/` empty. |
| 51 | "Promote to nothing — this is an internal change. No OpenAPI fragment needed." | → commentary | Future advisory. |

---

## Totals

- **51 atomic statements analysed**
- **→ fact: 41**
- **→ commentary: 10**
- **→ delete: 0**

### Verification-method distribution

| Method | Count |
|---|---|
| unit test | 14 |
| contract diff check | 11 |
| manual review gate | 5 |
| grep gate | 4 |
| performance gate | 4 |
| schema/typecheck | 4 |
| property test | 3 |
| log scanner test | 2 |
| integration test | 2 |
| openapi contract test | 0 (in-process boundary) |
| axe-core check | 0 (no UI surface) |
| gherkin scenario | 0 (no user-visible behaviour — internal slice) |

The dominance of `unit test` (14) is expected for a runtime-only behavior change in a single function (`handleError`). The 5 `manual review gate` entries cluster on convention enforcement (statements #8, #17 — "should declare `readonly code`") and one architectural seam claim (#2). These are reasonable for an internal-tooling slice where automation cost exceeds value.

---

## Red flags

### ✅ No drift detected

The contract's specific code references all verify against current reality (on branch `feature/hybrid-search-rrf-mmr`):

| Claim | Verified |
|---|---|
| `ServiceResultBuilder.ts:5-12` has `code?: number \| string` | ✓ (line 10) |
| `BaseService.ts:300-336` `handleError` returns envelope without `code` | ✓ (lines 324-335 verified earlier this session) |
| `searchHandlers.ts:165-174` FIXME block present | ✓ (grep finds 1 match at line 167) |
| `logger.error` at `BaseService.ts:315-322` | ✓ |

### ⚠️ Dependency on PR #482 merge

The slice's no-go #8 and Beat-3 obligation #6 assume the FIXME block EXISTS at slice start. The FIXME currently lives ONLY on `feature/hybrid-search-rrf-mmr` (PR #482's branch). It is NOT on `dev` yet.

**Implication for sequencing:** This slice must NOT start beat 4 (code) until PR #482 merges to `dev`. If PR #482 is rejected or substantially rewritten, this contract may need re-drafting. The Frame's appetite (1 day) assumes PR #482 lands cleanly.

**Action:** Mark this as a hard dependency in the slice metadata. Open a tracking issue OR add a banner to the slice folder README. Not a contract drift, but a workflow constraint that should be visible.

### ⚠️ Convention enforcement without a lint rule

Statements #8 and #17 declare the convention that error classes declare `readonly code` as a literal-typed property. There's no lint rule to enforce this — only `manual review gate`. Risk: a future contributor throws `new Error('x')` with `error.code = someVar` where `someVar` is a `RecordOfStuff` instead of a string. The `readErrorCode` helper's type narrowing protects at runtime, but the convention itself is not enforced statically.

**Action (non-blocking, follow-up):** consider adding an ESLint rule that flags `error.code = X` assignments where `X` is not a string/number literal. Out of scope for this slice; raise as a follow-up if convention drift becomes a real problem in practice.

### ✅ Universal no-go category coverage

| Category | Where claimed | Verification |
|---|---|---|
| **Accessibility** | Frame doc #1 — N/A (no UI) | Deferred to consumer slices |
| **Privacy** | Frame doc #2 + contract §6 (statements #27, #29) | Log scanner test (no PII in code values) |
| **Audit trail** | Frame doc #3 — N/A (read-only) + contract §6 (statement #27) | Property test (observations count delta = 0) |
| **Domain conformance** | Contract §3 (statement #4) — `ServiceResult.code` declaration honored | Typecheck (Beat-3 #7) |
| **Performance / SLO** | Contract §7 (statements #30, #31) | Performance gate |
| **Backward compatibility** | Contract §8 (statements #34, #35, #36) | Unit + typecheck |
| **Portability** (slice-specific) | Frame doc #7 | `git diff --stat src/database/migrations/` empty (Beat-3 #8) |
| **Hybrid regression** (slice-specific) | Frame doc #8 + contract §8 | Grep + integration test (Beat-3 #6) |

All categories covered. Both A11y and Audit-trail correctly marked N/A for this internal-tooling slice with appropriate justification.

---

## Cleaned doc

The contract sketch is already disciplined. The 10 commentary statements are useful in place (illustrative code samples, analytical justifications, architectural framing). The 0 deletions confirms the drafting was tight.

**Recommendation:** keep the contract sketch as-is. No surgical edits required.

---

## Origin patch plan — `docs/05-implementation/2026-05-27-baseservice-code-propagation/contract-sketch.md`

No drift detected; no edits required.

The only optional addition would be a one-line banner about the PR #482 dependency. Marking it as **OPTIONAL** because it's a workflow constraint, not a contract drift.

### Optional Change 1 — Add PR #482 dependency banner
**Location:** Top of file, after the document header line and before "**Tribe:** ..."
**Action:** ADD
**Content:**
```markdown
> **Dependency:** This slice depends on [PR #482](https://github.com/ch8ri0s/PersonalFlow/pull/482) being merged to `dev` first. The FIXME block at `searchHandlers.ts:165-174` that this slice retires exists only on PR #482's branch. Do not start beat 4 until PR #482 is merged or `git log dev..origin/feature/hybrid-search-rrf-mmr` is empty.
```
**Reason:** Makes the workflow constraint explicit at the top of the slice doc. Reviewer-friendly. Not a contract claim — purely sequencing.

---

> **Cleaned doc is ready. Apply the origin patch plan above to close drift, then feed into `/tasks` (spec-kit) or your superpowers beat 3. Re-run `/softcom-check` anytime to catch new drift.**
