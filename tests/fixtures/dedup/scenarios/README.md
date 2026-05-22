# Deduplication Scenarios

This directory holds the **canonical behavioral test surface** for PersonalFLOW's
deduplication pipeline. Per [ADR-009](../../../../docs/architecture-decisions/ADR-009-deduplication-test-surface.md),
every dedup behavior is asserted end-to-end through
`DeduplicationService.findAllDuplicates` rather than by poking strategy,
orchestration, or scoring internals.

## Adding a new scenario (5 minutes)

1. Pick a one-sentence behavior you want to lock in: "exact email match
   wins over name divergence," "blocking skips contacts without keys," etc.
2. If it expresses a previously-undocumented invariant, add the kebab-case
   name to the `DedupInvariant` union in `../types.ts`.
3. Create a file `kebab-case-name.ts` in this directory:

   ```ts
   import type { DedupScenario } from '../types';
   import { createContact } from '../helpers';

   export const scenario: DedupScenario = {
     id: 'my-new-invariant',
     description: 'One-sentence description of what this locks in',
     invariant: 'my-new-invariant', // must be in DedupInvariant union
     entityType: 'Contact',
     input: [
       createContact('c-id-1', { properties: { email: 'a@x.com' } }),
       createContact('c-id-2', { properties: { email: 'a@x.com' } }),
     ],
     expected: {
       clusters: [['c-id-1', 'c-id-2']],
       pairs: [{ a: 'c-id-1', b: 'c-id-2', sameCluster: true }],
     },
   };
   ```

4. Register the scenario in `./index.ts` (one import, one array entry).
5. Run `npx vitest run tests/unit/services/kg/workflows/deduplication/scenarios.test.ts`.

The driver test (`scenarios.test.ts`) iterates `allScenarios` via
`describe.each` — no edits to the driver are needed.

## Why fixture-driven?

The deduplication pipeline has five orchestration stages and three scoring
strategies. Asserting behavior at every internal seam means a single rename
breaks dozens of test files. Asserting end-to-end through the facade means:

- Internal refactors don't churn tests
- The interface IS the test surface (Ousterhout's deepening principle)
- Each scenario is a single source of truth for one invariant

See [ADR-009](../../../../docs/architecture-decisions/ADR-009-deduplication-test-surface.md)
for the full rationale and the architecture gate that enforces this.

## What stays unit-tested directly

The architecture gate has carve-outs for files that legitimately test pure
leaf functions whose contract isn't exercised through `findAllDuplicates`:

- `tests/unit/services/kg/workflows/deduplication/similarity/SimilarityCalculators.test.ts`
  — pure numeric primitives (Levenshtein, Jaro-Winkler, etc.)
- `tests/unit/services/kg/workflows/deduplication/clustering/UnionFind.test.ts`
  — generic data structure
- `tests/unit/services/kg/workflows/deduplication/merge/GoldenRecordBuilder.test.ts`
  — merge concern, not detect
- `tests/unit/services/kg/workflows/deduplication/config/DeduplicationConfig.test.ts`
  — config validation surface
- `tests/unit/services/kg/workflows/deduplication/DedupeKeyService.test.ts`
  — separate hash-based service
