# ADR-0024: Sync conflicts as first-class durable data behind a ConflictSink boundary

**Status:** Accepted
**Date:** 2026-07-13
**PR:** #627

## Context

ADR-0023's provider-agnostic sync engine (Story 53.1) *surfaces* a both-changed-with-divergent-content outcome as an in-memory `ConflictOutcome` in the run summary, but does not persist it, and deliberately does not advance the base snapshot on such a conflict. That leaves a by-design window: a re-run before conflicts are durable could lose the remote side once its delta ages out. Story 53.2 has to close that window without reopening the engine, and without forking a bespoke review UI — both Apple (Epic 53) and Outlook (Epic 54) connectors run on the same core (ADR-E2), and the standing UX rule (UX-DR7) forbids a new inbox surface.

Two constraints shape the how. First, the engine must stay provider-agnostic and clock-free (NFR-AR3): it cannot grow a dependency on a concrete conflict table or a resolution policy. Second, a resolution writes *through the raw source-record layer* (ADR-0013's `contact_source_records`), where a payload is persisted via `JSON.stringify` — so a per-field merge that names a field absent from its chosen side writes `undefined`, which serialization drops, silently erasing an existing value rather than skipping it.

## Decision

Persist conflicts as first-class rows and decouple the engine from persistence/policy via a single injected `ConflictSink` seam.

- **`sync_conflicts` table** (migration `20260713000000-sync-conflicts.ts`, EUPL-1.2 shared core): stores base/local/remote payloads + versions and a `status`/`resolution` lifecycle (CHECK-constrained). One open conflict per `(source, ident)` is enforced by a **partial unique index** `WHERE status = 'open'`, so a resolved/superseded row never blocks a fresh conflict for the same item. `SyncConflictRepository` gives an idempotent open-conflict upsert (via `ON CONFLICT` against that partial index) plus resolve/supersede transitions.
- **`ConflictSink` interface** (added to the pure `SyncConnector.types.ts` contract, keyed off 53.1's frozen `ConflictOutcome`): the engine only ever depends on this seam. `SyncEngine` calls it in its CONFLICT and converged-REFRESH branches (extracted to `recordConflict`/`supersedeIfConverged` helpers). Two implementations sit behind it at the composition root — `RepositoryConflictSink` (plain persistence) and `PolicyDrivenConflictSink` (applies a per-connector `ConflictResolutionPolicy` at sync time). Adding auto-resolution required **zero** engine change.
- **`ConflictResolutionPolicy`** is a pure function (`prefer_local | prefer_remote | review`, default `review`, no wall clock). **`ConflictResolutionService.applyResolution`** performs a per-field resolution written through the raw source-record layer with provenance observations, then advances the `sync_status` base snapshot. The whole write sequence runs inside `IDatabaseAccess.withTransaction` and fails loud: empty/all-invalid choices throw before any write; a field absent from its chosen side is skipped via a `hasOwnProperty` guard (never written as `undefined`); an unmapped sync source throws instead of collapsing to `connector: 'unknown'`; a missing target entity throws a typed error instead of a raw FK violation.
- **UI reuses the existing AI-Suggestions Review Inbox** (`SyncConflictsSection`/`SyncConflictCard` on `Suggestions.tsx`), not a new `SuggestionType` and not a new page — the three-way per-field diff is a new card type on the shared surface. Thin `kg:sync:conflict:listOpen` / `kg:sync:conflict:resolve` IPC handlers delegate to the repository/service.

## Consequences

- The 53.1 conflict-loss window is closed: divergent conflicts are now durable and independently resolvable, and the base snapshot only advances when a resolution actually reconciles fields.
- The engine's provider-agnostic, clock-free contract is preserved — persistence and policy live entirely behind `ConflictSink` at the composition root, so a future connector picks `RepositoryConflictSink` vs `PolicyDrivenConflictSink` without touching the core.
- Neither sink is wired into a live composition root yet: `registerHandlers.ts` never constructs a `SyncEngine` because no real connector exists before Stories 53.4/53.5. Those stories MUST wire a real engine and treat "conflicts actually resolve at sync time" as an explicit acceptance criterion, not an assumption (tracked in `deferred-work.md`).
- `conflict.ident` is treated as the target `entity_id` for now (documented in the service header); the real `ident → entity_id` translation lands with the KG-backed `LocalStore` in Story 53.5.
- A new `kg:sync:conflict:*` channel prefix turns two guard tests red by design (the contract-integrity snapshot and the handler registration-count test); both are updated in the same PR.

## Alternatives considered

- **Persist inside the engine.** Rejected: it would couple the provider-agnostic core to a concrete table and a resolution policy, breaking ADR-0023's minimal-interface, fake-drivable design. The `ConflictSink` seam keeps the engine testable with in-memory fakes.
- **A plain `UNIQUE(source, ident)` constraint.** Rejected: a resolved/superseded row would then permanently block recording a *new* conflict for the same item. The partial unique index scopes uniqueness to open rows only.
- **A new `SuggestionType` / bespoke conflict inbox.** Rejected per UX-DR7: retrofitting the `ai_suggestions` single-payload approve/dismiss/defer shape onto a base/local/remote per-field diff is a worse fit than a new card type on the shared Review Inbox page.
