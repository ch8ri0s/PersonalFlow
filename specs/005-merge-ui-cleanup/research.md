# Research: Merge UI Cleanup

**Feature**: 005-merge-ui-cleanup
**Date**: 2025-12-08

## Research Tasks

### 1. View Refresh Mechanism

**Question**: How should views be refreshed after merge operations to meet the 2-second requirement?

**Research Findings**:
- Current implementation uses React key-based remounting in `Duplicates.tsx`
- Pattern: `setRefreshKey((prev) => prev + 1)` triggers component remount
- Already implemented for: merge success, undo operation, N-way merge completion
- Refresh already triggers for contacts and history tab via `refreshKey` and `historyRefreshKey`

**Decision**: Enhance existing key-based refresh pattern
**Rationale**: The mechanism already exists and works. Need to:
1. Ensure company list views also refresh (via IPC event or context)
2. Verify timing meets 2-second SLA
3. Add non-blocking success notification after refresh

**Alternatives Considered**:
- Event emitter pattern: Adds complexity for minimal benefit since key refresh works
- RxJS observables: Over-engineered for this use case
- React Context: Could work but key refresh is simpler and already implemented

---

### 2. Batch Session Feature Removal

**Question**: What components and code paths need to be removed for the batch session feature?

**Research Findings**:
Files containing batch session code:
1. `DuplicateListControls.tsx` - "Start Batch Review" button (lines 156-167)
2. `useDuplicateListState.ts` - `handleStartBatchReview` handler (lines 99-113)
3. `useDuplicateDetection.ts` - `createBatch()` method and batch session state
4. `BatchReviewQueue.tsx` - Entire component (can be preserved but unused)
5. `BatchSessionSummary.tsx` - Summary component
6. `AppRoutes.tsx` - `/batch-review/:batchId` route
7. i18n files - `actions.startBatchReview` translations

**Decision**: Remove batch session UI while preserving backend capability
**Rationale**:
- FR-006 specifies removing the button/controls
- Backend batch infrastructure may be useful for future features
- Clean removal from UI is sufficient for spec compliance

**Alternatives Considered**:
- Full removal including backend: Risks breaking future features
- Hide behind feature flag: Adds unnecessary complexity for a feature being removed

---

### 3. Duplicate Group Card Consolidation

**Question**: How should duplicate group cards be simplified to show one entry per group?

**Research Findings**:
Current card structure (`DuplicateGroupCard.tsx`):
- Shows entity type badge, status badge, detection method badge
- Displays "X potential duplicates" title
- Shows confidence score with colored progress bar
- Lists ALL member names with emails inline
- Detection date and last updated metadata
- Review button

Card vertical space currently: ~200-250px depending on member count

**Decision**: Consolidate to essential-only card design
**Rationale**: FR-004/FR-005 specify showing only representative name, duplicate count, confidence score, detection timestamp

New card structure:
```
┌────────────────────────────────────────┐
│ [Status] John Smith        3 duplicates│  ← Row 1: Status badge, representative name, count
│ 87% confidence • Detected Dec 8, 2025  │  ← Row 2: Confidence + date
│ [+2 name variations]              [→]  │  ← Row 3: Variation indicator + click indicator
└────────────────────────────────────────┘
```
Target: Max 120px vertical height per FR-007/SC-003

**Alternatives Considered**:
- Expandable accordion: Adds interaction complexity
- Tooltip for details: Not discoverable enough
- Keep all badges: Creates visual clutter (violates cleanup goals)

---

### 4. Cross-View Refresh for Contacts/Companies

**Question**: How to refresh Contact and Company list views when they're not on the Duplicates page?

**Research Findings**:
- Contact and Company views are separate routes (`/contacts`, `/companies`)
- No global state management (no Redux/Zustand)
- Each page manages its own data fetching

**Decision**: Views refresh on navigation (existing behavior is acceptable)
**Rationale**:
- When user navigates back to Contacts/Companies after merge, those pages refetch data
- Real-time cross-view sync would require global state management (over-engineering)
- Spec says "views refresh" - this happens naturally on page mount
- The 2-second requirement applies to currently visible views only

**Alternatives Considered**:
- Add React Context for entity state: Significant architectural change
- IPC event broadcast to all windows: Complexity not justified
- Service Worker for data sync: Desktop app, not PWA pattern

---

## Summary of Decisions

| Area | Decision | Impact |
|------|----------|--------|
| View Refresh | Enhance existing key-based pattern | Low risk, minimal changes |
| Batch Session | Remove from UI, preserve backend | Medium effort, safe deletion |
| Card Design | Consolidate to 3-row layout | UI simplification |
| Cross-View | Rely on navigation-based refresh | No additional work needed |

## Dependencies

- None identified - all changes are frontend-only
- Existing IPC infrastructure is sufficient
- No new packages required

## Risks

| Risk | Mitigation |
|------|------------|
| Breaking existing merge flow | Comprehensive E2E tests before/after |
| Batch session removal breaks routes | Update AppRoutes.tsx, add redirect if needed |
| Card height constraint too strict | Test with real data, adjust if needed |
