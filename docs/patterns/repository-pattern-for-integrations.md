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

**Indexes:**
- `idx_gmail_sync_message_id` ON `gmail_message_id` (UNIQUE)
- `idx_gmail_sync_thread_id` ON `gmail_thread_id`
- `idx_gmail_sync_history_id` ON `history_id`
- `idx_gmail_sync_entity` ON `entity_id`

**Use cases:**
- Track which Gmail messages have been synced to avoid duplicates
- Store History ID for efficient incremental sync
- Link Gmail messages to Contact entities

### LinkedIn Sync State Repository

**Purpose:** Track LinkedIn profile sync, connections, and API rate limits.

**Table name:** `linkedin_sync_state`

**Key fields:**
```typescript
{
  id: string;
  entity_id?: string; // FK to Contact or Company entity
  linkedin_urn: string; // LinkedIn URN (e.g., urn:li:person:12345)
  linkedin_public_id?: string; // LinkedIn public profile ID
  last_synced: Date;
  sync_status: 'pending' | 'synced' | 'stale' | 'error';
  rate_limit_reset?: Date; // When API rate limit resets
  metadata: {
    profile_url?: string;
    headline?: string;
    connection_degree?: number;
    last_updated_at?: string; // LinkedIn's lastModified timestamp
  }
}
```

**Indexes:**
- `idx_linkedin_sync_urn` ON `linkedin_urn` (UNIQUE)
- `idx_linkedin_sync_public_id` ON `linkedin_public_id`
- `idx_linkedin_sync_entity` ON `entity_id`
- `idx_linkedin_sync_rate_limit` ON `rate_limit_reset`

**Use cases:**
- Track which LinkedIn profiles have been synced
- Respect API rate limits
- Detect stale data that needs re-sync
- Link LinkedIn profiles to Contact/Company entities

---

## Common Patterns

### Pattern 1: OAuth Token Management

**DO NOT store tokens in sync state table. Use dedicated OAuth repository.**

```typescript
// src/repositories/OAuthTokenRepository.ts

export interface OAuthToken {
  id: string;
  service: 'gmail' | 'linkedin' | 'apple';
  user_id: string;
  access_token: string; // Encrypted
  refresh_token?: string; // Encrypted
  expires_at: Date;
  scopes: string[];
}

export class OAuthTokenRepository {
  async saveToken(token: OAuthToken): Promise<void> {
    // Encrypt tokens before storing
  }

  async getToken(service: string, userId: string): Promise<OAuthToken | null> {
    // Decrypt tokens after retrieval
  }

  async refreshToken(tokenId: string): Promise<OAuthToken> {
    // Refresh expired token
  }
}
```

**Separate table for security:** `oauth_tokens`

### Pattern 2: Rate Limiting State

```typescript
export interface RateLimitState {
  id: string;
  service: string;
  endpoint: string;
  requests_remaining: number;
  requests_limit: number;
  reset_at: Date;
}

export class RateLimitRepository {
  async getRateLimit(service: string, endpoint: string): Promise<RateLimitState | null>;
  async updateRateLimit(state: RateLimitState): Promise<void>;
  async isRateLimited(service: string, endpoint: string): Promise<boolean>;
}
```

### Pattern 3: Webhook Subscriptions

```typescript
export interface WebhookSubscription {
  id: string;
  service: string;
  webhook_id: string; // External service's webhook ID
  callback_url: string;
  events: string[];
  status: 'active' | 'paused' | 'expired';
  expires_at?: Date;
  last_delivery_at?: Date;
}

export class WebhookRepository {
  async saveSubscription(subscription: WebhookSubscription): Promise<void>;
  async getActiveSubscriptions(service: string): Promise<WebhookSubscription[]>;
  async renewSubscription(id: string, expiresAt: Date): Promise<void>;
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

## Testing Strategy

### Unit Tests (Per Repository)
- ✅ CRUD operations
- ✅ Zod validation
- ✅ Unique constraints
- ✅ Foreign key behavior
- ✅ Performance benchmarks

### Integration Tests (Full Sync Flow)
- ✅ Create entity → Create sync state → Verify linkage
- ✅ Update entity → Update sync state → Verify consistency
- ✅ Delete entity → Handle orphaned sync state
- ✅ Conflict detection and resolution
- ✅ Batch operations

### Performance Tests
- ✅ Query performance at scale (1K, 10K, 100K records)
- ✅ Index effectiveness
- ✅ Memory usage
- ✅ Concurrent operation handling

---

## Migration Checklist

When migrating an existing integration service to repository pattern:

- [ ] Create repository class with Zod validation
- [ ] Create database migration for sync state table
- [ ] Add appropriate indexes for query patterns
- [ ] Update service to inject repository
- [ ] Refactor direct SQL calls to use repository
- [ ] Write unit tests for repository
- [ ] Write integration tests for sync flow
- [ ] Create performance benchmarks
- [ ] Document architectural decision (ADR)
- [ ] Update service documentation

---

## Best Practices

### DO:
✅ Use Zod validation in repository layer
✅ Create indexes for common query patterns
✅ Log sync operations for debugging
✅ Handle orphaned sync states gracefully
✅ Provide statistics/monitoring methods
✅ Document why dedicated table is justified

### DON'T:
❌ Store business entities in sync tables
❌ Store unencrypted sensitive data (tokens, credentials)
❌ Skip validation to improve performance
❌ Create unnecessary sync tables (check if KG is appropriate first)
❌ Mix business logic with sync state logic
❌ Forget to add foreign keys for data integrity

---

## Future Enhancements

### 1. Generic Sync State Repository

```typescript
export class GenericSyncStateRepository<T extends SyncState> {
  constructor(
    private db: DatabaseService,
    private tableName: string,
    private schema: z.ZodSchema<T>
  ) {}

  // Generic CRUD methods
}
```

**Benefit:** Reduce code duplication across integration services

### 2. Sync State Monitoring Dashboard

- Real-time sync statistics
- Conflict resolution queue
- Rate limit visualization
- Error tracking and retry management

### 3. Sync State Garbage Collection

- Automatic cleanup of old sync states
- Configurable retention policies
- Soft delete with recovery window

---

## References

- **ADR-003:** Apple Sync State Storage Strategy
- **ADR-004:** Contact Methods Query Optimization
- **Repository Pattern:** Martin Fowler, "Patterns of Enterprise Application Architecture"
- **OAuth Best Practices:** IETF RFC 6749, RFC 8252

---

**Last Updated:** 2025-10-09
**Status:** Active Pattern
