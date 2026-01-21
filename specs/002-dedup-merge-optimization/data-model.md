# Data Model: Dedup and Merge Optimization

**Feature**: Dedup and Merge Optimization
**Date**: 2025-01-16
**Status**: Phase 1 Design

## 1. Entity Overview

This feature introduces **3 new entities** to support duplicate review, field-level merging, and undo functionality:

| Entity | Purpose | Lifecycle |
|--------|---------|-----------|
| **DuplicateGroup** | Tracks sets of potentially duplicate contacts | Created by detection, deleted after merge/dismiss |
| **MergeHistory** | Audit trail for all merge operations | Retained indefinitely for compliance |
| **ContactSnapshot** | Pre-merge state preservation | Created before merge, used for undo |

---

## 2. Database Schema

### 2.1 duplicate_groups Table

**Purpose**: Store detected duplicate contact sets with confidence scores and review status

```sql
CREATE TABLE duplicate_groups (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL DEFAULT 'Contact',  -- Contact or Company
  confidence_score REAL NOT NULL,               -- 0.0-1.0 (e.g., 0.87 = 87%)
  detection_method TEXT NOT NULL,               -- 'vector' | 'fuzzy' | 'manual'
  status TEXT NOT NULL DEFAULT 'pending',       -- 'pending' | 'reviewed' | 'merged' | 'skipped' | 'dismissed'

  -- Review metadata
  reviewed_at DATETIME,
  reviewed_by TEXT,
  review_decision TEXT,                         -- 'merge' | 'skip' | 'not_duplicate'
  review_notes TEXT,                            -- Optional user notes

  -- Timestamps
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

  -- Batch review
  batch_id TEXT,                                -- Group related duplicates for sequential review
  priority INTEGER DEFAULT 0,                   -- Higher priority = review first (based on confidence)

  -- Indexes
  CONSTRAINT chk_confidence_score CHECK (confidence_score >= 0.0 AND confidence_score <= 1.0),
  CONSTRAINT chk_detection_method CHECK (detection_method IN ('vector', 'fuzzy', 'manual')),
  CONSTRAINT chk_status CHECK (status IN ('pending', 'reviewed', 'merged', 'skipped', 'dismissed'))
);

CREATE INDEX idx_duplicate_groups_status ON duplicate_groups(status);
CREATE INDEX idx_duplicate_groups_confidence ON duplicate_groups(confidence_score DESC);
CREATE INDEX idx_duplicate_groups_created_at ON duplicate_groups(created_at DESC);
CREATE INDEX idx_duplicate_groups_batch_id ON duplicate_groups(batch_id);
CREATE INDEX idx_duplicate_groups_entity_type ON duplicate_groups(entity_type);
```

**Field Details**:

| Field | Type | Description | Example |
|-------|------|-------------|---------|
| `id` | TEXT | UUID primary key | `'dup_abc123'` |
| `entity_type` | TEXT | Entity type being compared | `'Contact'` or `'Company'` |
| `confidence_score` | REAL | AI/fuzzy confidence (0-1) | `0.87` (87% match) |
| `detection_method` | TEXT | How duplicates were found | `'vector'`, `'fuzzy'`, `'manual'` |
| `status` | TEXT | Review workflow state | `'pending'` → `'merged'` |
| `reviewed_at` | DATETIME | When user made decision | `'2025-01-16 14:30:00'` |
| `reviewed_by` | TEXT | User ID who reviewed | `'user_123'` |
| `review_decision` | TEXT | User's decision | `'merge'`, `'skip'`, `'not_duplicate'` |
| `review_notes` | TEXT | Optional explanation | `'Same person, different companies'` |
| `batch_id` | TEXT | Batch review grouping | `'batch_456'` |
| `priority` | INTEGER | Review order (high first) | `87` (from confidence score) |

**Status Transitions**:
```
pending → reviewed (user makes decision)
reviewed → merged (merge executed)
reviewed → skipped (user skips for now)
reviewed → dismissed (not a duplicate)
```

---

### 2.2 duplicate_group_members Table

**Purpose**: Many-to-many relationship between duplicate groups and entities

