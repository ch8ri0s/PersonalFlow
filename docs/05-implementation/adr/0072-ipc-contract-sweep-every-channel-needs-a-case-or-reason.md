# ADR-0072: Composed IPC contract sweep: every channel needs a real-path case or a reasoned allowlist entry

**Status:** Accepted
**Date:** 2026-12-09
**PR:** #1180

## Context

An IPC call crosses four separately written layers: the renderer client (or a `window.kg` call site), the preload bridge, the handler factory's Zod schema, and the handler's `ServiceResult` answer. Each layer had its own unit tests, and each of those tests stubbed the layer next to it with a payload written by hand. PR #1169 showed what this misses. Unit tests on both sides of the merge bridge passed while every two-record merge was broken, because each side's test matched its own assumption about the key shape.

These mismatches are silent at runtime for three reasons:

- `ipcRenderer.invoke` is untyped, so TypeScript cannot check a renderer type against what main actually receives.
- The preload can read `params.fooBar` when the client sent `foo_bar` and forward `undefined`.
- Zod object schemas drop unknown keys without an error. A camelCase payload checked against a snake_case schema with optional fields passes validation as `{}`.

The sweep built in this PR found six live mismatches of this kind. Examples: duplicate `create-batch` sent `{}`, company scans ran as Contact, Activity Cancel/Retry always failed, and CSV columns set to "don't import" failed validation. It also found further product bugs, which it keeps as `it.fails`.

## Decision

- **Test IPC as one composed path, not per layer.** `tests/unit/contracts/ipc/` boots the real main handlers (with Electron mocked) and the real preload. Each case drives the real renderer-facing function with arguments shaped like a real call site, then checks five things (`contract.ts`):
  1. The channel the case names is registered in main.
  2. Every string leaf of the arguments reaches the payload (sentinel tracing).
  3. The payload passes the real Zod schema and the schema strips no key.
  4. The real factory does not answer `VALIDATION_ERROR` or `FORBIDDEN`.
  5. The answer is a `ServiceResult` that the renderer function surfaces without throwing.
- **Optional response-shape check.** A case can make one stub service method return its real shape once (`serviceReturns`) and copy the call site's read of the client result (`rendererReads`). This catches consumers that read the wrong nesting level of the envelope.
- **Coverage guard.** The sweep fails when any of these has no case and no allowlist entry: a registered main channel, an exposed `window.kg` function, or a statically scanned renderer call site. Allowlist entries (`allowlist.ts`) must give a reason, are meant for channels with no renderer path, and fail as stale when their target disappears. Business refusals are declared per case (`businessRefusal`), not as a global relaxation of the verdict.
- **Known mismatches stay visible.** An unfixed mismatch is kept as `it.fails`, pinned to the exact problem it reproduces, so the test flips when someone fixes it rather than silently passing.

## Consequences

- Every new IPC channel, preload function or renderer call site must ship with a contract case or an allowlist entry that gives a reason. The guard enforces this. The handler-adding steps in `src/electron/CLAUDE.md` do not mention it yet, so add it to that guide.
- Per-layer handler tests use the mock factory, which skips Zod, so they cannot catch key-shape drift. The contract sweep is where that guarantee lives.
- The allowlist doubles as a list of channels to delete or wire up: "no renderer caller found by static scan" entries need a main-side caller check before anyone removes them. For example, `kg:extension-intent` is main-only through the macOS broker socket, not dead.
- The sweep is coupled to preload and client internals (instrumented `ipcRenderer.invoke`, a static scan of renderer sources). Refactors of the preload or client layer must keep the harness working.

## Alternatives considered

- **More per-layer unit tests:** this was the status quo. Each test inherits its author's assumption about the shape on the other side, which is how #1169 shipped.
- **Strict Zod (`.strict()`) everywhere:** it would turn stripped keys into rejections. It would not catch a preload that drops a value before validation, and it would break senders that legitimately carry extra fields. The sweep's "no stripped key" check gets the same signal without changing production schemas.
- **E2E (Playwright) coverage per channel:** too slow and too sparse to cover every channel. The coverage guard needs a sweep that runs in unit-test time.
