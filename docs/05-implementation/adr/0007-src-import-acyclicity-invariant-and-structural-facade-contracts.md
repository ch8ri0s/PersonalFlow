# ADR-0007: `src/` import-graph acyclicity invariant and structural facade contracts

**Status:** Accepted
**Date:** 2026-06-30
**PR:** #558

## Context

sentrux's **acyclicity** signal — the count of strongly-connected components (SCCs) over the *full* import graph — was the PersonalFLOW quality-signal bottleneck (16 SCCs at baseline). The dominant SCC was a **136-file mega-tangle** spanning essentially the entire `services/kg` + `repositories` + `types` layer.

The non-obvious finding: that SCC was held together **entirely by type-only import edges**, not runtime ones. The implementation (value) layer underneath was already a DAG. Three classes of type edge welded the cluster together:

1. **Barrel back-imports** — `.types` files pulling `ServiceResult` / `Entity` through barrels that transitively re-export implementation modules.
2. **Facade type aliases** — `export type EntityService = EntityServiceFacade` (and `Pick<…>` variants) in `.types` leaves, which create a type-only edge from the leaf back into the facade *implementation* module.
3. **DI class references** — concrete service classes (`RelationshipServiceFacade`, etc.) used as dependency-injection field types, importing the impl module for a shape.

Type-only edges are invisible at runtime but sentrux/Tarjan counts them, so the cluster stayed cyclic even though no value-level cycle existed.

## Decision

1. **`src/` is kept fully acyclic** (Tarjan: 0 non-trivial SCCs over the full, type-inclusive import graph). This is now a structural invariant to defend, not a one-time cleanup.
2. **`.types` leaves must not import implementation.** Shared types are hosted in the leaf module that owns/produces them (or a pure types leaf) and **re-exported from the former owner** to preserve the public import surface with zero consumer churn.
3. **Facade contracts are expressed as a hand-written structural `interface` that the facade `implements`** — *not* as `export type X = XFacade` or `Pick<XFacade, …>` — wherever the alias would close an import cycle. The `implements` clause makes drift a compile error while removing the leaf→impl back-edge.
4. **DI field types use minimal `*Like` structural interfaces** hosted in a leaf module, never concrete service-class references.

## Consequences

- **Enables:** acyclicity moved 16→4 SCCs and `src/` import depth fell 61→45 as a side effect; the quality signal rose 2762→3718. Facade/contract drift is caught at compile time via `implements`. No behavior change and no consumer churn — every relocated type is re-exported from its original module.
- **Constrains:** new facades and DI seams must follow the structural-interface-+-`implements` pattern rather than the otherwise-preferred `type X = XFacade` alias (see the standing trade-off below). New `.types` files must target leaves, never barrels that re-export implementation.
- **Implies:** the acyclicity gain is fragile — a single new `export type X = XFacade` in a `.types` leaf, or a barrel back-import, can re-weld a large SCC. CI/sentrux acyclicity should be watched on structural PRs. Verify the metric delta against the *full* (type-inclusive) graph via a sentrux A/B, not a value-only cycle detector, which under-counts type/`.d.ts`/barrel edges.

## Alternatives considered

- **Keep `export type X = XFacade` facade aliases** (the drift-safe default established in prior work). Rejected *only* in cycle contexts: the alias is itself the type-only back-edge that forms the SCC. The structural-interface-+-`implements` form preserves the same drift-safety without the edge.
- **Break cycles by cutting individual edges inside the mega-cluster.** Rejected — sentrux counts SCCs, not edges, so cutting one back-path inside an embedded cluster moves the metric by zero until *every* remaining back-path is also cut. Only eliminating a whole standalone SCC drops the count, which is why the tangle had to be dissolved as a unit.
- **Suppress/ignore the acyclicity signal.** Rejected — the tangle was a real maintainability hazard (depth 61, whole-layer coupling), and the fix was a pure type-import move with no runtime risk.