```sql
CREATE TABLE duplicate_group_members (
  id TEXT PRIMARY KEY,
  duplicate_group_id TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  field_scores JSON,                            -- Field-level similarity scores
  is_representative INTEGER DEFAULT 0,          -- 1 if this is the cluster representative

  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (duplicate_group_id) REFERENCES duplicate_groups(id) ON DELETE CASCADE,
  FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE,

  UNIQUE(duplicate_group_id, entity_id)
);

CREATE INDEX idx_duplicate_group_members_group ON duplicate_group_members(duplicate_group_id);
CREATE INDEX idx_duplicate_group_members_entity ON duplicate_group_members(entity_id);
```

**Field Details**:

| Field | Type | Description | Example |
|-------|------|-------------|---------|
| `duplicate_group_id` | TEXT | Foreign key to duplicate_groups | `'dup_abc123'` |
| `entity_id` | TEXT | Foreign key to entities | `'contact_xyz789'` |
| `field_scores` | JSON | Per-field similarity breakdown | `{"email": 1.0, "firstName": 0.75, "lastName": 1.0}` |
| `is_representative` | INTEGER | Cluster representative flag | `1` (true) or `0` (false) |

**Example Data**:
```json
Duplicate Group: dup_abc123 (confidence: 0.87)
Members:
  - contact_001: {email: 1.0, firstName: 0.75, lastName: 1.0, phone: 0.0} (representative)
  - contact_002: {email: 1.0, firstName: 1.0, lastName: 0.90, phone: 1.0}
```

---

### 2.3 merge_history Table

**Purpose**: Complete audit trail for all merge operations (supports undo and compliance)

```sql
CREATE TABLE merge_history (
  id TEXT PRIMARY KEY,

  -- Source entities (deleted/archived after merge)
  source_entity_ids TEXT NOT NULL,              -- JSON array: ['contact_001', 'contact_002']
  source_entity_type TEXT NOT NULL,             -- 'Contact' | 'Company'

  -- Target entity (result of merge)
  target_entity_id TEXT NOT NULL,

  -- Merge selections
  field_selections JSON NOT NULL,               -- {field: sourceEntityId} mapping
  relationship_handling JSON,                   -- How relationships were merged

  -- Metadata
  merged_by TEXT NOT NULL,                      -- User who performed merge
  merged_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  merge_strategy TEXT DEFAULT 'manual',         -- 'manual' | 'auto' | 'ai_assisted'

  -- Undo support
  is_undone INTEGER DEFAULT 0,
  undone_at DATETIME,
  undone_by TEXT,
  undo_reason TEXT,

  -- Audit trail
  duplicate_group_id TEXT,                      -- Link to original duplicate detection

  FOREIGN KEY (target_entity_id) REFERENCES entities(id),
  FOREIGN KEY (duplicate_group_id) REFERENCES duplicate_groups(id)
);

CREATE INDEX idx_merge_history_target ON merge_history(target_entity_id);
CREATE INDEX idx_merge_history_merged_at ON merge_history(merged_at DESC);
CREATE INDEX idx_merge_history_merged_by ON merge_history(merged_by);
CREATE INDEX idx_merge_history_is_undone ON merge_history(is_undone);
CREATE INDEX idx_merge_history_duplicate_group ON merge_history(duplicate_group_id);
```

**Field Details**:

| Field | Type | Description | Example |
|-------|------|-------------|---------|
| `source_entity_ids` | TEXT | JSON array of merged entities | `'["contact_001", "contact_002"]'` |
| `source_entity_type` | TEXT | Entity type | `'Contact'` |
| `target_entity_id` | TEXT | Resulting merged entity | `'contact_003'` |
| `field_selections` | JSON | User's field-by-field choices | `{"firstName": "contact_001", "email": "contact_002"}` |
| `relationship_handling` | JSON | How relations were merged | `{"emails": "merge_all", "phones": "keep_primary"}` |
| `merged_by` | TEXT | User ID | `'user_123'` |
| `merge_strategy` | TEXT | How merge was performed | `'manual'`, `'auto'`, `'ai_assisted'` |
| `is_undone` | INTEGER | Undo flag | `0` (active) or `1` (undone) |

