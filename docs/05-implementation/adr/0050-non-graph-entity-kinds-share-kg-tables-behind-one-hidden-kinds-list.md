# ADR-0050: Non-graph entity kinds share the KG tables behind one hidden-kinds list

**Status:** Accepted
**Date:** 2026-10-18
**PR:** #988

## Context

Tasks (Attio recon M9) have to attach to Contacts and Companies, be soft-deleted and audited like every other record, and move with a contact when two contacts are merged. Storing them as entities (`Task`) with a relation (`task_for`) gets all of that from the existing KG machinery. The cost is that a task is not part of the relationship network the user sees. If nothing changes, every Task node and `task_for` edge shows up in graph views, shortest-path and between-entity path finding, degree and network stats, dedup candidates and global search, because each of those reads `entities` / `relations` directly. Those reads are spread across several repositories (`GraphConnectionRepository`, `RelationGraphRepository`, `RelationQueryRepository`, `RelationStatsRepository`, `EntityQueryRepository`), the recursive-CTE query builders, and the search services. No single read path covers them all.

`ENTITY_KINDS` and `RelationType` are closed unions (AD-15), so adding the kind is a reviewed change, not an ad-hoc string.

## Decision

- `Task` joins `ENTITY_KINDS` and `task_for` joins `RelationType`, with `isTask` and `EntityType` support. No migration: `entities.type` and `relations.relation_type` have no CHECK constraint.
- The kinds and relation types that live in the graph tables but must stay out of graph-facing surfaces are listed once, in `src/types/kg/hiddenKinds.ts` (`HIDDEN_ENTITY_TYPES`, `HIDDEN_RELATION_TYPES`). The file holds plain constants plus SQL-fragment helpers (`visibleRelationTypeSql`, `visibleEntityTypeSql`) and predicates (`isHiddenEntityType`, `isHiddenRelationType`, `withoutHiddenRelations`). It imports no services, so repositories can use it without breaking the layer order.
- Every graph-facing read (network CTEs, entity network, graph edges, traverse, degree/stats, path finders, keyword/FTS/hybrid search, dedup candidates) applies the filter at its own query.
- Relation reads that feed **merge and transfer** (`RelationRepository.getEntityRelationsByDirection`) stay unfiltered on purpose, so merging two contacts still carries their `task_for` links to the survivor.
- Tasks are created and changed only through the dedicated `kg:task:*` channels and `TaskService` (`src/services/kg/tasks/`). The generic `kg:entity:*` / `kg:relation:*` Zod schemas are not widened to accept `Task` or `task_for`.
- Tasks are never embedded (`Task` is not in `shouldGenerateEmbedding`), and `getSearchableFields('Task')` is empty.

## Consequences

- A new non-graph kind (for example notes or reminders, if they become entities) needs only an entry in `hiddenKinds.ts` for the existing filtered surfaces. A **new** graph-facing query has to call the helper itself, because nothing enforces it centrally. `tests/integration/kg/task-graph-exclusions.test.ts` is the regression net, and new surfaces should be added to it.
- Any new merge, transfer or cascade path must not use the visibility helpers, or records will be lost when entities are merged.
- `RelationGraphRepository`'s `traverseFromEntity`, `getEntityNetwork` and `findBetweenEntities` were left unpatched because they have no production caller outside the repository facade. Wiring one of them up later means adding the filter first.
- Keeping task writes off the generic entity and relation channels means generic tools (MCP, import, the agent surface) cannot create tasks until they are given an explicit path through `TaskService`.

## Alternatives considered

- **A separate `tasks` table.** Rejected because it would mean rebuilding soft-delete, audit, merge transfer and record linking that the KG tables already provide.
- **A per-row "hidden" flag or a SQL view over `relations`.** Rejected because it would need a migration and touch every writer. A view would also have to be adopted by every reader anyway, which is the same per-read sweep with more schema behind it.
- **Widening the generic `kg:entity:*` channels.** Rejected because tasks could then be created without the due-date and link validation in `TaskService`.
