# Quickstart: Dedup and Merge Optimization Integration

**Feature**: Dedup and Merge Optimization
**Date**: 2025-01-16
**Target Audience**: Developers implementing this feature

This guide provides step-by-step integration instructions for adding duplicate detection and field-level merging to PersonalFlow.

---

## Prerequisites

✅ PersonalFlow development environment set up
✅ Familiar with Knowledge Graph architecture
✅ Understanding of Repository pattern
✅ Basic knowledge of Electron IPC

**Read First**:
- `/specs/002-dedup-merge-optimization/research.md` - Existing infrastructure
- `/specs/002-dedup-merge-optimization/data-model.md` - Database schema
- `/specs/002-dedup-merge-optimization/contracts/` - API contracts

---

## Phase 1: Database Setup (1-2 hours)

### Step 1.1: Create Migration Files

```bash
cd /Users/olivier/Projects/PersonalFlow

# Create migrations for new tables
npm run migration:create add-duplicate-groups
npm run migration:create add-duplicate-group-members
npm run migration:create add-merge-history
npm run migration:create add-contact-snapshots
```

### Step 1.2: Implement Migrations

**File**: `src/database/migrations/YYYYMMDDHHMMSS-add-duplicate-groups.ts`

```typescript
import { Migration } from '../types/migration';

export const up: Migration['up'] = async (db) => {
  db.exec(`
    CREATE TABLE duplicate_groups (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL DEFAULT 'Contact',
      confidence_score REAL NOT NULL,
      detection_method TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',

      reviewed_at DATETIME,
      reviewed_by TEXT,
      review_decision TEXT,
      review_notes TEXT,

      batch_id TEXT,
      priority INTEGER DEFAULT 0,

      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

      CONSTRAINT chk_confidence_score CHECK (confidence_score >= 0.0 AND confidence_score <= 1.0),
      CONSTRAINT chk_detection_method CHECK (detection_method IN ('vector', 'fuzzy', 'manual')),
      CONSTRAINT chk_status CHECK (status IN ('pending', 'reviewed', 'merged', 'skipped', 'dismissed'))
    );

    CREATE INDEX idx_duplicate_groups_status ON duplicate_groups(status);
    CREATE INDEX idx_duplicate_groups_confidence ON duplicate_groups(confidence_score DESC);
    CREATE INDEX idx_duplicate_groups_created_at ON duplicate_groups(created_at DESC);
    CREATE INDEX idx_duplicate_groups_batch_id ON duplicate_groups(batch_id);
    CREATE INDEX idx_duplicate_groups_entity_type ON duplicate_groups(entity_type);
  `);
};

export const down: Migration['down'] = async (db) => {
  db.exec('DROP TABLE IF EXISTS duplicate_groups;');
};
```

**Repeat for**:
- `duplicate_group_members`
- `merge_history`
- `contact_snapshots`

(See `/specs/002-dedup-merge-optimization/data-model.md` for full SQL)

### Step 1.3: Run Migrations

```bash
npm run migration:up
```

**Verify**:
```bash
sqlite3 electron-data-dev/personalflow.db ".tables"
# Should show: duplicate_groups, duplicate_group_members, merge_history, contact_snapshots
```

---

## Phase 2: Repository Layer (3-4 hours)

### Step 2.1: Create Repository Interfaces

**File**: `src/repositories/interfaces/IDuplicateGroupRepository.ts`

```typescript
import { IRepository } from './IRepository';
import { DuplicateGroup, DuplicateGroupMember } from '../../types/duplicate';

export interface IDuplicateGroupRepository extends IRepository<DuplicateGroup> {
  findByStatus(status: string): Promise<DuplicateGroup[]>;
  findByConfidenceRange(min: number, max: number): Promise<DuplicateGroup[]>;
  findPendingOrderedByConfidence(limit?: number): Promise<DuplicateGroup[]>;

  addMember(groupId: string, member: DuplicateGroupMember): Promise<void>;
  getMembers(groupId: string): Promise<DuplicateGroupMember[]>;
  getMembersWithEntities(groupId: string): Promise<DuplicateGroupMember[]>;

  markAsReviewed(groupId: string, decision: string, userId: string): Promise<void>;
  markAsMerged(groupId: string, mergeHistoryId: string): Promise<void>;
}
```