**Example Data**:
```json
{
  "id": "merge_abc123",
  "source_entity_ids": ["contact_001", "contact_002"],
  "source_entity_type": "Contact",
  "target_entity_id": "contact_003",
  "field_selections": {
    "firstName": "contact_001",  // Chose "John" over "Jon"
    "lastName": "contact_001",   // Both same, picked first
    "email": "contact_002",      // Chose newer email
    "phone": "contact_001",      // Chose primary phone
    "company": "contact_002"     // Chose current company
  },
  "relationship_handling": {
    "emails": "merge_all",       // Keep all unique emails
    "phones": "merge_all",       // Keep all unique phones
    "companies": "keep_primary"  // Keep one company relationship
  },
  "merged_by": "user_123",
  "merged_at": "2025-01-16T14:30:00Z",
  "merge_strategy": "manual",
  "is_undone": 0
}
```

---

### 2.4 contact_snapshots Table

**Purpose**: Preserve exact entity state before merge for undo functionality

```sql
CREATE TABLE contact_snapshots (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  entity_type TEXT NOT NULL DEFAULT 'Contact',

  -- Snapshot data
  snapshot_data JSON NOT NULL,                  -- Complete entity properties
  snapshot_relationships JSON,                  -- Relationships at time of snapshot

  -- Metadata
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  snapshot_reason TEXT DEFAULT 'pre_merge',     -- 'pre_merge' | 'pre_update' | 'manual'

  -- Link to merge operation
  merge_history_id TEXT,

  -- TTL for automatic cleanup (optional)
  expires_at DATETIME,                          -- Auto-delete after 90 days

  FOREIGN KEY (entity_id) REFERENCES entities(id),
  FOREIGN KEY (merge_history_id) REFERENCES merge_history(id) ON DELETE CASCADE
);

CREATE INDEX idx_contact_snapshots_entity ON contact_snapshots(entity_id);
CREATE INDEX idx_contact_snapshots_merge_history ON contact_snapshots(merge_history_id);
CREATE INDEX idx_contact_snapshots_created_at ON contact_snapshots(created_at DESC);
CREATE INDEX idx_contact_snapshots_expires_at ON contact_snapshots(expires_at);
```

**Field Details**:

| Field | Type | Description | Example |
|-------|------|-------------|---------|
| `entity_id` | TEXT | Foreign key to entities | `'contact_001'` |
| `snapshot_data` | JSON | Full entity state (properties) | `{"firstName": "John", "lastName": "Doe", ...}` |
| `snapshot_relationships` | JSON | Related entities at snapshot time | `{"emails": [...], "phones": [...]}` |
| `snapshot_reason` | TEXT | Why snapshot was created | `'pre_merge'` |
| `merge_history_id` | TEXT | Link to merge operation | `'merge_abc123'` |
| `expires_at` | DATETIME | TTL for cleanup | `'2025-04-16 00:00:00'` (90 days) |

**Example Snapshot**:
```json
{
  "id": "snapshot_xyz789",
  "entity_id": "contact_001",
  "entity_type": "Contact",
  "snapshot_data": {
    "id": "contact_001",
    "type": "Contact",
    "firstName": "John",
    "lastName": "Doe",
    "email": "john@example.com",
    "phone": "+14155551234",
    "companyId": "company_abc",
    "bio": "Software engineer at Apple",
    "created_at": "2025-01-01T10:00:00Z",
    "updated_at": "2025-01-15T12:00:00Z"
  },
  "snapshot_relationships": {
    "emails": [
      {"id": "email_001", "address": "john@example.com", "is_primary": true}
    ],
    "phones": [
      {"id": "phone_001", "number": "+14155551234", "type": "mobile"}
    ],
    "companies": [
      {"id": "company_abc", "name": "Apple Inc.", "relationship_type": "works_at"}
    ]
  },
  "created_at": "2025-01-16T14:29:00Z",
  "snapshot_reason": "pre_merge",
  "merge_history_id": "merge_abc123",
  "expires_at": "2025-04-16T00:00:00Z"
}
```

---

## 3. Knowledge Graph Integration

### 3.1 Entity Types

All entities continue to use the core Knowledge Graph structure:

