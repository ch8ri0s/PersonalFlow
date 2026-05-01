---
epicNumber: 43
title: 'Replay-Based Merge Undo'
status: 'deferred'
dependencies: [40]
sourceFile: 'epics-observation-sourced.md'
---

> **DEFERRED.** Resume when Epic 40 has been in production ≥4 weeks AND no NFR violations are observed.

## Epic 43: (Deferred) Replay-Based Merge Undo

**Status:** Deferred placeholder. No stories in this iteration.

**FRs covered:** FR-OS9 (deferred)

**Trigger condition to open this epic:** Epic 40 has been in production for ≥ 4 weeks AND no NFR1/NFR2/NFR3 violations have been observed AND a stakeholder has explicitly requested replacing snapshot-based undo.

**When opened, the epic will decompose FR9 into stories covering:**

- A `materializePastEntity(entityId, beforeObservationId)` function that walks the audit log _up to but not including_ a given merge's observations and produces the pre-merge entity state
- A refactor of the existing merge-undo IPC handler to call `materializePastEntity` instead of reading from `ContactSnapshotRepository`
- Deprecation and eventual removal of `ContactSnapshotRepository` and its associated migration-history snapshot column
- Migration tooling to drain any in-flight snapshot-based undo records before the new path takes over

**Not in scope yet:** Writing those stories. This epic exists in the doc solely to prevent FR9 from being silently forgotten. See the "First-Principles Alternative Considered" section above for a competing proposal that would fold this work into Epic 40 instead of deferring it.

**Requirements covered (when opened):** FR9
