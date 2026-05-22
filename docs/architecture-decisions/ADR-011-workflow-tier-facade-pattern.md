# ADR-011: Workflow-Tier Facade Pattern

**Status:** Accepted
**Date:** 2026-05-18
**Deciders:** Architecture Team
**Related:** ADR-008 (Architecture Governance), ADR-009 (Deduplication Test Surface)

## Context

PersonalFLOW's workflow tier (`src/services/kg/workflows/`) hosts services that
orchestrate cross-cutting business operations on top of the KG core. Some
concepts — particularly "duplicate handling" — naturally fan out across
multiple lifecycle phases (detect → review → merge → undo). Implementing each
phase as a separate top-level workflow service produces a fan-out problem:

- Handler files import 2–3 service references for one concept.
- The composition root threads each through different init functions.
- MCP and ContactCreationWorkflow each rediscover the same wiring problem.
- A reader has to mentally combine the services to understand the user flow.

The deduplication-deepening series (PRs #457, #458, #460, #461, this PR) used
duplicate handling as the pilot for collapsing this fan-out into a single
workflow-tier facade with named sub-namespaces matching the lifecycle phases.

## Decision

**A workflow-tier service whose responsibility spans multiple lifecycle
phases SHOULD be exposed as a single facade class with readonly sub-namespace
properties (one per phase) — composed at the composition root from
already-existing per-phase services.**

The reference implementation is `DuplicatesFacade` at
`src/services/kg/workflows/duplicates/DuplicatesFacade.ts`:

```ts
export class DuplicatesFacade {
  constructor(
    public readonly detect: DuplicateDetectionService,
    public readonly review: DuplicateReviewService,
    public readonly merge: EntityMergeService
  ) {}
}

export function createDuplicatesFacade(deps: {
  detect: DuplicateDetectionService;
  review: DuplicateReviewService;
  merge: EntityMergeService;
}): DuplicatesFacade {
  return new DuplicatesFacade(deps.detect, deps.review, deps.merge);
}
```

### Composition rules

1. **Facade is composition, not abstraction.** Each sub-namespace property
   is a direct reference to the underlying service. `facade.review.X` is
   `reviewService.X` with the same method signature. The facade does not
   rename methods, narrow types, or add behavior of its own.

2. **Named-args factory at the composition root.** Construction via
   `createDuplicatesFacade({ detect, review, merge })` so the wiring reads as a
   labelled bag of services — easier to grep, less brittle if a future PR
   re-orders the constructor params.

3. **Sub-namespace names match lifecycle phases**, not service names.
   `detect`/`review`/`merge` is more legible than
   `duplicateDetection`/`duplicateReview`/`entityMerge` at the call site.

4. **Lives on the appropriate composition aggregate.** The Electron-only
   surface (`ElectronWorkflowServices`) hosts the facade when its
   dependencies are only available in that runtime. MCP and other runtimes
   compose their own facade from the deps they have.

### Consumer migration discipline

When migrating consumers from per-service refs to a facade:

1. **Narrow handler-services interfaces** (e.g. `DuplicateHandlerServices`,
   `MergeHandlerServices`) drop the per-service fields and add
   `duplicatesFacade: DuplicatesFacade | null` (single field).

2. **Handler bodies** rewrite `services.kgDuplicateReviewService.X` to
   `services.duplicatesFacade?.review.X`. Guards collapse from
   `!services.kgDuplicateReviewService` to `!services.duplicatesFacade`
   (one truthy check covers all sub-namespaces at once).

3. **Tests** restructure mock setup from `kgDuplicateReviewService: { ...methods }`
   to `duplicatesFacade: { review: { ...methods } }` — mechanical, scriptable.

4. **Wide aggregate fields** for the legacy per-service refs stay during the
   migration window so non-handler consumers continue to compile. Retired
   only after every consumer is migrated.

## Consequences

**Positive:**
- Handler readers see ONE service dependency instead of TWO–THREE for the same
  concept. The narrow handler-services interface shrinks by 1–2 fields per
  facade.
- The composition root names the lifecycle phases (`detect`/`review`/`merge`)
  exactly once, in one place.
- Adding new lifecycle phases (e.g. a future `audit`) is a single facade
  property addition; consumers opt in by writing `facade.audit.X`.
- Test mocks restructure mechanically (no semantic changes), so migration is
  a sed-style refactor.

**Negative:**
- The facade is structurally inert until at least one consumer uses it. The
  introduction PR (e.g. PR 3a here) looks ceremonial. The seam earns its keep
  only after migration begins.
- Sub-namespace properties currently expose the FULL service surface — methods
  that don't belong to that phase are still visible (e.g. `merge.canUndoMerge`
  is technically a "merge" method but appears via the facade because it's on
  the underlying service). Future deepening may narrow each sub-namespace to
  a per-phase interface to suppress these.
- The naming "facade" overlaps with the top-level service-facade pattern
  (Entity/Relationship/Search/etc. facades). Context disambiguates: those are
  top-tier facades; `DuplicatesFacade` is a workflow-tier facade.

## Precedents

- **`ContactWorkflowService`** (`src/services/kg/workflows/ContactWorkflowService.ts`) —
  pre-existing single-namespace workflow facade. Validates that workflow-tier
  services can sit between handlers and the KG core.
- **`SuggestionApprovalServiceFacade`** — uses the suffix `Facade` for the
  workflow-tier composition.
- **`DuplicatesFacade`** (this PR series) — adds the **sub-namespace** shape
  for concepts that fan out across lifecycle phases. The first PersonalFLOW
  facade to use this pattern.

## When NOT to use this pattern

- **Single-phase workflow services**: if the responsibility is one logical
  operation (e.g. `TagNormalizationService`, `WorkflowExecutionService`),
  a flat facade or plain class is simpler and clearer than sub-namespacing
  for the sake of it.
- **Cross-domain services**: a facade that composes services from different
  business domains (e.g. "user activity" mixing analytics + auth + entity
  history) is a sign the underlying concept hasn't been named yet — name the
  concept first, then decide if a sub-namespaced facade is the right shape.

## Open questions (deferred)

- **Narrowing sub-namespaces to per-phase interfaces.** Currently
  `facade.merge` is the full `EntityMergeService`. A future PR could expose
  `facade.merge` as a narrower `DuplicateMergeAPI` interface that hides
  merge methods not tied to the duplicate-handling lifecycle (if any are
  identified). Deferred until a concrete need surfaces.
- **MCP composition.** MCP currently constructs its own `DuplicateDetectionService`
  and `EntityMergeService` directly via `headlessInit.ts`. Composing
  `DuplicatesFacade` in the MCP runtime is the natural next step but
  requires the third dependency (DuplicateReviewService) to be initialized
  there too — a non-trivial change deferred to a separate PR.
- **Retiring the legacy per-service refs from the wide `Services` aggregate.**
  `kgDuplicateReviewService` and `kgEntityMergeService` remain on
  `src/types/services.ts` and `src/types/serviceManager.ts` for backward
  compatibility. Retirement gated on a final audit confirming no non-handler
  consumer still references them.
