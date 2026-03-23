# Repository Pattern for Integration Services

**Guide for applying repository pattern to Gmail, LinkedIn, and other third-party integrations**

---

## Overview

Based on the successful implementation for Apple Contacts sync state (ADR-003), this guide provides a template for applying the repository pattern to other integration services.

### When to Use Repository Pattern for Integration Services

Use a dedicated repository (separate table) when managing:
- **Sync state** - Last sync timestamps, change tokens, sync status
- **API credentials** - OAuth tokens, refresh tokens, API keys
- **Rate limiting state** - API quota usage, backoff timers
- **Webhook state** - Webhook subscriptions, delivery status
- **Integration configuration** - Service-specific settings

**Key principle:** If it's operational metadata (not business data), use repository pattern.

---

## Pattern Template

### 1. Create Repository Interface

```typescript
// src/repositories/[Service]SyncStateRepository.ts

import { z } from 'zod';
import type { DatabaseService } from '../types/services';

// Zod validation schemas
const SyncStateSchema = z.object({
  id: z.string().uuid(),
  entity_id: z.string().uuid().optional(),
  external_identifier: z.string(),
  change_token: z.string().nullable().optional(),
  last_synced: z.string().datetime(),
  sync_status: z.enum(['pending', 'synced', 'conflict', 'error']),
  metadata: z.object({
    // Service-specific metadata
  })
});

export interface SyncState {
  id: string;
  entity_id?: string;
  external_identifier: string;
  change_token?: string | null;
  last_synced: Date;
  sync_status: 'pending' | 'synced' | 'conflict' | 'error';
  metadata: Record<string, any>;
}

export class [Service]SyncStateRepository {
  constructor(private db: DatabaseService) {}

  async findByExternalId(externalId: string): Promise<SyncState | null> {
    // Implementation
  }

  async save(state: SyncState): Promise<void> {
    // Zod validation + INSERT OR REPLACE
  }

  async findAll(filter?: { status?: string }): Promise<SyncState[]> {
    // Implementation
  }

  async delete(id: string): Promise<void> {
    // Implementation
  }

  async getStats(): Promise<{
    total: number;
    pending: number;
    synced: number;
    conflicts: number;
    errors: number;
  }> {
    // Implementation
  }
}
```

### 2. Create Migration

```typescript
// src/database/migrations/[timestamp]-create-[service]-sync-table.ts

import Database from 'better-sqlite3';

export async function up(db: Database.Database): Promise<void> {
  console.log('Creating [Service] sync state table...');

  db.exec(`
    CREATE TABLE IF NOT EXISTS [service]_sync_state (
      id TEXT PRIMARY KEY,
      entity_id TEXT,
      external_identifier TEXT UNIQUE NOT NULL,
      change_token TEXT,
      last_synced DATETIME NOT NULL,
      sync_status TEXT NOT NULL CHECK(sync_status IN ('pending', 'synced', 'conflict', 'error')),
      metadata JSON,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE SET NULL
    )
  `);

  // Indexes for performance
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_[service]_sync_entity
      ON [service]_sync_state(entity_id);

    CREATE INDEX IF NOT EXISTS idx_[service]_sync_external
      ON [service]_sync_state(external_identifier);

    CREATE INDEX IF NOT EXISTS idx_[service]_sync_status
      ON [service]_sync_state(sync_status);

    CREATE INDEX IF NOT EXISTS idx_[service]_sync_last_synced
      ON [service]_sync_state(last_synced DESC);
  `);

  console.log('✅ [Service] sync state table created');
}

export async function down(db: Database.Database): Promise<void> {
  db.exec('DROP TABLE IF EXISTS [service]_sync_state');
}
```

### 3. Update Service to Use Repository

```typescript
// src/services/kg/integrations/[Service]Service.ts

import { [Service]SyncStateRepository } from '../../../repositories/[Service]SyncStateRepository';

export class [Service]Service extends BaseService {
  private syncStateRepo: [Service]SyncStateRepository;

  constructor(
    db: DatabaseService,
    entityService: EntityService,
    relationshipService: RelationshipService,
    searchService: SearchService
  ) {
    super('[Service]Service', db);
    this.entityService = entityService;
    this.relationshipService = relationshipService;
    this.searchService = searchService;

    // Initialize repository
    this.syncStateRepo = new [Service]SyncStateRepository(db);
  }

  private async getSyncState(externalId: string) {
    return this.syncStateRepo.findByExternalId(externalId);
  }

  private async saveSyncState(state: SyncState) {
    await this.syncStateRepo.save(state);
  }
}
```

### 4. Write Tests

```typescript
// tests/unit/repositories/[Service]SyncStateRepository.test.ts

describe('[Service]SyncStateRepository', () => {
  let repository: [Service]SyncStateRepository;

  beforeEach(() => {
    // Setup in-memory database
  });

  it('should save and retrieve sync state', async () => {
    // Test implementation
  });

  it('should handle conflicts', async () => {
    // Test implementation
  });
});
```

---

## Specific Integration Guides

### Gmail Sync State Repository

**Purpose:** Track Gmail message sync, OAuth tokens, and sync state.

**Table name:** `gmail_sync_state`

**Key fields:**
```typescript
{
  id: string;
  entity_id?: string; // FK to Contact or Email entity
  gmail_message_id: string; // Gmail's unique message ID
  gmail_thread_id?: string;
  history_id?: string; // Gmail History ID for incremental sync
  last_synced: Date;
  sync_status: 'pending' | 'synced' | 'error';
  metadata: {
    labels?: string[];
    snippet?: string;
    internal_date?: string;
  }
}
```

### LinkedIn Sync State Repository

**Purpose:** Track LinkedIn profile sync, connections, and API rate limits.

**Table name:** `linkedin_sync_state`

**Key fields:**
```typescript
{
  id: string;
  entity_id?: string; // FK to Contact or Company entity
  linkedin_urn: string; // LinkedIn URN (e.g., urn:li:person:12345)
  linkedin_public_id?: string;
  last_synced: Date;
  sync_status: 'pending' | 'synced' | 'stale' | 'error';
  rate_limit_reset?: Date;
  metadata: {
    profile_url?: string;
    headline?: string;
    connection_degree?: number;
    last_updated_at?: string;
  }
}
```

---

## Decision Flowchart

```
Is this data needed for integration sync?
  ├─ Yes → Is it business data (Contact, Email, Meeting)?
  │         ├─ Yes → Store in Knowledge Graph (entities table)
  │         └─ No  → Is it operational metadata (sync state, tokens, rate limits)?
  │                   ├─ Yes → Use Repository Pattern (dedicated table)
  │                   └─ No  → Re-evaluate requirements
  └─ No  → Store in Knowledge Graph or appropriate service
```

---

## Best Practices

### DO:
- Use Zod validation in repository layer
- Create indexes for common query patterns
- Log sync operations for debugging
- Handle orphaned sync states gracefully
- Provide statistics/monitoring methods
- Document why dedicated table is justified

### DON'T:
- Store business entities in sync tables
- Store unencrypted sensitive data (tokens, credentials)
- Skip validation to improve performance
- Create unnecessary sync tables (check if KG is appropriate first)
- Mix business logic with sync state logic
- Forget to add foreign keys for data integrity

---

## References

- **ADR-003:** Apple Sync State Storage Strategy
- **ADR-004:** Contact Methods Query Optimization
- **Repository Pattern:** Martin Fowler, "Patterns of Enterprise Application Architecture"
- **OAuth Best Practices:** IETF RFC 6749, RFC 8252
