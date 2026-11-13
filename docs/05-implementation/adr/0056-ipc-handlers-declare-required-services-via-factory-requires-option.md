# ADR-0056: IPC handlers declare required services via the factory's `requires` option

**Status:** Accepted
**Date:** 2026-10-24
**PR:** #1007

## Context

Almost every handler under `src/electron/handlers/migrated/` and `src/plugins/*/handlers/` opened with a hand-written guard — `if (!services.x) return { success: false, error: '…', code: 'SERVICE_UNAVAILABLE' }` — repeated roughly 190 times. The 2026-10-23 clean-code review ranked it the largest cross-file duplication. The hand-written variants also drifted: some used `const result = await services.x?.m(); if (!result) return SERVICE_UNAVAILABLE`, which conflated "service not wired" with "service returned nothing" (and hid method-name typos behind a misleading service-init error). Services are wired late or built lazily (`getSuggestionService(services)`, `getPathBookmarkService(services)`, `getSecureConfigService(services)`), so a guard must resolve the service on every call, not at registration.

## Decision

`IPCHandlerFactory.register` accepts a `requires` option, implemented in the dependency-free `src/electron/handlers/serviceRequirement.ts`:

- `requires: { service: () => services.x, error }` — the getter is resolved on every invocation; a falsy value short-circuits with `{ success: false, error, code: 'SERVICE_UNAVAILABLE' }` before the handler runs. Otherwise the resolved service, typed `NonNullable`, is passed as the handler's **fourth argument**.
- `requires: { service: () => allServices({ a, b }), error }` — several services behind one message; the handler receives `{ a, b }`.
- `requires: [reqA, reqB]` — ordered list, one message each; first missing answers; the handler receives a tuple (`register` uses a `const` type parameter so literals infer as tuples).

The guard runs after whitelist, payload-size, audit, rate-limit, auth and Zod validation (so validation errors still win), and its result flows through the normal result path (correlationId, requestId, duration, metrics). Repeated requirement literals are hoisted to one `const requiresX` per register function. `bindServiceRequirement(config)` is exported so mock factories in tests bind the same guard as production.

A getter (not a service-bag key) was chosen so the factory stays independent of any services interface and lazy-builder services remain expressible.

## Consequences

- New handlers should use `requires` rather than hand-writing the guard; the per-channel `error` string and `code` remain the client contract.
- A wired service that returns `undefined` now yields the factory's `HANDLER_NO_RESULT` envelope instead of `SERVICE_UNAVAILABLE`.
- Hand-written guards legitimately remain where hoisting would change behaviour: envelopes with a different shape (`error_code` in chat; string-code `error` in LinkedIn tab / Outlook / contact query), checks that run after a side effect or after an input check (error precedence would flip), conditional/rebuild paths (`nlQuery`), guards that log before returning, and runtime classes that aren't registered handler bodies. Unifying those envelopes is a prerequisite to migrating them.
- Test mock factories (test kit and any inline `register` stubs) must wrap handlers with `bindServiceRequirement`, or handlers run without their resolved-service argument.
- `logger.debug` lines that sat above an old guard no longer fire when the service is missing.

## Alternatives considered

- **Key-based `requires: 'x'`** narrowing `services[K]`: rejected — cannot express lazily built services (24 guards would stay hand-written), needs a key list plus message map for multiple services, and couples the factory to a services type threaded through its generics.
- **Leave the guards hand-written**: rejected as the largest duplication in the handler layer and a source of drifting, misleading variants.
