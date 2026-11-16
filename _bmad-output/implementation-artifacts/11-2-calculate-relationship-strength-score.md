# Story 11.2: Calculate Relationship Strength Score

---
final_revision: ae1af685c9dc4c997e7f934b809fc265fc62e3ad
---

Status: done

> Shipped as a Facts-First slice. Standing intent: `docs/05-implementation/11-2-relationship-strength-score/frame.md`;
> contract and facts (AC-001..AC-018): `contract.md` / `facts.yaml` beside it.
> Design: `replica/architecture.md` "Score formula (M12)" (branch `docs/attio-recon`).

## Story

As a user,
I want to see a relationship strength score for each contact,
So that I can identify strong relationships and those needing attention.

## Acceptance Criteria (epic) and the facts that prove them

1. A contact profile shows a 0-100 score with a band. Proven by AC-016 (header chip) and AC-001..AC-004 (formula).
2. Hover/click shows the contributing factors (recency, frequency, meetings). Proven by AC-016 (reasons popover) and AC-005 (components stored).
3. Frequent recent interaction scores higher. Proven by AC-003 (monotonicity property tests).
4. No interaction for months scores low with a "Neglected" indicator. Proven by AC-001 (cold band) and AC-016/AC-017 (copy).
5. The contact list can be sorted by relationship strength. Proven by AC-014, AC-015.
6. **Deferred:** "filter to needs attention". The brief for this slice is sort only; see the frame's Out-of-scope.

## Dev notes

- `relationship_scores` satellite (migration `20261018300000`), `RelationshipScoreRepository`, pure `relationshipStrengthScoring`, `RelationshipScoreService`, `RelationshipScoreScheduler` (AD-19).
- IPC: `kg:strength:get`, `kg:strength:recompute`, and a batch `kg:strength:list` for the table column.
- UI: `components/RelationshipStrength/*`, `ContactTable/strengthColumn.tsx`, one chip line in `ContactDetailLoadedView`.
