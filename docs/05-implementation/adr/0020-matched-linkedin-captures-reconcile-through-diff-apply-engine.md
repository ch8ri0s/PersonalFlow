# ADR-0020: Matched LinkedIn captures reconcile through the diff/apply engine via a plugin-context boundary

**Status:** Accepted
**Date:** 2026-07-12
**PR:** #621

## Context

When the LinkedIn extension captures a profile that matches an existing contact (Story 50.3's lookup-first routing resolves the match by normalized `linkedin_url_key`), the naive behaviour is a blind `updateContact` that spreads capture fields over the stored entity. That silently overwrites a manually-corrected `company` / `job_title` / `location` with a stale or wrong LinkedIn value — the "duplicate factory" and "stale-data-wins" defects the epic-50 stack set out to kill.

A diff/apply engine already existed for the embedded-tab flow (Stories 44.3/44.4: `computeProfileDiff` / `runApplyDiff` in `src/electron/services/linkedinTabDiff.ts`). The question was how a matched *capture* should reuse it, how conflicts should be handled instead of overwritten, and how a plugin (the LinkedIn connector) should reach an engine that lives in `src/electron/services` — which plugins may not import directly (ESLint plugin-boundary rule).

## Decision

Matched captures route through a dedicated reconciliation service, `src/electron/services/linkedinCaptureReconcile.ts`, exposed to plugins **only** through a new `PluginContext.captureReconciler: CaptureReconciliationAccess | null` boundary. The service enforces a **fills-vs-conflicts contract**:

- **Fills** (LinkedIn reports a field the contact has no stored value for) auto-apply through the diff/apply engine. Branch A creates the *first* `works_at` relation when the contact has no employment; Branch B routes `job_title` / `location` through the existing `runApplyDiff`. `company` for an *existing* employment is never auto-applied by a capture.
- **Conflicts** (LinkedIn disagrees with an already-populated stored value) are never overwritten — they queue to the Review Inbox (`linkedinCaptureReconcileConflicts.ts`) with entity-scoped idempotency so a human confirms the change.
- The data applies and conflict-queue writes run inside **one** transaction. Provenance observations for Branch-A applies are collected inside the transaction but **flushed after commit** — a provenance-write failure must not roll back a valid data apply — and any failed field is surfaced via `provenanceIncompleteFields` rather than swallowed.

The `captureReconciler` boundary is nullable, mirroring the existing `db` / `auditLogService` boot-time gating pattern; callers fall back gracefully rather than throw.

## Consequences

- Establishes the convention that **any matched capture reconciles, never blind-updates** — future connectors (Apple Contacts, Gmail) have a boundary to reuse rather than each inventing overwrite semantics.
- Adds a fifth field-classification impl to the codebase (`classifyDiffEntries` here, `reconcileMergeFields` for the creation auto-merge path, `computeProfileDiff` for the tab). They deliberately stay independent per layer because `src/services` must not import `src/electron`; the fill/conflict/never-delete policy is shared by contract, not by code.
- Provenance is now eventually-consistent with the data apply (post-commit flush), so a completeness check must treat `provenanceIncompleteFields` as an observable gap, not an invariant.
- The plugin contract (`src/plugins/core/types.ts`) grows a new host-injected capability; every `PluginContext` construction site (`PluginContextFactory`, test fixtures) must wire or explicitly null it.

## Alternatives considered

- **Blind `updateContact` with a precedence spread** — rejected: `{ ...capture, ...stored }` silently drops fresh data; `{ ...stored, ...capture }` silently overwrites human corrections. Neither surfaces the disagreement.
- **Plugin imports the reconcile engine directly** — rejected: violates the `src/plugins` → `src/electron` import boundary and couples the connector to a concrete engine; the nullable `captureReconciler` context slot keeps the plugin depending only on `core/types.ts`.
- **Provenance write inside the transaction** — rejected for the Branch-A path: an audit-metadata write failure would roll back a valid relation apply. Deferred post-commit with loud surfacing instead. (Branch B still emits inside the tx as an inherited embedded-tab copy — a known, documented inconsistency.)
