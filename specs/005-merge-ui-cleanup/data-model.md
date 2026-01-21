# Data Model: Merge UI Cleanup

**Feature**: 005-merge-ui-cleanup
**Date**: 2025-12-08

## Overview

This feature is a UI cleanup with no new data model requirements. All existing data structures remain unchanged.

## Existing Data Structures (No Changes)

### DuplicateGroup Interface
```typescript
// From src/contracts/dedup/duplicate-detection.contract.ts
interface DuplicateGroup {
  id: string;
  entity_type: string;
  status: 'pending' | 'reviewed' | 'merged' | 'dismissed';
  confidence: number;
  detection_method: 'vector' | 'fuzzy' | 'manual';
  detected_at: string;
  updated_at: string;
  members: DuplicateGroupMember[];
}

interface DuplicateGroupMember {
  entity_id: string;
  display_name: string;
  email?: string;
  confidence_contribution: number;
}
```

### MergeHistory Interface
```typescript
// From src/contracts/dedup/merge-operations.contract.ts
interface MergeHistory {
  id: string;
  merged_entity_id: string;
  source_entity_ids: string[];
  merge_timestamp: string;
  is_undone: boolean;
  undo_timestamp?: string;
}
```

## UI State Changes

### Removed State (Batch Session)

The following state will be removed from hooks:

```typescript
// REMOVE from useDuplicateDetection.ts
interface BatchSession {
  id: string;
  groupIds: string[];
  currentIndex: number;
  decisions: BatchDecision[];
}

// REMOVE: createBatch(), getBatchQueue(), recordBatchDecision()
```

### Simplified Card Display State

The `DuplicateGroupCard` component will use existing data but display less:

**Before** (displayed all):
- entity_type badge
- status badge
- detection_method badge
- confidence score + progress bar
- detected_at date
- updated_at date
- ALL member names with emails

**After** (display only):
- status badge (inline with name)
- representative display_name (first member or most complete)
- duplicate count (`members.length`)
- confidence percentage (no progress bar)
- detected_at date
- variation indicator if names differ

## Database Schema

**No changes required.** All existing tables remain:
- `entities`
- `relations`
- `observations`
- `duplicate_groups`
- `duplicate_group_members`
- `merge_history`
- `contact_snapshots`

## API Contracts

**No changes required.** All existing IPC channels remain:
- `duplicate:get-groups`
- `duplicate:get-group`
- `duplicate:mark-reviewed`
- `duplicate:dismiss`
- `merge:execute`
- `merge:undo`
- `merge:get-history`

The batch session channels will become unused but can remain for backward compatibility:
- `duplicate:create-batch` (unused after UI removal)
- `duplicate:get-batch-queue` (unused after UI removal)
