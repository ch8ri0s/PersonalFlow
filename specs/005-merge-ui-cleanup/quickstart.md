# Quickstart: Merge UI Cleanup

**Feature**: 005-merge-ui-cleanup
**Date**: 2025-12-08

## Overview

This guide provides implementation steps for the Merge UI Cleanup feature, which:
1. Ensures views automatically refresh after merge operations
2. Removes the batch session button/feature
3. Simplifies duplicate group cards to show one consolidated entry per group

## Prerequisites

```bash
# Ensure you're on the feature branch
git checkout 005-merge-ui-cleanup

# Install dependencies
npm install

# Verify current state
npm run typecheck
npm run lint
```

## Implementation Order

### Phase 1: Remove Batch Session Feature (FR-006)

**Step 1.1: Remove Batch Session Button**
```
File: src/renderer/src/components/DuplicateManagement/components/DuplicateListControls.tsx
Action: Remove the "Start Batch Review" button (lines ~156-167)
Action: Remove the onStartBatchReview prop and related imports
```

**Step 1.2: Clean Up Hook State**
```
File: src/renderer/src/components/DuplicateManagement/hooks/useDuplicateListState.ts
Action: Remove handleStartBatchReview callback
Action: Remove batch-related state and logic
```

**Step 1.3: Remove from Parent Hook**
```
File: src/renderer/src/hooks/useDuplicateDetection.ts
Action: Remove createBatch() method
Action: Remove batch session state
Action: Keep other methods intact
```

**Step 1.4: Update Route Configuration**
```
File: src/renderer/src/layout/AppRoutes.tsx
Action: Remove /batch-review/:batchId route (or redirect to /duplicates)
```

**Step 1.5: Clean Up Translations**
```
Files: src/renderer/src/i18n/locales/en.json, fr.json
Action: Remove duplicates.actions.startBatchReview key
Action: Remove any batch-related translation keys
```

### Phase 2: Simplify Duplicate Group Cards (FR-004, FR-005, FR-007)

**Step 2.1: Redesign Card Component**
```
File: src/renderer/src/components/DuplicateManagement/components/DuplicateGroupCard.tsx
Action: Simplify to 3-row layout:
  - Row 1: Status badge + representative name + duplicate count
  - Row 2: Confidence percentage + detection date
  - Row 3: Variation indicator (if names differ) + click indicator
Action: Remove entity type badge, detection method badge
Action: Remove member list display
Action: Constrain max-height to 120px
```

**Step 2.2: Add Name Variation Logic**
```typescript
// Helper to detect name variations
const hasNameVariations = (members: DuplicateGroupMember[]): boolean => {
  const names = members.map(m => m.display_name.toLowerCase());
  return new Set(names).size > 1;
};

// Get representative name (most complete)
const getRepresentativeName = (members: DuplicateGroupMember[]): string => {
  return members.reduce((best, current) =>
    current.display_name.length > best.display_name.length ? current : best
  ).display_name;
};
```

### Phase 3: Enhance View Refresh (FR-001, FR-002, FR-003)

**Step 3.1: Verify Existing Refresh**
```
File: src/renderer/src/pages/Duplicates.tsx
Verify: handleMergeSuccess already calls setRefreshKey
Verify: handleConfirmUndo already refreshes both keys
Verify: handleNWayMergeComplete already refreshes both keys
```

**Step 3.2: Add Success Notification (FR-008)**
```
File: src/renderer/src/pages/Duplicates.tsx
Verify: useMergeNotifications.showMergeSuccess() is called
Ensure: Notification is non-blocking (toast style)
```

**Step 3.3: Add Retry on Refresh Failure (FR-009)**
```typescript
// In DuplicateListView or useDuplicateListState
const [refreshError, setRefreshError] = useState<string | null>(null);

const handleRetryRefresh = useCallback(() => {
  setRefreshError(null);
  // Re-trigger data fetch
}, []);
```

### Phase 4: Testing

**Step 4.1: Unit Tests for Card**
```bash
# Create test file
touch tests/unit/components/DuplicateManagement/DuplicateGroupCard.test.tsx

# Test cases:
# - Card renders with representative name
# - Card shows correct duplicate count
# - Card respects 120px max height
# - Name variation indicator appears when names differ
# - Click handler triggers selection
```

**Step 4.2: E2E Tests for Refresh**
```bash
# Test cases:
# - After merge, duplicate list refreshes
# - After merge, resolved group disappears
# - Success notification appears
# - Views update within 2 seconds
```

## Verification Commands

```bash
# Type checking
npm run typecheck

# Linting
npm run lint

# Unit tests
npm run test:unit

# E2E tests (if available)
npm run test:e2e

# Visual verification
npm run dev
# Navigate to /duplicates and verify:
# - No batch session button
# - Cards are simplified
# - Merge triggers refresh
```

## Key Files Summary

| File | Change Type |
|------|-------------|
| `DuplicateListControls.tsx` | MODIFY - Remove batch button |
| `useDuplicateListState.ts` | MODIFY - Remove batch handler |
| `useDuplicateDetection.ts` | MODIFY - Remove batch methods |
| `DuplicateGroupCard.tsx` | MODIFY - Simplify card design |
| `AppRoutes.tsx` | MODIFY - Remove batch route |
| `en.json`, `fr.json` | MODIFY - Remove batch translations |
| `DuplicateGroupCard.test.tsx` | ADD - Unit tests |

## Success Criteria Checklist

- [ ] SC-001: Views refresh within 2 seconds of merge
- [ ] SC-002: Review workflow is faster (qualitative)
- [ ] SC-003: Cards use max 120px vertical space
- [ ] SC-004: 40% fewer UI elements (count before/after)
- [ ] SC-005: View state is consistent after merge
- [ ] SC-006: Groups identifiable within 3 seconds (qualitative)