```sql
-- Existing entities table (no changes required)
CREATE TABLE entities (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,              -- 'Contact', 'Company', etc.
  name TEXT,
  properties JSON,
  embedding BLOB,
  confidence REAL DEFAULT 1.0,
  is_current INTEGER DEFAULT 1,
  -- ... other fields
);
```

**No schema changes** to the entities table are required.

### 3.2 Relationship Handling During Merge

**Strategy**: Preserve all unique relationships, mark duplicates

**Example**:
```
Contact A has:
  - email_001: john@work.com (primary)
  - phone_001: +1-415-555-1234 (mobile)
  - company_001: Apple Inc. (works_at)

Contact B has:
  - email_002: john@personal.com
  - phone_002: +1-555-555-6789 (home)
  - company_002: Apple Inc. (works_at)

After merge to Contact C:
  - email_001: john@work.com (primary)
  - email_002: john@personal.com
  - phone_001: +1-415-555-1234 (mobile)
  - phone_002: +1-555-555-6789 (home)
  - company_001: Apple Inc. (works_at) ← Deduplicated, only one kept
```

**Implementation**:
```typescript
// Merge relationships using existing services
await relationshipService.mergeRelationships(sourceIds, targetId, {
  deduplicateBy: ['email.address', 'phone.number', 'company.id'],
  preservePrimary: true,
  strategy: 'merge_all'
});
```

---

## 4. TypeScript Interfaces

### 4.1 DuplicateGroup

```typescript
interface DuplicateGroup {
  id: string;
  entityType: 'Contact' | 'Company';
  confidenceScore: number;                      // 0-1 scale
  detectionMethod: 'vector' | 'fuzzy' | 'manual';
  status: 'pending' | 'reviewed' | 'merged' | 'skipped' | 'dismissed';

  // Members
  members: DuplicateGroupMember[];

  // Review metadata
  reviewedAt?: Date;
  reviewedBy?: string;
  reviewDecision?: 'merge' | 'skip' | 'not_duplicate';
  reviewNotes?: string;

  // Batch review
  batchId?: string;
  priority: number;

  // Timestamps
  createdAt: Date;
  updatedAt: Date;
}

interface DuplicateGroupMember {
  id: string;
  duplicateGroupId: string;
  entityId: string;
  entity?: Entity;                              // Hydrated entity data
  fieldScores: Record<string, number>;          // Per-field similarity
  isRepresentative: boolean;
  createdAt: Date;
}
```

### 4.2 MergeHistory

```typescript
interface MergeHistory {
  id: string;

  // Source entities
  sourceEntityIds: string[];
  sourceEntityType: 'Contact' | 'Company';

  // Target entity
  targetEntityId: string;
  targetEntity?: Entity;                        // Hydrated result

  // Merge selections
  fieldSelections: Record<string, string>;      // {field: sourceEntityId}
  relationshipHandling: RelationshipMergeStrategy;

  // Metadata
  mergedBy: string;
  mergedAt: Date;
  mergeStrategy: 'manual' | 'auto' | 'ai_assisted';

  // Undo support
  isUndone: boolean;
  undoneAt?: Date;
  undoneBy?: string;
  undoReason?: string;

  // Audit
  duplicateGroupId?: string;
}

interface RelationshipMergeStrategy {
  emails: 'merge_all' | 'keep_primary' | 'manual';
  phones: 'merge_all' | 'keep_primary' | 'manual';
  companies: 'merge_all' | 'keep_primary' | 'manual';
  // ... other relationship types
}
```

### 4.3 ContactSnapshot

```typescript
interface ContactSnapshot {
  id: string;
  entityId: string;
  entityType: 'Contact' | 'Company';

  // Snapshot data
  snapshotData: Record<string, any>;            // Full entity properties
  snapshotRelationships?: SnapshotRelationships;

  // Metadata
  createdAt: Date;
  snapshotReason: 'pre_merge' | 'pre_update' | 'manual';

  // Link to merge
  mergeHistoryId?: string;

  // TTL
  expiresAt?: Date;
}

interface SnapshotRelationships {
  emails: Array<{id: string; address: string; is_primary: boolean}>;
  phones: Array<{id: string; number: string; type: string}>;
  companies: Array<{id: string; name: string; relationship_type: string}>;
  // ... other relationships
}
```

