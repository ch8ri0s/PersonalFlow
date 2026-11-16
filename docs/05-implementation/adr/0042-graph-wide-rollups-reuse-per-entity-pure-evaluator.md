# ADR-0042: Graph-wide rollups reuse the per-entity pure evaluator over bulk-loaded inputs

**Status:** Accepted
**Date:** 2026-10-16
**PR:** #962

## Context

Story 49.2 needed `gapRollup()`: a `{ total, open }` count for each of the seven gap types across every contact. It feeds the 49.5 review surface and the MCP `weekly-review` tool. Story 49.1 had already defined the gap rules inside `GapAnalysisService.analyze`, which loads one contact at a time. Two approaches were available. Porting the rules to SQL would let the counts drift from the per-contact `gapAnalysis`. Calling `analyze` once per contact would miss the budgets (500 ms at 1k contacts, 2 s at 10k).

The tool's existing `crm-summary` counts show what drift costs. They were hand-written SQL against a nonexistent `e.entity_type` column, and their errors were swallowed, so they always read 0 and nobody noticed.

## Decision

- The gap rules move into a pure function, `evaluateGaps`, unchanged. `GapAnalysisService.analyze` loads one contact's inputs and calls it.
- A new read-only repository, `GapRollupRepository` (`src/repositories/`, registered in `RepositoryManager`), loads every contact's inputs in a fixed number of queries. There are five: contacts, connected ids, presence relations, note timestamps and latest interactions.
- `computeGapRollup` runs the same `evaluateGaps` over those inputs. `InsightsService` exposes it through `IntelligenceServiceFacade`.
- The rollup therefore agrees with per-contact analysis by construction. A real-SQLite parity suite covers every rule branch to prove it.
- A rollup failure returns `success: false` and never reports zeros.
- The repository's inherited CRUD methods are deliberate throwing stubs, because the repository is read-only.

## Consequences

- There is one rule definition. A rule change in 49.x reaches both the per-contact view and the rollup automatically.
- Measured cost: about 5 ms at 1k contacts and 40 ms at 10k, so no SQL port is needed at current scale. Each bulk query must stay index-friendly. The Note-date join needed `+n.deleted_at` to keep SQLite on the primary key.
- Later stories extend the repository's bulk reads instead of adding SQL-side rules. Story 49.4 will add dispositions and suppression this way. Until then, `open` equals `total`.
- `relation_provenance` stays out of the rollup until Epic 48's tiers exist.
- MCP tools do not import repositories, so the `crm-summary` orphan SQL stays duplicated in the tool. A test holds it equal to the rollup's count.
- Known edge: a relation with invalid-JSON properties can make the two paths differ. This is documented and accepted.

## Alternatives considered

- **Rules ported to SQL aggregates.** Faster in principle, but this would create a second rule definition that drifts from `gapAnalysis`. `crm-summary` already showed that failure mode. It was not needed, because the JS evaluator met the budgets with a wide margin.
- **Calling `analyze` once per contact.** This would mean N+1 queries per contact and would miss the 10k budget.
