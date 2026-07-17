# ADR-0029: Migrations are self-contained — no relative value imports from the app tree

**Status:** Accepted
**Date:** 2026-07-16
**PR:** #651

## Context

The Story 53.6 cutover migration (`20260713010000-cutover-apple-sync-state-to-sync-status.ts`) imported the `contentHash` helper from `src/services/kg/sync/` and four settings-key constants from `src/plugins/` via extensionless relative imports.

Migrations are loaded at runtime by the app's migration runner via native ESM `import('file://<abs>.ts')` (Node type stripping). That loader executes the migration file but its resolver cannot follow extensionless relative **value** imports, so module resolution failed, DB initialization aborted, and **every fresh install crashed at startup** with "Critical services could not be initialized".

The failure was invisible in every existing verification path:

- Existing installs never ran the migration again (their DBs were already migrated).
- `npm run migration:up` runs under `ts-node/register` (CJS), which **does** resolve extensionless `.ts` imports, so CI and local migration runs passed.
- No single import extension fixes it: the compiled-MCP path loads `*.js` via `require()` (needs `.js`), while packaged/dev load `*.ts` — the three load modes have incompatible resolution rules.

Only the e2e fixture's isolated per-test database (a genuine fresh install) exposed the crash.

## Decision

Migration files in `src/database/migrations/` must be **self-contained**:

1. No runtime (value) imports from sibling app modules. Allowed imports are node built-ins, npm packages, and statement-level `import type` from anywhere (erased by type stripping).
2. Any helper logic or constants a migration needs (e.g. the `contentHash` normalization, frozen settings keys) are **inlined verbatim** into the migration file, verified behaviorally identical to the live source at the time of writing.
3. A guard test (`tests/unit/database/migrations-self-contained.test.ts`) scans every migration for relative value imports and fails the suite if one appears, so this class of breakage cannot ship again.

The shipped 53.6 migration was fixed by inlining its dependencies (per the existing fix-forward policy for shipped migrations, the file's behavior is unchanged — the seeded `sync_status` hashes remain byte-identical to `contentHash` output).

## Consequences

- Migrations become immutable snapshots: they no longer track later evolution of app code, which is the correct semantics for a migration (it must reproduce the schema/data transformation as of its date, forever).
- Deliberate duplication is accepted: helpers used by both the app and a migration exist in two copies. The migration copy must be validated once against the live function at authoring time (the 53.6 fix cross-checked 2,324 seeded `content_hash_local` values with 0 mismatches), then never updated.
- Fresh-install startup no longer depends on the app tree's module layout; refactors under `src/services/` or `src/plugins/` cannot retroactively break shipped migrations.
- The guard test makes the constraint structural rather than reviewed-for: new migrations violating it fail unit CI immediately, including under loaders (ts-node) that would have masked the runtime failure.

## Alternatives considered

- **Add `.ts`/`.js` extensions to the imports** — rejected: the three load modes (native ESM `.ts`, compiled `require()` `.js`, ts-node CJS) have mutually incompatible resolution rules; no single extension works everywhere.
- **Change the migration loader to a bundling/transpiling loader** — rejected as out of scope and higher-risk: it would touch the startup-critical DB init path for all installs to accommodate an anti-pattern (migrations tracking live app code) that is undesirable anyway.
- **Re-export needed helpers from a migration-safe shared module** — rejected: it preserves the coupling problem (migrations change behavior when the shared module changes) and still depends on runtime resolution of app-tree paths.
