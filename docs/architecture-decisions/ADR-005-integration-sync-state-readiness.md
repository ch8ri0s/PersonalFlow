# ADR-005: Integration Sync State Readiness Assessment

**Status:** Accepted
**Date:** 2025-01-09
**Deciders:** Architecture Team
**Related:** ADR-003 (Apple Contacts Sync State), [Repository Pattern Guide](/docs/patterns/repository-pattern-for-integrations.md)

## Context

Following the implementation of the Repository Pattern for Apple Contacts sync state (ADR-003), we need to assess whether Gmail and LinkedIn services are ready for the same pattern.

### Current State Analysis

#### GmailService
- **Current Functionality:** OAuth2 authentication only
- **Sync State:** None - no message syncing implemented
- **Data Storage:** OAuth tokens in KG entities (Integration, Setting)
- **Future Sync Needs:**
  - Message IDs for incremental sync
  - History IDs for Gmail Push API
  - Label mappings
  - Last sync timestamps
  - Rate limit tracking

#### LinkedInService
- **Current Functionality:** OAuth2 authentication only
- **Sync State:** None - no profile/connection syncing implemented
- **Data Storage:** OAuth tokens in KG entities (Integration, Setting)
- **Future Sync Needs:**
  - Profile URNs for member data
  - Cursor tokens for pagination
  - Rate limit reset timestamps
  - Connection sync state
  - Last fetch timestamps

### Industry Standards

**Salesforce Connected Apps:**
```typescript
// OAuth tokens: In application database
// Sync state: Dedicated sync_state table
{
  external_id: string,
  last_modified: Date,
  sync_token: string,
  status: 'synced' | 'pending' | 'error'
}
```

**HubSpot Integration Pattern:**
```typescript
// OAuth data: Secure storage
// Sync metadata: Separate tracking table
{
  object_id: string,
  last_sync: Date,
  vid: number, // HubSpot contact ID
  change_token: string
}
```

## Decision

**DO NOT implement repository pattern for Gmail/LinkedIn services yet.**

### Rationale

1. **No Sync Functionality Yet**: Services only handle OAuth - premature optimization
2. **YAGNI Principle**: Don't build what you don't need yet
3. **Clear Trigger**: Implement when message/profile syncing is added
4. **Pattern Ready**: Documentation exists for when needed

## Implementation Trigger

Apply repository pattern when these services implement:

### Gmail Sync Implementation Triggers
- [ ] Message fetching with incremental sync
- [ ] Gmail Push API integration (historyId tracking)
- [ ] Label synchronization
- [ ] Search result caching with timestamps

### LinkedIn Sync Implementation Triggers
- [ ] Profile data syncing
- [ ] Connection list synchronization
- [ ] Pagination with cursor tokens
- [ ] Rate limit management beyond simple OAuth

## Future Implementation Path

When triggers are met, follow this process:

### 1. Create Repository (5 minutes)
```typescript
// src/repositories/GmailSyncStateRepository.ts
export class GmailSyncStateRepository extends BaseRepository {
  async findByMessageId(messageId: string): Promise<SyncState | null>
  async updateHistoryId(integrationId: string, historyId: string): Promise<void>
  async getLastSyncTime(integrationId: string): Promise<Date | null>
}
```

### 2. Create Migration (3 minutes)
```sql
CREATE TABLE gmail_sync_state (
  id TEXT PRIMARY KEY,
  integration_id TEXT NOT NULL,
  gmail_message_id TEXT UNIQUE,
  history_id TEXT,
  labels TEXT, -- JSON array
  last_synced DATETIME NOT NULL,
  sync_status TEXT CHECK(sync_status IN ('pending', 'synced', 'error')),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (integration_id) REFERENCES entities(id) ON DELETE CASCADE
);

CREATE INDEX idx_gmail_sync_integration ON gmail_sync_state(integration_id);
CREATE INDEX idx_gmail_sync_message ON gmail_sync_state(gmail_message_id);
```

### 3. Refactor Service (10 minutes)
```typescript
export class GmailService {
  private syncStateRepo: GmailSyncStateRepository;

  constructor(
    entityService: EntityService,
    settingsService: SettingsService,
    db: DatabaseService // Add for repository
  ) {
    this.syncStateRepo = new GmailSyncStateRepository(db);
  }

  async syncMessages(integrationId: string): Promise<ServiceResult<SyncResult>> {
    // Use repository instead of direct SQL
    const lastHistoryId = await this.syncStateRepo.getLastHistoryId(integrationId);
    // ... sync logic
    await this.syncStateRepo.updateHistoryId(integrationId, newHistoryId);
  }
}
```

### 4. Update Handler (2 minutes)
```typescript
factory.register({
  channel: 'gmail:sync',
  handler: async (params) => {
    return await services.gmailService.syncMessages(params.integrationId);
  }
});
```

**Total Implementation Time:** ~20 minutes per service

## Consequences

### Positive
- **No Premature Optimization**: Build only what's needed
- **Clear Migration Path**: Documentation ready when needed
- **Consistent Pattern**: Will match AppleContactsSyncService
- **Fast Implementation**: 20-minute migration when triggered

### Negative
- **Future Work Required**: Will need migration when sync is implemented
- **Temporary Inconsistency**: Some integrations use repos, others don't (until needed)

### Neutral
- **OAuth Storage Stays in KG**: OAuth tokens remain as entities (correct pattern)
- **Sync State Will Use Repos**: Future sync state will use repositories (correct pattern)

## Compliance

### Knowledge Graph Architecture ✅
- OAuth data correctly stored as KG entities
- Sync state (when implemented) will use repositories
- No architectural violations

### Repository Pattern Readiness ✅
- Pattern documented in `/docs/patterns/repository-pattern-for-integrations.md`
- ADR-003 provides reference implementation
- Clear triggers defined for when to implement

## Monitoring

Track these signals for when to implement:

```typescript
// When you see this pattern in GmailService:
async syncMessages() {
  const sql = `SELECT history_id FROM gmail_sync_state WHERE integration_id = ?`;
  // ⚠️ TRIGGER: Time to implement GmailSyncStateRepository
}

// Or this in LinkedInService:
async syncConnections() {
  const sql = `SELECT cursor_token FROM linkedin_sync_state WHERE integration_id = ?`;
  // ⚠️ TRIGGER: Time to implement LinkedInSyncStateRepository
}
```

## References

- [ADR-003: Apple Contacts Sync State Storage](/docs/architecture-decisions/ADR-003-apple-sync-state-storage.md)
- [Repository Pattern for Integrations](/docs/patterns/repository-pattern-for-integrations.md)
- [Apple Sync State Repository Implementation](/src/repositories/AppleSyncStateRepository.ts)

## Revision History

- **2025-01-09**: Initial decision - defer implementation until sync functionality added
