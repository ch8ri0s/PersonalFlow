# Frame — BaseService Error Code Propagation

> One slice. One Frame doc. Max one page.
> Written together at the start of beat 1. Not edited mid-slice — if reality diverges from the Frame, re-Frame the next slice.

**Tribe:** PersonalFlow _(Personal CRM / Local-first Desktop)_

---

## 1. Outcome

A PersonalFlow developer who throws a typed error from any service method (e.g. `HybridBothRetrieversFailedError extends Error { code = 'BOTH_RETRIEVERS_FAILED' }`) gets the `code` field round-tripped through `withRetryAndContext` and surfaced in the `ServiceResult.error` envelope at the IPC boundary — no stringly-typed message-matching required.

## 2. Appetite

1 engineer-day. Re-Frame trigger: end of day 1 if either the `BaseService` change or the cross-codebase audit takes longer than expected.

## 3. No-gos

Invariants that must hold regardless of feature completeness. Each names the concrete check that enforces it.

- **Accessibility** — *N/A this slice.* No UI surface; no consumer slice inherits anything new. Enforced by: marked deferred.
- **Privacy / data protection** — The new `code` field MUST be string-only — no PII or query content leaks via the code. Enforced by: grep all callers of `throw new Error(...)` with `code` property AFTER the slice lands; verify codes are stable enums (`BOTH_RETRIEVERS_FAILED`, `RATE_LIMITED`, etc.), never user input or query strings.
- **Audit trail** — *N/A this slice.* Pure type/return-shape change, no state mutation. Enforced by: marked deferred.
- **Domain conformance** — `ServiceResult<T>` envelope shape MUST remain backward-compatible: `code` is an optional field; every existing consumer reading `.error` (string) keeps working unchanged. Enforced by: TypeScript compilation of all 35+ IPC handler files passes unchanged. `code?: string` only — never required.
- **Performance / SLO** — The new code-extraction logic in `handleError` MUST add ≤ 0.5 ms per error path. Enforced by: micro-benchmark of 10,000 `handleError(new Error())` iterations before vs after; p95 delta < 0.5 ms.
- **Backward compatibility** — Existing services that throw plain `Error` (no `code` field) MUST produce byte-identical `ServiceResult` envelopes pre- and post-slice. Enforced by: test asserts a service throwing `new Error('xyz')` produces a `ServiceResult` with no `code` key present (not `code: undefined` — *absent*); diff resulting envelope against a recorded baseline.
- **Portability (slice-specific)** — No new persistent state. Enforced by: `git diff --stat src/database/migrations/` empty.
- **Hybrid search regression (slice-specific)** — When this slice lands, the brittle message-match in `searchHandlers.ts:165-174` MUST be removed AND the hybrid integration tests (`Soft-delete race tolerance`, `Both retrievers down`) still pass. Enforced by: refactor `searchHandlers.ts` to use `result.code === 'BOTH_RETRIEVERS_FAILED'` directly; re-run `tests/integration/kg/hybrid-search.test.ts` (3/3 PASS); add a NEW assertion to `Both retrievers down` verifying the code propagates end-to-end (currently asserted via message-match; this slice tightens to code-match).

## 4. Out of scope

- **No retrofit of existing services.** This slice only EXTENDS `BaseService.handleError` to propagate `code` from typed errors that already carry it. We do NOT sweep 20+ services adding typed error classes. Migration is opportunistic, per-slice.
- **No `RequestContext` payload changes.** `code` is added to `ServiceResult`, not request context or correlation metadata. Observability emissions stay unchanged.
- **No IPC factory rate-limit response refactor.** The factory's separate `code: 'RATE_LIMITED'` / `'SERVICE_UNAVAILABLE'` paths in `ipcHandlerFactory.ts:194-218` already work and are not on the same code path as `handleError`. They stay.
- **No `Error.cause` chaining.** Standard ES2022 `Error.cause` is not part of this slice. We propagate `code` only.
- **No renderer-side error-code library.** Renderer gets `code` string and can branch on it, but no renderer-side enum/lookup utility ships this slice.

## 5. Open questions

Questions to resolve in beat 2 (Contract). Parked here, not now.

- **OQ-1: Code field type.** `code?: string` (lenient — any string) vs `code?: ServiceErrorCode` (centrally-maintained string-literal union)? Lean: lenient with `as const` convention at the throw site, no central registry.
- **OQ-2: `code` extraction predicate.** Direct read `(error as { code?: string }).code` vs type-guard `hasErrorCode(e): e is { code: string }`? Style-only decision.
- **OQ-3: Placement in envelope.** `code` as a top-level sibling of `error` (matches hybrid contract-sketch §3) vs nested in `metadata`. Lean: top-level sibling for consistency.
- **OQ-4: Migration of the hybrid handler.** Refactor `searchHandlers.ts:165-174` in THIS slice's PR (atomic) or as a follow-up (sequential)? Lean: atomic — same PR — so the `Both retrievers down` regression test always asserts on `code`, never on message text.

---

## Squad

- **Slice owner:** Olivier (`oschaer@gmail.com`)
- **Contract pair (beat 2):** Olivier + `personalflow-backend` agent (primary) + `architect-review` agent (focused 30-min pass on the type-shape change for the backward-compat no-go)
- **Reviewer:** `personalflow-backend` agent (async)
- **Date framed:** 2026-05-27

---

## Related artefacts

- **Predecessor slice (parent debt):** [`docs/05-implementation/2026-05-27-hybrid-search/`](../2026-05-27-hybrid-search/) — surfaces the FIXME this slice retires.
- **Specific FIXME being retired:** [`docs/superpowers/plans/2026-05-23-hybrid-search-rrf-mmr.md`](../../superpowers/plans/2026-05-23-hybrid-search-rrf-mmr.md) Companion Change A note + `searchHandlers.ts:165-174` block.
- **PR introducing the debt:** [github.com/ch8ri0s/PersonalFlow/pull/482](https://github.com/ch8ri0s/PersonalFlow/pull/482).

---

> _Exit Frame when:_ outcome agreed, appetite agreed, every no-go has a named check, out-of-scope listed, pair named. Then move to beat 2 (Contract).
