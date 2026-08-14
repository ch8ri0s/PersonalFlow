# ADR-0003: Services tier accesses the database only through repositories

**Status:** Accepted
**Date:** 2026-06-07
**PR:** #495

## Context

Several services in `src/services/kg/` had leaked direct better-sqlite3 access via `this.db.db.prepare(...)` / `this.db.db.exec(...)`, bypassing the repository layer. This reach-through duplicated SQL across the services tier, escaped the `IDatabaseAccess` seam, and made services hard to unit-test in isolation. It also let bugs hide: an inline `ON CONFLICT(entity_id)` upsert in `EmbeddingService` depended on a UNIQUE constraint no migration ever created, and `OfflineQueueService` was constructed with no DB at all — its persistence was inert in production despite passing tests.

The canonical layering is **Service → Repository → IDatabaseAccess**, but it was not enforced and had drifted.

## Decision

The services tier accesses the database **only** through repositories that sit on `IDatabaseAccess`. Direct `this.db.db.*` reach-through from services is disallowed.

- SQL belonging to a service moves into a repository method (new or extended), exposed through the repository facade and its interface.
- New repositories introduced for previously-leaked SQL: `OfflineQueueRepository`, `ContactRelationRepository`, `GraphConnectionRepository`. Extended: `EntityQueryRepository`, `EntityEmbeddingRepository`, `RelationQueryRepository`, `RelationStatsRepository`.
- A small set of primitives is **explicitly KEEP** (not migrated), because `IDatabaseAccess` deliberately has no `exec`/DDL surface: `BaseService.DatabaseService` (the abstraction itself), `kg/DatabaseAccess.ts`, `TransactionManager` (SAVEPOINT control), the FTS5 prepared-statement cache, and DDL localized behind a single `execDDL()` wrapper.
- Each migrated line is backfilled with repository tests; a repository-test invariant asserts every repository has tests.

## Consequences

- Services become unit-testable against repository interfaces rather than a live SQLite handle; SQL is centralized and reused.
- A new invariant must be honored going forward: new service-tier DB access goes through a repository. A drafted ESLint guard banning new `this.db.db.*` reach-through (to wire at `'warn'`) is a follow-up.
- KEEP primitives remain as deliberate, documented exceptions — they are not dead code or oversights.
- Migration surfaced and fixed latent bugs (EmbeddingService upsert; OfflineQueueService inert persistence; ContactHydrationService string-concatenated relation-type filter now parameterized).
- The migration is partial by design: `EntitySearchService` (3 of 6 sites) and non-services tiers (plugins / utils / handlers / CLI / InitializationManager) are deferred.

## Alternatives considered

- **Leave services on direct SQLite access** — rejected: perpetuates duplicated SQL, defeats the `IDatabaseAccess` seam, and keeps services untestable in isolation.
- **Add `exec`/DDL to `IDatabaseAccess`** so every primitive could route through it — rejected: would widen the seam to cover DDL and statement-cache concerns that are intentionally repository/manager-local; KEEP exceptions are cheaper than broadening the contract.