---

## 5. Repository Interfaces

### 5.1 DuplicateGroupRepository

```typescript
interface IDuplicateGroupRepository extends IRepository<DuplicateGroup> {
  // Find operations
  findByStatus(status: string): Promise<DuplicateGroup[]>;
  findByConfidenceRange(min: number, max: number): Promise<DuplicateGroup[]>;
  findByBatchId(batchId: string): Promise<DuplicateGroup[]>;
  findPendingOrderedByConfidence(limit?: number): Promise<DuplicateGroup[]>;

  // Batch operations
  createBatch(groups: DuplicateGroup[]): Promise<string>;  // Returns batchId

  // Member operations
  addMember(groupId: string, member: DuplicateGroupMember): Promise<void>;
  getMembers(groupId: string): Promise<DuplicateGroupMember[]>;
  getMembersWithEntities(groupId: string): Promise<DuplicateGroupMember[]>;  // Hydrated

  // Status updates
  markAsReviewed(groupId: string, decision: string, userId: string, notes?: string): Promise<void>;
  markAsMerged(groupId: string, mergeHistoryId: string): Promise<void>;
}
```

### 5.2 MergeHistoryRepository

```typescript
interface IMergeHistoryRepository extends IRepository<MergeHistory> {
  // Find operations
  findByTargetEntity(entityId: string): Promise<MergeHistory[]>;
  findBySourceEntity(entityId: string): Promise<MergeHistory[]>;
  findByUser(userId: string): Promise<MergeHistory[]>;
  findRecent(limit: number): Promise<MergeHistory[]>;
  findUndone(): Promise<MergeHistory[]>;

  // Undo operations
  markAsUndone(id: string, userId: string, reason?: string): Promise<void>;
  canUndo(id: string): Promise<boolean>;  // Check if undo is safe
}
```

### 5.3 ContactSnapshotRepository

```typescript
interface IContactSnapshotRepository extends IRepository<ContactSnapshot> {
  // Find operations
  findByEntity(entityId: string): Promise<ContactSnapshot[]>;
  findByMergeHistory(mergeHistoryId: string): Promise<ContactSnapshot[]>;
  findExpired(): Promise<ContactSnapshot[]>;

  // Create operations
  createPreMergeSnapshot(entityId: string, mergeHistoryId: string): Promise<ContactSnapshot>;
  createBulkSnapshots(entityIds: string[], mergeHistoryId: string): Promise<ContactSnapshot[]>;

  // Cleanup operations
  deleteExpired(): Promise<number>;  // Returns count deleted
  setExpiration(id: string, expiresAt: Date): Promise<void>;
}
```

---

## 6. Data Flow Examples

### 6.1 Duplicate Detection Flow

```typescript
// Step 1: Detect duplicates
const duplicates = await deduplicationService.findAllDuplicates(contacts, 'Contact');

// Step 2: Create duplicate groups
for (const cluster of duplicates.clusters) {
  const group = await duplicateGroupRepo.create({
    entityType: 'Contact',
    confidenceScore: cluster.averageSimilarity,
    detectionMethod: 'vector',
    status: 'pending',
    priority: Math.round(cluster.averageSimilarity * 100)
  });

  // Step 3: Add members
  for (const entity of cluster.entities) {
    await duplicateGroupRepo.addMember(group.id, {
      entityId: entity.id,
      fieldScores: entity.fieldScores,
      isRepresentative: entity.id === cluster.representative?.id
    });
  }
}
```

### 6.2 Merge Execution Flow

```typescript
// Step 1: Create snapshots of source entities
const snapshots = await snapshotRepo.createBulkSnapshots(
  ['contact_001', 'contact_002'],
  'merge_abc123'  // mergeHistoryId
);

// Step 2: Execute merge with field selections
const mergedEntity = await entityMergeService.merge({
  sourceIds: ['contact_001', 'contact_002'],
  fieldSelections: {
    firstName: 'contact_001',
    lastName: 'contact_001',
    email: 'contact_002',
    phone: 'contact_001'
  },
  relationshipStrategy: {
    emails: 'merge_all',
    phones: 'merge_all',
    companies: 'keep_primary'
  }
});

// Step 3: Create merge history record
await mergeHistoryRepo.create({
  sourceEntityIds: ['contact_001', 'contact_002'],
  sourceEntityType: 'Contact',
  targetEntityId: mergedEntity.id,
  fieldSelections: { /* ... */ },
  mergedBy: 'user_123',
  duplicateGroupId: 'dup_abc123'
});

// Step 4: Mark duplicate group as merged
await duplicateGroupRepo.markAsMerged('dup_abc123', 'merge_abc123');
```