**Repeat for**:
- `IMergeHistoryRepository`
- `IContactSnapshotRepository`

### Step 2.2: Implement Repositories

**File**: `src/repositories/DuplicateGroupRepository.ts`

```typescript
import { BaseRepository } from './BaseRepository';
import { IDuplicateGroupRepository } from './interfaces/IDuplicateGroupRepository';
import { DuplicateGroup, DuplicateGroupMember } from '../types/duplicate';

export class DuplicateGroupRepository extends BaseRepository<DuplicateGroup> implements IDuplicateGroupRepository {
  constructor(db: Database) {
    super(db, 'duplicate_groups');
  }

  async findByStatus(status: string): Promise<DuplicateGroup[]> {
    const rows = this.db.prepare(`
      SELECT * FROM duplicate_groups
      WHERE status = ?
      ORDER BY confidence_score DESC
    `).all(status);

    return rows.map(row => this.transformFromDb(row));
  }

  async findPendingOrderedByConfidence(limit: number = 50): Promise<DuplicateGroup[]> {
    const rows = this.db.prepare(`
      SELECT * FROM duplicate_groups
      WHERE status = 'pending'
      ORDER BY confidence_score DESC
      LIMIT ?
    `).all(limit);

    return rows.map(row => this.transformFromDb(row));
  }

  async addMember(groupId: string, member: DuplicateGroupMember): Promise<void> {
    this.db.prepare(`
      INSERT INTO duplicate_group_members (id, duplicate_group_id, entity_id, field_scores, is_representative, created_at)
      VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    `).run(
      member.id,
      groupId,
      member.entity_id,
      JSON.stringify(member.field_scores),
      member.is_representative ? 1 : 0
    );
  }

  async getMembers(groupId: string): Promise<DuplicateGroupMember[]> {
    const rows = this.db.prepare(`
      SELECT * FROM duplicate_group_members
      WHERE duplicate_group_id = ?
    `).all(groupId);

    return rows.map(row => ({
      id: row.id,
      duplicate_group_id: row.duplicate_group_id,
      entity_id: row.entity_id,
      field_scores: JSON.parse(row.field_scores),
      is_representative: Boolean(row.is_representative),
      created_at: new Date(row.created_at),
    }));
  }

  async getMembersWithEntities(groupId: string): Promise<DuplicateGroupMember[]> {
    const members = await this.getMembers(groupId);

    // Hydrate entities using EntityRepository
    const entityRepo = new EntityRepository(this.db);
    for (const member of members) {
      member.entity = await entityRepo.findById(member.entity_id);
    }

    return members;
  }

  async markAsReviewed(groupId: string, decision: string, userId: string): Promise<void> {
    this.db.prepare(`
      UPDATE duplicate_groups
      SET status = 'reviewed',
          review_decision = ?,
          reviewed_by = ?,
          reviewed_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(decision, userId, groupId);
  }

  async markAsMerged(groupId: string, mergeHistoryId: string): Promise<void> {
    this.db.prepare(`
      UPDATE duplicate_groups
      SET status = 'merged',
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(groupId);
  }

  protected transformFromDb(row: any): DuplicateGroup {
    return {
      id: row.id,
      entity_type: row.entity_type,
      confidence_score: row.confidence_score,
      detection_method: row.detection_method,
      status: row.status,
      reviewed_at: row.reviewed_at ? new Date(row.reviewed_at) : undefined,
      reviewed_by: row.reviewed_by,
      review_decision: row.review_decision,
      review_notes: row.review_notes,
      batch_id: row.batch_id,
      priority: row.priority,
      created_at: new Date(row.created_at),
      updated_at: new Date(row.updated_at),
    };
  }

  protected transformToDb(group: DuplicateGroup): any {
    return {
      id: group.id,
      entity_type: group.entity_type,
      confidence_score: group.confidence_score,
      detection_method: group.detection_method,
      status: group.status,
      reviewed_at: group.reviewed_at?.toISOString(),
      reviewed_by: group.reviewed_by,
      review_decision: group.review_decision,
      review_notes: group.review_notes,
      batch_id: group.batch_id,
      priority: group.priority,
      created_at: group.created_at.toISOString(),
      updated_at: group.updated_at.toISOString(),
    };
  }
}
```

**Repeat for**:
- `MergeHistoryRepository`
- `ContactSnapshotRepository`

---

## Phase 3: Service Layer (4-6 hours)

### Step 3.1: Create DuplicateReviewService

**File**: `src/services/kg/workflows/deduplication/DuplicateReviewService.ts`

```typescript
import { IDuplicateGroupRepository } from '../../../repositories/interfaces/IDuplicateGroupRepository';
import { DeduplicationService } from './DeduplicationService';
import { Entity } from '../../../types/entities';

export class DuplicateReviewService {
  constructor(
    private duplicateGroupRepo: IDuplicateGroupRepository,
    private deduplicationService: DeduplicationService
  ) {}

  /**
   * Detect all duplicates and create duplicate groups
   */
  async detectAndCreateGroups(entityType: 'Contact' | 'Company', threshold: number = 0.85): Promise<DuplicateGroup[]> {
    // Use existing deduplication pipeline
    const result = await this.deduplicationService.findAllDuplicates([], entityType);

    const groups: DuplicateGroup[] = [];

    // Create duplicate groups from clusters
    for (const cluster of result.clusters) {
      if (cluster.averageSimilarity < threshold) continue;

      const group = await this.duplicateGroupRepo.create({
        id: generateId('dup'),
        entity_type: entityType,
        confidence_score: cluster.averageSimilarity,
        detection_method: 'vector',
        status: 'pending',
        priority: Math.round(cluster.averageSimilarity * 100),
        created_at: new Date(),
        updated_at: new Date(),
      });

      // Add members
      for (const entity of cluster.entities) {
        await this.duplicateGroupRepo.addMember(group.id, {
          id: generateId('member'),
          duplicate_group_id: group.id,
          entity_id: entity.id,
          field_scores: entity.fieldScores || {},
          is_representative: entity.id === cluster.representative?.id,
          created_at: new Date(),
        });
      }

      groups.push(group);
    }

    return groups;
  }

  /**
   * Get pending duplicate groups ordered by confidence
   */
  async getPendingGroups(limit: number = 50): Promise<DuplicateGroup[]> {
    const groups = await this.duplicateGroupRepo.findPendingOrderedByConfidence(limit);

    // Hydrate members
    for (const group of groups) {
      group.members = await this.duplicateGroupRepo.getMembersWithEntities(group.id);
    }

    return groups;
  }

  /**
   * Get single duplicate group with full details
   */
  async getGroupDetails(groupId: string): Promise<DuplicateGroup | null> {
    const group = await this.duplicateGroupRepo.findById(groupId);
    if (!group) return null;

    group.members = await this.duplicateGroupRepo.getMembersWithEntities(groupId);
    return group;
  }

  /**
   * Mark duplicate group as reviewed
   */
  async markAsReviewed(groupId: string, decision: 'merge' | 'skip' | 'not_duplicate', userId: string): Promise<void> {
    await this.duplicateGroupRepo.markAsReviewed(groupId, decision, userId);

    if (decision === 'not_duplicate') {
      // Also mark as dismissed
      await this.duplicateGroupRepo.update(groupId, { status: 'dismissed' });
    }
  }
}
```

### Step 3.2: Create EntityMergeService

**File**: `src/services/kg/workflows/EntityMergeService.ts`

```typescript
import { IMergeHistoryRepository } from '../../repositories/interfaces/IMergeHistoryRepository';
import { IContactSnapshotRepository } from '../../repositories/interfaces/IContactSnapshotRepository';
import { IEntityRepository } from '../../repositories/interfaces/IEntityRepository';
import { IRelationRepository } from '../../repositories/interfaces/IRelationRepository';
import { FieldSelections, RelationshipHandling } from '../../../types/merge';

export class EntityMergeService {
  constructor(
    private entityRepo: IEntityRepository,
    private relationRepo: IRelationRepository,
    private mergeHistoryRepo: IMergeHistoryRepository,
    private snapshotRepo: IContactSnapshotRepository,
    private db: Database
  ) {}

  /**
   * Execute field-level merge with transaction safety
   */
  async executeMerge(
    sourceIds: string[],
    fieldSelections: FieldSelections,
    relationshipHandling: RelationshipHandling,
    userId: string,
    duplicateGroupId?: string
  ): Promise<{ mergedEntity: Entity; mergeHistory: MergeHistory }> {
    // Use transaction for atomicity
    return this.db.transaction(() => {
      // Step 1: Create snapshots
      const snapshotIds: string[] = [];
      for (const sourceId of sourceIds) {
        const snapshot = this.snapshotRepo.createPreMergeSnapshot(sourceId, generateId('merge'));
        snapshotIds.push(snapshot.id);
      }

      // Step 2: Build merged entity properties
      const mergedProperties: any = {};
      for (const [field, sourceId] of Object.entries(fieldSelections)) {
        const sourceEntity = await this.entityRepo.findById(sourceId);
        mergedProperties[field] = sourceEntity.properties[field];
      }

      // Step 3: Create merged entity
      const mergedEntity = await this.entityRepo.create({
        id: generateId('contact'),
        type: 'Contact',
        properties: mergedProperties,
        created_at: new Date(),
        updated_at: new Date(),
        is_current: true,
      });

      // Step 4: Merge relationships
      await this.mergeRelationships(sourceIds, mergedEntity.id, relationshipHandling);

      // Step 5: Soft-delete source entities
      for (const sourceId of sourceIds) {
        await this.entityRepo.softDelete(sourceId);
      }

      // Step 6: Create merge history
      const mergeHistory = await this.mergeHistoryRepo.create({
        id: generateId('merge'),
        source_entity_ids: sourceIds,
        source_entity_type: 'Contact',
        target_entity_id: mergedEntity.id,
        field_selections: fieldSelections,
        relationship_handling: relationshipHandling,
        merged_by: userId,
        merged_at: new Date(),
        merge_strategy: 'manual',
        is_undone: false,
        duplicate_group_id: duplicateGroupId,
      });

      return { mergedEntity, mergeHistory };
    })();
  }

  /**
   * Undo a merge operation
   */
  async undoMerge(mergeHistoryId: string, userId: string, reason?: string): Promise<Entity[]> {
    return this.db.transaction(() => {
      // Step 1: Get merge history
      const mergeHistory = await this.mergeHistoryRepo.findById(mergeHistoryId);
      if (!mergeHistory) throw new Error('Merge history not found');
      if (mergeHistory.is_undone) throw new Error('Merge already undone');

      // Step 2: Retrieve snapshots
      const snapshots = await this.snapshotRepo.findByMergeHistory(mergeHistoryId);

      // Step 3: Restore original entities
      const restoredEntities: Entity[] = [];
      for (const snapshot of snapshots) {
        const entity = await this.entityRepo.create({
          id: snapshot.entity_id,
          type: snapshot.entity_type,
          properties: snapshot.snapshot_data,
          created_at: new Date(),
          is_current: true,
        });

        // Restore relationships
        for (const [relType, relations] of Object.entries(snapshot.snapshot_relationships)) {
          for (const relation of relations) {
            await this.relationRepo.create({
              from_id: entity.id,
              to_id: relation.id,
              type: relType,
              properties: relation,
            });
          }
        }

        restoredEntities.push(entity);
      }

      // Step 4: Delete merged entity
      await this.entityRepo.hardDelete(mergeHistory.target_entity_id);

      // Step 5: Mark merge as undone
      await this.mergeHistoryRepo.markAsUndone(mergeHistoryId, userId, reason);

      return restoredEntities;
    })();
  }

  private async mergeRelationships(
    sourceIds: string[],
    targetId: string,
    handling: RelationshipHandling
  ): Promise<void> {
    // Implementation: Merge emails, phones, companies, etc.
    // Based on strategy: merge_all, keep_primary, manual
    // (See full implementation in data-model.md)
  }
}
```

---

## Phase 4: IPC Handlers (2-3 hours)

### Step 4.1: Create Duplicate Handlers

**File**: `src/electron/handlers/duplicateHandlers.ts`

```typescript
import { ipcMain } from 'electron';
import { DUPLICATE_CHANNELS } from '../../specs/002-dedup-merge-optimization/contracts/duplicate-detection.contract';
import { DuplicateReviewService } from '../../services/kg/workflows/deduplication/DuplicateReviewService';

export function registerDuplicateHandlers(duplicateService: DuplicateReviewService) {
  ipcMain.handle(DUPLICATE_CHANNELS.FIND_ALL, async (event, request) => {
    try {
      const groups = await duplicateService.detectAndCreateGroups(
        request.entity_type,
        request.options?.threshold
      );

      return {
        success: true,
        data: {
          duplicate_groups: groups,
          total_groups: groups.length,
          total_entities_affected: groups.reduce((sum, g) => sum + g.members.length, 0),
          detection_time_ms: 0,  // TODO: Add timing
        },
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle(DUPLICATE_CHANNELS.GET_GROUPS, async (event, request) => {
    try {
      const groups = await duplicateService.getPendingGroups(request.pagination?.limit);

      return {
        success: true,
        data: {
          groups,
          total_count: groups.length,
          has_more: false,
        },
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  // ... other handlers
}
```

**Repeat for**:
- `mergeHandlers.ts` - Merge operations

---

## Phase 5: Frontend Components (6-8 hours)

### Step 5.1: Create DuplicateListView

**File**: `src/renderer/src/components/DuplicateReview/DuplicateListView.tsx`

```typescript
import React, { useEffect, useState } from 'react';
import { DUPLICATE_CHANNELS } from '../../../../specs/002-dedup-merge-optimization/contracts/duplicate-detection.contract';

export const DuplicateListView: React.FC = () => {
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadDuplicates();
  }, []);

  const loadDuplicates = async () => {
    const response = await window.electron.invoke(DUPLICATE_CHANNELS.GET_GROUPS, {
      filters: { status: 'pending' },
      include_members: true,
    });

    if (response.success) {
      setGroups(response.data.groups);
    }
    setLoading(false);
  };

  return (
    <div className="duplicate-list">
      <h2>Potential Duplicates ({groups.length})</h2>
      {groups.map(group => (
        <DuplicateGroupCard key={group.id} group={group} />
      ))}
    </div>
  );
};
```

### Step 5.2: Create SideBySideComparisonView

**File**: `src/renderer/src/components/DuplicateReview/SideBySideComparisonView.tsx`

```typescript
import React, { useState } from 'react';

export const SideBySideComparisonView: React.FC<{ group: DuplicateGroup }> = ({ group }) => {
  const [fieldSelections, setFieldSelections] = useState({});

  const entities = group.members.map(m => m.entity);

  const selectField = (field: string, entityId: string) => {
    setFieldSelections(prev => ({ ...prev, [field]: entityId }));
  };

  return (
    <div className="side-by-side-comparison">
      <div className="entities-grid">
        {entities.map(entity => (
          <div key={entity.id} className="entity-column">
            <h3>{entity.properties.firstName} {entity.properties.lastName}</h3>
            {Object.keys(entity.properties).map(field => (
              <div key={field} className="field-row">
                <input
                  type="radio"
                  name={field}
                  checked={fieldSelections[field] === entity.id}
                  onChange={() => selectField(field, entity.id)}
                />
                <label>{field}: {entity.properties[field]}</label>
              </div>
            ))}
          </div>
        ))}
      </div>

      <button onClick={() => handleMerge(fieldSelections)}>
        Merge Selected Fields
      </button>
    </div>
  );
};
```

---

## Phase 6: Testing (4-5 hours)

### Step 6.1: Unit Tests

**File**: `tests/unit/services/DuplicateReviewService.test.ts`

```typescript
import { describe, it, expect, beforeEach } from 'vitest';
import { DuplicateReviewService } from '../../../src/services/kg/workflows/deduplication/DuplicateReviewService';

describe('DuplicateReviewService', () => {
  let service: DuplicateReviewService;

  beforeEach(() => {
    // Set up test database and service
  });

  it('should detect duplicates and create groups', async () => {
    const groups = await service.detectAndCreateGroups('Contact', 0.85);
    expect(groups.length).toBeGreaterThan(0);
    expect(groups[0].confidence_score).toBeGreaterThanOrEqual(0.85);
  });

  it('should mark group as reviewed', async () => {
    const group = await service.createTestGroup();
    await service.markAsReviewed(group.id, 'merge', 'user_123');

    const updated = await service.getGroupDetails(group.id);
    expect(updated.status).toBe('reviewed');
    expect(updated.review_decision).toBe('merge');
  });
});
```

### Step 6.2: Integration Tests

**File**: `tests/integration/duplicate-merge-workflow.test.ts`

```typescript
import { describe, it, expect } from 'vitest';

describe('Duplicate Detection and Merge Workflow', () => {
  it('should complete full duplicate-to-merge workflow', async () => {
    // 1. Detect duplicates
    const detectResponse = await window.electron.invoke(DUPLICATE_CHANNELS.FIND_ALL, {
      entity_type: 'Contact',
    });
    expect(detectResponse.success).toBe(true);

    // 2. Get group details
    const groupId = detectResponse.data.duplicate_groups[0].id;
    const groupResponse = await window.electron.invoke(DUPLICATE_CHANNELS.GET_GROUP, {
      group_id: groupId,
    });

    // 3. Execute merge
    const mergeResponse = await window.electron.invoke(MERGE_CHANNELS.EXECUTE, {
      source_entity_ids: groupResponse.data.members.map(m => m.entity_id),
      field_selections: { firstName: groupResponse.data.members[0].entity_id },
    });
    expect(mergeResponse.success).toBe(true);

    // 4. Verify undo capability
    const undoResponse = await window.electron.invoke(MERGE_CHANNELS.UNDO, {
      merge_history_id: mergeResponse.data.merge_history.id,
    });
    expect(undoResponse.success).toBe(true);
  });
});
```

---

## Phase 7: UI Polish (2-3 hours)

### Step 7.1: Add Diff Highlighting

```typescript
// Use react-diff-viewer or custom implementation
import ReactDiffViewer from 'react-diff-viewer';

const DiffHighlight: React.FC<{ oldValue: string; newValue: string }> = ({ oldValue, newValue }) => (
  <ReactDiffViewer
    oldValue={oldValue}
    newValue={newValue}
    splitView={false}
    showDiffOnly={true}
  />
);
```

### Step 7.2: Add Confidence Score Visualization

```typescript
const ConfidenceBar: React.FC<{ score: number }> = ({ score }) => {
  const percentage = Math.round(score * 100);
  const color = score >= 0.85 ? 'green' : score >= 0.70 ? 'orange' : 'red';

  return (
    <div className="confidence-bar">
      <div className="bar" style={{ width: `${percentage}%`, backgroundColor: color }} />
      <span>{percentage}%</span>
    </div>
  );
};
```

---

## Checklist

### Backend
- [ ] Database migrations created and tested
- [ ] Repository interfaces defined
- [ ] Repositories implemented with tests
- [ ] DuplicateReviewService implemented
- [ ] EntityMergeService implemented
- [ ] IPC handlers registered

### Frontend
- [ ] DuplicateListView component
- [ ] SideBySideComparisonView component
- [ ] Field selection controls
- [ ] Merge confirmation dialog
- [ ] Undo button and confirmation
- [ ] Batch review navigation

### Testing
- [ ] Unit tests for repositories
- [ ] Unit tests for services
- [ ] Integration tests for IPC handlers
- [ ] E2E tests for merge workflow
- [ ] Manual testing of UI flows

### Documentation
- [ ] Update CLAUDE.md with new services
- [ ] Document IPC channels in README
- [ ] Create user-facing documentation

---

## Troubleshooting

### Issue: Migration Fails

**Error**: `SQLITE_ERROR: table duplicate_groups already exists`

**Solution**:
```bash
# Roll back migration
npm run migration:down

# Re-run
npm run migration:up
```

### Issue: Snapshot Restoration Fails

**Error**: `Cannot restore snapshot: entity modified after merge`

**Solution**: Check `canUndo()` before attempting undo:
```typescript
const canUndoResponse = await window.electron.invoke(MERGE_CHANNELS.CAN_UNDO, {
  merge_history_id: 'merge_123',
});

if (!canUndoResponse.data.can_undo) {
  alert(canUndoResponse.data.reason);
}
```

---

## Next Steps

1. **Implement migrations** (Phase 1)
2. **Build repositories** (Phase 2)
3. **Create services** (Phase 3)
4. **Register IPC handlers** (Phase 4)
5. **Build UI components** (Phase 5)
6. **Write tests** (Phase 6)
7. **Polish UI** (Phase 7)

**Estimated Total Time**: 20-30 hours

**Dependencies**:
- Existing deduplication pipeline (already implemented)
- Repository pattern infrastructure (already implemented)
- Electron IPC infrastructure (already implemented)

**Reference**:
- `/specs/002-dedup-merge-optimization/research.md` - Existing infrastructure
- `/specs/002-dedup-merge-optimization/data-model.md` - Complete schemas
- `/specs/002-dedup-merge-optimization/contracts/` - API contracts
