# API Contracts: Dedup and Merge Optimization

This directory contains TypeScript + Zod contracts defining the IPC communication layer between the Electron renderer (React frontend) and main process (Node.js backend) for duplicate detection and merging functionality.

## Contract Files

### 1. `duplicate-detection.contract.ts`

**Purpose**: Duplicate detection, group management, and batch review

**IPC Channels**:

| Channel | Description | Request | Response |
|---------|-------------|---------|----------|
| `duplicate:find-all` | Detect all duplicates for entity type | `FindAllDuplicatesRequest` | `FindAllDuplicatesResponse` |
| `duplicate:find-for-entity` | Find duplicates for specific entity | `FindDuplicatesForEntityRequest` | `FindDuplicatesForEntityResponse` |
| `duplicate:get-groups` | Get duplicate groups with filtering | `GetDuplicateGroupsRequest` | `GetDuplicateGroupsResponse` |
| `duplicate:get-group` | Get single duplicate group details | `GetDuplicateGroupRequest` | `GetDuplicateGroupResponse` |
| `duplicate:create-batch` | Create batch review session | `CreateBatchRequest` | `CreateBatchResponse` |
| `duplicate:get-batch-queue` | Get groups in batch queue | `GetBatchQueueRequest` | `GetBatchQueueResponse` |
| `duplicate:mark-reviewed` | Mark group as reviewed | `MarkReviewedRequest` | `MarkReviewedResponse` |
| `duplicate:dismiss` | Dismiss duplicate group | `DismissDuplicateRequest` | `DismissDuplicateResponse` |

**Key Types**:
- `DuplicateGroup` - Detected duplicate set with confidence score
- `DuplicateGroupMember` - Individual entity in a duplicate group
- `DetectionMethod` - `'vector' | 'fuzzy' | 'manual'`
- `DuplicateStatus` - `'pending' | 'reviewed' | 'merged' | 'skipped' | 'dismissed'`

---

### 2. `merge-operations.contract.ts`

**Purpose**: Field-level merging, undo functionality, and snapshot management

**IPC Channels**:

| Channel | Description | Request | Response |
|---------|-------------|---------|----------|
| `merge:preview` | Preview merge result without executing | `MergePreviewRequest` | `MergePreviewResponse` |
| `merge:execute` | Execute field-level merge | `MergeExecuteRequest` | `MergeExecuteResponse` |
| `merge:validate` | Validate field selections | `MergeValidateRequest` | `MergeValidateResponse` |
| `merge:undo` | Undo completed merge | `MergeUndoRequest` | `MergeUndoResponse` |
| `merge:can-undo` | Check if merge can be undone | `MergeCanUndoRequest` | `MergeCanUndoResponse` |
| `merge:get-history` | Get merge history for entity | `GetMergeHistoryRequest` | `GetMergeHistoryResponse` |
| `merge:get-recent` | Get recent merge operations | `GetRecentMergesRequest` | `GetRecentMergesResponse` |
| `merge:create-snapshot` | Manually create entity snapshot | `CreateSnapshotRequest` | `CreateSnapshotResponse` |
| `merge:get-snapshots` | Get snapshots for entity | `GetSnapshotsRequest` | `GetSnapshotsResponse` |
| `merge:restore-from-snapshot` | Restore entity to snapshot state | `RestoreFromSnapshotRequest` | `RestoreFromSnapshotResponse` |

**Key Types**:
- `MergeHistory` - Audit record of merge operation
- `ContactSnapshot` - Pre-merge entity state
- `FieldSelections` - Field name → source entity ID mapping
- `RelationshipHandling` - Strategy for merging relationships
- `MergeStrategy` - `'manual' | 'auto' | 'ai_assisted'`

---

## Usage Examples

### Frontend (React Component)

```typescript
import { DUPLICATE_CHANNELS, FindAllDuplicatesRequest } from './contracts/duplicate-detection.contract';
import { MERGE_CHANNELS, MergeExecuteRequest } from './contracts/merge-operations.contract';

// Detect duplicates
const request: FindAllDuplicatesRequest = {
  entity_type: 'Contact',
  options: {
    threshold: 0.85,
    detection_method: 'vector',
    create_groups: true,
  },
};

const response = await window.electron.invoke(DUPLICATE_CHANNELS.FIND_ALL, request);
console.log(`Found ${response.data.total_groups} duplicate groups`);

// Execute merge
const mergeRequest: MergeExecuteRequest = {
  source_entity_ids: ['contact_001', 'contact_002'],
  field_selections: {
    firstName: 'contact_001',  // Choose "John" from contact_001
    email: 'contact_002',      // Choose newer email from contact_002
  },
  relationship_handling: {
    emails: 'merge_all',
    phones: 'merge_all',
    companies: 'keep_primary',
  },
};

const mergeResponse = await window.electron.invoke(MERGE_CHANNELS.EXECUTE, mergeRequest);
console.log(`Merged entity ID: ${mergeResponse.data.merged_entity.id}`);
```