### 6.3 Undo Merge Flow

```typescript
// Step 1: Find merge history
const mergeHistory = await mergeHistoryRepo.findById('merge_abc123');

// Step 2: Retrieve snapshots
const snapshots = await snapshotRepo.findByMergeHistory('merge_abc123');

// Step 3: Restore original entities from snapshots
for (const snapshot of snapshots) {
  await entityService.createEntity(snapshot.entityType, snapshot.snapshotData);

  // Restore relationships
  for (const [relType, relations] of Object.entries(snapshot.snapshotRelationships)) {
    for (const relation of relations) {
      await relationshipService.createRelation(snapshot.entityId, relation.id, relType, relation);
    }
  }
}

// Step 4: Delete merged entity
await entityService.deleteEntity(mergeHistory.targetEntityId);

// Step 5: Mark merge as undone
await mergeHistoryRepo.markAsUndone('merge_abc123', 'user_123', 'Accidental merge');
```

---

## 7. Migration Strategy

### 7.1 Migration Order

1. **Migration 1**: Create `duplicate_groups` table
2. **Migration 2**: Create `duplicate_group_members` table
3. **Migration 3**: Create `merge_history` table
4. **Migration 4**: Create `contact_snapshots` table
5. **Migration 5**: Create indexes for performance

### 7.2 Rollback Safety

All migrations use:
```sql
-- Up migration
CREATE TABLE IF NOT EXISTS ...

-- Down migration
DROP TABLE IF EXISTS ...
```

No data migrations required (net new tables).

---

## 8. Data Retention Policy

| Table | Retention | Cleanup Strategy |
|-------|-----------|------------------|
| **duplicate_groups** | Delete after merge/dismiss | Manual or automatic (status-based) |
| **duplicate_group_members** | Cascade delete with group | ON DELETE CASCADE |
| **merge_history** | Retain indefinitely | Audit compliance requirement |
| **contact_snapshots** | 90 days (configurable) | Automatic cleanup via `expires_at` |

**Cleanup Script**:
```typescript
// Daily cleanup job
async function cleanupExpiredSnapshots() {
  const expired = await snapshotRepo.findExpired();
  const count = await snapshotRepo.deleteExpired();
  console.log(`Deleted ${count} expired snapshots`);
}
```

---

## 9. Constitution Compliance

### Knowledge Graph First ✅
- Uses existing `entities` and `relations` tables
- New tables follow entity-relationship pattern
- No denormalized data storage

### Privacy by Design ✅
- All data stored locally in SQLite
- No external API calls for duplicate detection
- Snapshots preserve sensitive data securely

### Repository Pattern ✅
- All access via typed repositories
- No direct SQL in services
- Interface-based design (IRepository)

### SOLID Principles ✅
- Single Responsibility: Each repository handles one entity type
- Interface Segregation: Specific interfaces for each repository
- Dependency Inversion: Services depend on interfaces, not concrete implementations

### Test-First Development ✅
- All repositories will have unit tests
- Integration tests for merge workflows
- Test data generation utilities

### Type Safety ✅
- Full TypeScript interfaces defined
- Zod schemas for validation (to be defined in contracts)
- No `any` types

---

## Summary

**New Tables**: 4
- `duplicate_groups` - Detected duplicate sets
- `duplicate_group_members` - Many-to-many join table
- `merge_history` - Audit trail for merges
- `contact_snapshots` - Pre-merge state preservation

**Repositories**: 3
- `DuplicateGroupRepository`
- `MergeHistoryRepository`
- `ContactSnapshotRepository`

**Integration**: Leverages existing Knowledge Graph architecture with no modifications to core tables.

**Next Steps**: Define API contracts for duplicate detection, merge execution, and undo operations.
