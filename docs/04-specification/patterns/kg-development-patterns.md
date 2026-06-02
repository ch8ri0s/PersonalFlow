# Knowledge Graph Development Patterns

## Overview

PersonalFLOW uses a Knowledge Graph-first architecture where all data is stored as entities and relationships. This document provides common development patterns for working with the KG architecture.

## Entity Creation Pattern

All entities follow the same creation pattern regardless of type:

```typescript
// Create contact entity
const contact = await entityService.createEntity('Contact', {
  first_name: 'John',
  last_name: 'Doe',
  bio: 'Software engineer',
});

// Create email entity
const email = await entityService.createEntity('Email', {
  address: 'john@example.com',
});

// Link entities with relationships
await relationshipService.createRelation(contact.id, email.id, 'has_email', {
  is_primary: true,
});
```

## IPC Handler Pattern (Unified)

PersonalFLOW uses only **7 handler files** for the entire application:

```typescript
// entityHandlers.ts
ipcMain.handle('entity:create', async (event, { type, data }) => {
  return entityService.createEntity(type, data);
});

ipcMain.handle('entity:get', async (event, { id }) => {
  return entityService.getEntity(id);
});

// relationHandlers.ts
ipcMain.handle(
  'relation:create',
  async (event, { from, to, type, properties }) => {
    return relationshipService.createRelation(from, to, type, properties);
  }
);
```

## Service Pattern (7 Core Services)

EntityService handles ALL entity types:

```typescript
// EntityService handles ALL entity types
export class EntityService extends BaseService {
  async createEntity(
    type: EntityType,
    data: any
  ): Promise<ServiceResult<Entity>> {
    // Validate based on type
    const validated = await this.validateEntity(type, data);

    // Create in Knowledge Graph
    const entity = {
      id: generateId(),
      type,
      name: this.extractName(type, data),
      properties: data,
      confidence: 1.0,
      created_at: new Date(),
    };

    return this.db.insert('entities', entity);
  }
}
```

## Search Pattern (Unified Search)

SearchService provides all search capabilities:

```typescript
// SearchService provides all search capabilities
const searchService = new SearchService();

// Find by any criteria
const contacts = await searchService.searchByName('John');
const byEmail = await searchService.findByEmail('john@example.com');
const similar = await searchService.semanticSearch(
  'software engineers at Google'
);
const duplicates = await searchService.findDuplicateContacts(contactData);
```

## Hybrid Search (RRF + Heading Boost + MMR)

`SearchServiceFacade.hybridSearch(options)` fuses FTS5 (BM25) and vector candidates via Reciprocal Rank Fusion, applies a name-match boost, and reranks for diversity with Maximal Marginal Relevance.

- **When to use:** natural-language queries where neither pure FTS ("recruiter Stripe") nor pure vector ("five near-identical John Smiths in top results") gives the right answer alone.
- **When NOT to use:** exact-name lookup (use `searchByName`), pure-modality benchmarking (use `fullTextSearch` or `semanticSearch`).
- **IPC channel:** `kg:search:hybrid` (rate-limited 60/min).
- **Defaults:** `top_k=5`, `candidate_multiplier=3`, `rrf_k=60`, `heading_boost=0.05`, `mmr_lambda=0.7`.
- **Score normalisation:** final scores divided by max so top result = 1.000.
- **Graceful degradation:** if FTS rejects → vector-only path. If vector rejects → FTS-only path. If both reject → `ServiceResult.error`.

Implementation details: [`docs/05-implementation/2026-05-19-hybrid-search-rrf-mmr.md`](../../05-implementation/2026-05-19-hybrid-search-rrf-mmr.md).

## Relationship Patterns

### Contact has Email

```typescript
await relationshipService.addEmailToContact(
  contactId,
  'john@example.com',
  'work'
);
```

### Contact works at Company

```typescript
await relationshipService.linkContactToCompany(
  contactId,
  companyId,
  'Software Engineer'
);
```

### Contact participated in Meeting

```typescript
await relationshipService.addParticipantToMeeting(meetingId, contactId);
```

### Entity is tagged

```typescript
await relationshipService.tagEntity(entityId, tagId);
```

## Settings as Entities

Settings are entities in the Knowledge Graph:

```typescript
// Settings are entities
const setting = await entityService.createEntity('Setting', {
  user_id: userId,
  key: 'theme',
  value: 'dark',
  category: 'ui',
});

// User preferences as entities
const preference = await entityService.createEntity('Preference', {
  user_id: userId,
  category: 'communication',
  preferences: {
    email_frequency: 'weekly',
    notification_enabled: true,
  },
});
```

## Contact Creation with Methods

Complete contact creation workflow:

