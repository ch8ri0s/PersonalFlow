# ADR-0011: Auto-merge reconciles per field — fills-only writes, conflicts demote to duplicate review

**Status:** Accepted
**Date:** 2026-07-07
**PR:** #600

## Context

Arch-review finding UU-3 / FR-AR8 (Epic 50, final story): `ContactCreationWorkflow.applyAutoMerge` built its update payload as `{ ...ctx.contactData, ...bestMatchProperties }` — the STORED properties spread last, so stored (stale) data won every populated field and the fresher capture value was silently discarded. Fill cases survived by accident (masking the bug in tests); conflicts lost silently. For a product whose promise is freshness, the merge default was inverted. Both dedup entry points (`tryHashBasedDedup`, `trySimilarityDedup`) funnel through this one method, and its result contract is load-bearing: a falsy return means "fall back to create a new entity". Story 50.5 had already established a fill/conflict/never-delete reconcile policy for the LinkedIn tab diff engine, but that engine lives in `src/electron` and operates on `LinkedInProfileFieldRead` shapes — unreachable from this `src/services` workflow (layer boundary, epic principle O-5).

## Decision

- The spread is replaced by a pure, DI-free classifier `reconcileMergeFields(stored, incoming) → { fills, conflicts }` (`src/services/kg/workflows/contactWorkflow/creation/reconcileMergeFields.ts`): empty incoming → skip (never-delete); stored empty → FILL; equal after trim + case-fold → skip; both populated and different → CONFLICT (surfaced, never applied).
- **Writes are fills-only** (`data: { properties: fills }`). `EntityUpdateService.mergeEntityData` deep-merges (undefined skipped, null deletes, arrays replace, objects merge), so untouched stored fields survive automatically and no conflicting field is overwritten with either value blindly.
- **Conflicts demote to the existing duplicate-review surface**: fills still apply, `was_merged` stays `true` with the same entity id, a warning naming the field and both values is pushed to `result.warnings`, and the matched pair stays in `duplicates_found` (already populated by both callers). `null` remains reserved exclusively for "updateEntity returned no data" — returning `null` on conflict would route the orchestrator to the create path and mint a NEW duplicate entity, worse than the original bug. No new dependencies (no `AISuggestionRepository` injection).
- **Scalar-only scope**, type-guard driven: only string/number/boolean fields are classified; arrays/objects (`emails`, `phones`, tags) keep their existing additive semantics. Metadata scalars (`source`, `company_id`, `profile_photo_url`, `company_logo_url`) are FILL_ONLY — a changed CDN URL or provenance tag must never demote a legitimate merge.
- The policy is **deliberately an independent implementation** of 50.5's engine (same fill/conflict/never-delete rules, same trim + case-insensitive compare, local `sameValue` mirroring `equalsCI` in `linkedinTabDiff.ts`) because `src/services` must not import `src/electron`.

## Consequences

- Both auto-merge entry points inherit fresher-data-never-loses-silently; the epic's capture→reconcile loop has no remaining stale-wins joint.
- The merge error model is now a contract: conflicts are never silent in either direction (not dropped, not blindly applied) and never fail the merge; future consumers can rely on `was_merged=true` + same-id even when conflicts exist.
- The fill/conflict/never-delete policy exists twice (electron diff engine, services reconcile helper); a policy change must be applied in both, guided by their respective pure-helper test suites.
- Merge update payloads are change-sets, not merged snapshots — any future writer through `updateEntity` should follow suit or risk null-deletes/array-replacement of stored data.

## Alternatives considered

- **Return `null` on conflict** (treat as merge failure): rejected — the caller contract turns falsy into "create", producing a duplicate entity.
- **Review-Inbox routing via `AISuggestionRepository`** (spec Open Question 1 alternative): rejected — requires new DI into the workflow; the existing `duplicates_found` + `warnings` surface covers AC3 with zero new dependencies.
- **Reuse 50.5's `computeProfileDiff` engine**: rejected — wrong input shape (`LinkedInProfileFieldRead` vs `Entity` + `contactData`) and crosses the services↔electron layer boundary.
- **Delete the `auto_merge` path entirely** (spec Open Question 3): rejected — the IPC schema still accepts `auto_merge`, and inverting behind explicit logic is the smallest diff that fixes the latent landmine at its source.
