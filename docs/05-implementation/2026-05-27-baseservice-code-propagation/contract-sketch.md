# Contract sketch — BaseService Error Code Propagation

> Beat 2 contract draft for a tiny internal-tooling slice. The boundary is between **service implementers** (who throw typed errors) and **IPC handlers** (who consume `ServiceResult.code`). No IPC payload changes; no renderer changes.
>
> Investigation while drafting this sketch surfaced a load-bearing fact: `ServiceResult<T>` ALREADY declares `code?: number | string` at `src/utils/ServiceResultBuilder.ts:5-12`. The type-level surface is unchanged. This slice is purely **runtime propagation** in `BaseService.handleError`.

> **Dependency:** This slice depends on [PR #482](https://github.com/ch8ri0s/PersonalFlow/pull/482) being merged to `dev` first. The FIXME block at `searchHandlers.ts:165-174` that this slice retires exists only on PR #482's branch. Do not start beat 4 until PR #482 is merged or `git log dev..origin/feature/hybrid-search-rrf-mmr` is empty.

**Tribe:** PersonalFlow · **Slice owner:** Olivier · **Framed:** 2026-05-27 · **Frame doc:** [`frame.md`](./frame.md)

---

## 1. Boundary

**Service implementer (throws)** ↔ **`BaseService.handleError`** ↔ **IPC handler (reads `result.code`)**.

Three internal seams, all in the Electron main process:

1. **Throw site** — any `extends BaseService` method that wants to communicate a structured error code throws an `Error` subclass carrying `code: string | number`.
2. **`BaseService.handleError`** (`src/services/BaseService.ts:300-336`) catches the thrown error inside `withRetryAndContext`, builds the `ServiceResult` envelope, and MUST copy `error.code` into `result.code` when present.
3. **IPC handler** in `src/electron/handlers/migrated/*.ts` reads `result.code` and forwards it as-is to the renderer.

No new public API surface. The change is invisible at the IPC payload level — the existing optional `code` field of `ServiceResult` simply starts being populated automatically.

## 2. Direction

Synchronous, in-process. `throw` → `catch` in `withRetryAndContext` → `handleError(error)` → returns `ServiceResult<T>`. No I/O between throw and handle. No retries (`handleError` is the terminal catch).

## 3. The shape

### Throw site (per-service, opt-in by including a `code` property)

```typescript
// Example: HybridSearchService.ts (already in master after PR #482)
export class HybridBothRetrieversFailedError extends Error {
  readonly code = 'BOTH_RETRIEVERS_FAILED' as const;
  constructor() {
    super('Hybrid search: both BM25 and vector retrievers returned no candidates');
    this.name = 'HybridBothRetrieversFailedError';
  }
}
```

**Convention**: error classes that want code propagation declare `readonly code` as a literal-typed property (string or number). No registration, no central enum, no inheritance from a `CodedError` base — duck-typing only.

### `BaseService.handleError` extension

```typescript
// Inside handleError, in the return block at BaseService.ts:324-335:
const errorCode = readErrorCode(error);

return {
  success: false,
  data: null as T,
  error: error.message,
  ...(errorCode !== undefined ? { code: errorCode } : {}),  // ← NEW: conditional spread
  metadata: {
    requestId: context.requestId,
    service: this.serviceName,
    operation,
    timestamp: context.timestamp,
    ...additionalContext,
  },
};
```

```typescript
// Helper in BaseService.ts (private or module-level):
function readErrorCode(error: Error): string | number | undefined {
  const code = (error as { code?: unknown }).code;
  if (typeof code === 'string' || typeof code === 'number') {
    return code;
  }
  return undefined;
}
```

**Conditional spread** — when `code` is undefined, the key is ABSENT from the result (not `code: undefined`). This preserves the Frame no-go #6 baseline: services throwing plain `Error` produce byte-identical envelopes pre- and post-slice.

### `ServiceResult<T>` (unchanged)

```typescript
// src/utils/ServiceResultBuilder.ts:5-12 — already exists, no changes
export interface ServiceResult<T> {
  success: boolean;
  data?: T;
  message?: string;
  error?: string;
  code?: number | string;     // ← already declared; this slice starts populating it
  metadata?: Record<string, any>;
}
```

### IPC handler consumer (refactored in this slice)

```typescript
// src/electron/handlers/migrated/searchHandlers.ts — replaces lines 165-174
if (result.code === 'BOTH_RETRIEVERS_FAILED') {
  return {
    success: false,
    error: result.error,
    code: 'BOTH_RETRIEVERS_FAILED' as const,
  };
}
return result;
```

The old `result.error?.startsWith('Hybrid search: both BM25 and vector')` message-match is GONE. The FIXME block at lines 178-183 is also DELETED.

## 4. Result envelopes

No new envelope shapes. The existing `ServiceResult<T>` shape is unchanged. The `code` field starts being populated automatically when the thrown error carries one.

| Before this slice | After this slice |
|---|---|
| `throw new Error('msg')` → `{ success: false, error: 'msg' }` | `{ success: false, error: 'msg' }` (unchanged) |
| `throw new MyError(); class MyError extends Error { code = 'X' }` → `{ success: false, error: '…' }` (code lost) | `{ success: false, error: '…', code: 'X' }` (code preserved) |
| `throw new Error('msg'); err.code = 123` → `{ success: false, error: 'msg' }` (code lost) | `{ success: false, error: 'msg', code: 123 }` (numeric code preserved) |

## 5. Idempotency

Pure synchronous function transformation. Not applicable.

## 6. Audit

**Not applicable** — read-only transformation of error data. No state mutation, no `observations` row, no logger pattern change. The existing `logger.error(formattedError, ...)` call at `BaseService.ts:315-322` keeps logging `error.message`; the slice does NOT change log output (it could log `error.code` too in the future, but that's out of scope).

## 7. Performance budget

| Metric | Target | How verified |
|---|---|---|
| **Per-call overhead** | ≤ 0.5 ms p95 added vs baseline | Vitest micro-benchmark: 10,000 iterations of `handleError(new Error())` and `handleError(new Error & {code:'X'})`; assert p95(new) ≤ p95(baseline) + 0.5 ms. |

The overhead is one type-check (`typeof code === 'string' \|\| typeof code === 'number'`) and an optional spread. Conservative budget — actual overhead is microsecond-scale.

## 8. Backward compatibility

This is the load-bearing no-go for the slice. Three guarantees:

| Guarantee | Check |
|---|---|
| Services throwing plain `Error` (no `code`) produce envelopes with no `code` key present (not `code: undefined` — *absent*) | Test: snapshot of `handleError(new Error('xyz'), ...)` matches recorded baseline byte-for-byte. Use vitest's `toMatchInlineSnapshot` with a literal `{success: false, data: null, error: 'xyz', metadata: {...}}`. |
| Services throwing `Error & { code: string }` get the code field added at top level (sibling of `error`) | Test: `handleError(throwsWithCode('X'), ...).code === 'X'`. |
| `ServiceResult<T>` type compiles unchanged across all 35+ IPC handlers | `npm run typecheck` clean on a tree where `searchHandlers.ts` ALSO drops the FIXME message-match (atomic per OQ-4 resolution). |

### Companion: drop the FIXME

The hybrid PR's `searchHandlers.ts:165-174` FIXME block is REMOVED in this slice's PR. Its presence is verified pre-slice (`grep -n "startsWith.*Hybrid search" src/electron/handlers/migrated/searchHandlers.ts` returns 1 match) and verified absent post-slice (returns 0 matches).

## 9. Open questions resolved

| # | Question | Resolution |
|---|---|---|
| OQ-1 | Code field type — `string` only vs `number \| string`? | **`number \| string`** — the existing `ServiceResult.code` field already declares `number \| string`. Match it. Hybrid PR uses `'BOTH_RETRIEVERS_FAILED' as const` (string literal). Numeric codes are accepted but not encouraged. |
| OQ-2 | `code` extraction — direct read vs type-guard helper? | **Module-level pure helper `readErrorCode(error: Error): string \| number \| undefined`** (5 LOC). Documented intent; testable in isolation. The duck-typing happens in ONE place. |
| OQ-3 | Envelope placement — top-level sibling of `error` vs nested in `metadata`? | **Top-level sibling.** Matches existing `ServiceResult.code?: number \| string` declaration. Matches hybrid contract-sketch §3 obligation. |
| OQ-4 | Migration of `searchHandlers.ts:165-174` — same PR (atomic) or follow-up? | **Atomic — same PR.** The slice's no-go #8 requires the FIXME to be retired. Otherwise the FIXME comment persists and the slice value is unrealized. |

No new open questions emerged while drafting.

---

## Beat-3 test obligations

These become the executable assertions in beat 3 (TDD-driven implementation):

1. **String-code propagation** — given an error class with `readonly code = 'X' as const` is thrown inside a service method wrapped by `withRetryAndContext`, when `handleError` runs, then the returned `ServiceResult` has `code: 'X'` at the top level.
2. **Numeric-code propagation** — given an error with `code: 42` (number), then the returned `ServiceResult` has `code: 42`.
3. **Plain Error backward-compat** — given a plain `new Error('msg')`, then the returned `ServiceResult` has NO `code` key in `Object.keys()` (not `code: undefined`).
4. **Non-string-non-number code is dropped** — given `error.code = { complex: 'obj' }` (invalid type), then `ServiceResult.code` is absent. The helper's type narrowing protects against accidental object leaks.
5. **Performance budget** — micro-benchmark p95 delta ≤ 0.5 ms vs baseline.
6. **`searchHandlers.ts:165-174` refactor** — `grep startsWith.*Hybrid` returns 0; the integration test `Both retrievers down` now asserts `result.code === 'BOTH_RETRIEVERS_FAILED'` directly (no message-match).
7. **All existing service tests pass unchanged** — diff guard against the IPC handler regression suite.
8. **No new migration files** — `git diff --stat src/database/migrations/` empty.

---

> _Promote to nothing — this is an internal type/runtime change. No OpenAPI fragment needed. The 8 obligations above become the gherkin/.feature file for beat 3._