```typescript
// Create contact entity
const contact = await entityService.createEntity('Contact', contactData);

// Create or find email entity
const email = await entityService.createEntity('Email', {
  address: emailAddress,
});

// Link them
await relationshipService.createRelation(contact.id, email.id, 'has_email');

// Create or find phone entity
const phone = await entityService.createEntity('Phone', {
  number: phoneNumber,
});

// Link them
await relationshipService.createRelation(contact.id, phone.id, 'has_phone');
```

## Meeting with Video Platform

```typescript
// Create meeting entity with platform details
const meeting = await entityService.createEntity('Meeting', {
  title: 'Q4 Planning',
  start_time: '2024-01-15T14:00:00Z',
  video_platforms: [
    {
      platform: 'zoom',
      meeting_id: '123-456-7890',
      join_url: 'https://zoom.us/j/1234567890',
    },
  ],
});

// Add participants
await relationshipService.addParticipantToMeeting(meeting.id, contact1.id);
await relationshipService.addParticipantToMeeting(meeting.id, contact2.id);
```

## Deduplication via Search

```typescript
// Find potential duplicates
const duplicates = await searchService.findDuplicateContacts({
  first_name: 'John',
  last_name: 'Doe',
  email: 'john@example.com',
});

// Merge if needed
if (duplicates.confidence > 0.9) {
  await workflowService.mergeContacts(
    primaryId,
    duplicates.map((d) => d.id)
  );
}
```

## Advanced Relationship Management

### Symmetric Relationships

Create mutual "colleague_of" relationship:

```typescript
await relationshipService.createSymmetricRelation({
  entity1: contactA_id,
  entity2: contactB_id,
  type: 'colleague_of',
  properties: { since: '2024-01-01' }
});
// Creates both A → B and B → A automatically
```

### Replace Relationships

Update primary email atomically:

```typescript
await relationshipService.replaceRelationship({
  from: contactId,
  oldTo: oldEmailId,
  newTo: newEmailId,
  type: 'has_email',
  properties: { is_primary: true }
});
// Deletes old, creates new atomically
```

### Merge Relationships

Merge duplicate contacts' relationships:

```typescript
await relationshipService.mergeRelationships({
  sourceEntityIds: [duplicate1, duplicate2],
  targetEntityId: primaryContact,
  relationTypes: ['has_email', 'has_phone', 'works_at']
});
// Returns: { merged: 10, skipped: 2, errors: [] }
```

### Lifecycle Hooks

Register custom hooks for relationship events:

```typescript
// Register custom hook
relationshipService.onRelationshipEvent('afterCreate', async (payload) => {
  console.log('Relationship created:', payload.relation);
  // Trigger AI enrichment, update dashboards, send notifications, etc.
});
```

**Available Events:**
- `beforeCreate`, `afterCreate`
- `beforeUpdate`, `afterUpdate`
- `beforeDelete`, `afterDelete`

### Relationship Statistics

```typescript
const stats = await relationshipService.getRelationshipStats(contactId);
// Returns: {
//   total: 15,
//   byType: { has_email: 3, has_phone: 2, works_at: 1, tagged_with: 9 },
//   incoming: 5,
//   outgoing: 10
// }
```

### Find Orphaned Entities

```typescript
// Find emails not connected to any contact
const orphans = await relationshipService.findOrphanedEntities('Email');
// Returns orphaned entities for cleanup
```

### Find Common Connections

```typescript
// Find mutual connections between two contacts
const common = await relationshipService.findCommonConnections(
  contact1Id,
  contact2Id,
  ['works_at', 'tagged_with']
);
// Returns: [{ id: companyId, name: 'Acme Corp', type: 'Company' }]
```

## IPC Quick Reference

**Entity Operations**: `entity:create`, `entity:get`, `entity:update`, `entity:delete`
**Relationship Operations**: `relation:create`, `relation:traverse`, `relation:network`
**Search Operations**: `search:semantic`, `search:by-email`, `search:duplicates`
**Workflow Operations**: `workflow:create-contact`, `workflow:merge`, `workflow:import`
**Settings Operations**: `settings:get`, `settings:update`, `settings:consent`

## Benefits of KG Architecture

1. **Simplicity**: 7 services vs 188+, 7 handlers vs 45+
2. **Flexibility**: Add new entity types without code changes
3. **No Duplication**: Single source of truth for all data
4. **Rich Relationships**: Graph traversal for any connection
5. **Unified Operations**: Same patterns for all entities
6. **Performance**: Materialized views for common queries
7. **Type Safety**: TypeScript discriminated unions
8. **Future-Proof**: Natural evolution with requirements

## See Also

- [Naming Conventions](./naming-conventions.md) - snake_case vs camelCase rules
- [Service Architecture](/docs/04-specification/01-service-architecture.md) - Core service design
- [Data Architecture](/docs/04-specification/02-data-architecture.md) - Knowledge Graph schema
- [Service Facade Migrations](/docs/05-implementation/service-facade-migrations.md) - Facade pattern implementation
- [Database Performance](/docs/05-implementation/database-performance-optimizations.md) - Indexes and N+1 fixes