### Backend (IPC Handler)

```typescript
import { ipcMain } from 'electron';
import { DUPLICATE_CHANNELS, FindAllDuplicatesRequestSchema } from './contracts/duplicate-detection.contract';
import { DuplicateService } from './services/DuplicateService';

// Register handler
ipcMain.handle(DUPLICATE_CHANNELS.FIND_ALL, async (event, request) => {
  // Validate request
  const validated = FindAllDuplicatesRequestSchema.parse(request);

  try {
    // Execute detection
    const result = await duplicateService.findAllDuplicates(
      validated.entity_type,
      validated.options
    );

    // Return response
    return {
      success: true,
      data: result,
    };
  } catch (error) {
    return {
      success: false,
      error: error.message,
    };
  }
});
```

---

## Validation with Zod

All request/response types are validated using Zod schemas:

```typescript
import { FindAllDuplicatesRequestSchema } from './duplicate-detection.contract';

// Valid request
const validRequest = {
  entity_type: 'Contact',
  options: { threshold: 0.85 },
};

FindAllDuplicatesRequestSchema.parse(validRequest);  // ✅ Passes

// Invalid request
const invalidRequest = {
  entity_type: 'InvalidType',
  options: { threshold: 1.5 },  // threshold > 1.0
};

FindAllDuplicatesRequestSchema.parse(invalidRequest);  // ❌ Throws ZodError
```

---

## Type Safety

Contracts provide end-to-end type safety:

```typescript
// Frontend knows exact request/response types
async function detectDuplicates(entityType: 'Contact' | 'Company') {
  const request: FindAllDuplicatesRequest = {
    entity_type: entityType,
    options: { threshold: 0.85 },
  };

  const response: FindAllDuplicatesResponse = await window.electron.invoke(
    DUPLICATE_CHANNELS.FIND_ALL,
    request
  );

  // TypeScript knows response.data has duplicate_groups property
  return response.data.duplicate_groups;
}
```

---

## Contract Versioning

Contracts follow semantic versioning:

1. **Major version**: Breaking changes to request/response structure
2. **Minor version**: Backward-compatible additions (new optional fields)
3. **Patch version**: Documentation updates, no schema changes

**Example**:
```typescript
// v1.0.0 - Initial contract
export const FindAllDuplicatesRequestSchema = z.object({
  entity_type: z.enum(['Contact', 'Company']),
});

// v1.1.0 - Added optional threshold (backward-compatible)
export const FindAllDuplicatesRequestSchema = z.object({
  entity_type: z.enum(['Contact', 'Company']),
  options: z.object({ threshold: z.number() }).optional(),  // NEW
});

// v2.0.0 - Made threshold required (BREAKING)
export const FindAllDuplicatesRequestSchema = z.object({
  entity_type: z.enum(['Contact', 'Company']),
  options: z.object({ threshold: z.number() }),  // REQUIRED
});
```

---

## Testing Contracts

Use Zod's built-in testing utilities:

```typescript
import { describe, it, expect } from 'vitest';
import { FindAllDuplicatesRequestSchema } from './duplicate-detection.contract';

describe('FindAllDuplicatesRequest', () => {
  it('should validate correct request', () => {
    const request = {
      entity_type: 'Contact',
      options: { threshold: 0.85 },
    };

    expect(() => FindAllDuplicatesRequestSchema.parse(request)).not.toThrow();
  });

  it('should reject invalid entity type', () => {
    const request = {
      entity_type: 'InvalidType',
    };

    expect(() => FindAllDuplicatesRequestSchema.parse(request)).toThrow();
  });

  it('should reject threshold > 1.0', () => {
    const request = {
      entity_type: 'Contact',
      options: { threshold: 1.5 },
    };

    expect(() => FindAllDuplicatesRequestSchema.parse(request)).toThrow();
  });
});
```

---

## Next Steps

1. Implement IPC handlers in `/src/electron/handlers/duplicateHandlers.ts`
2. Implement services in `/src/services/kg/workflows/`
3. Create React components using these contracts
4. Write integration tests for end-to-end workflows
