# PersonalFlow CRM - Knowledge Graph Data Architecture

## Overview

PersonalFlow CRM uses a **Knowledge Graph-first architecture** where all data is stored as entities and relationships in a flexible, graph-based structure. This eliminates data duplication, provides ultimate flexibility, and enables powerful relationship intelligence.

**Core Philosophy**: Everything is an entity. Emails, phones, companies, contacts, notes, and tags are all first-class entities connected through typed relationships.

---

## Architecture Principles

### 1. Privacy-First Design
- All data stored locally in encrypted SQLite database
- No external data synchronization without explicit consent
- Field-level encryption for sensitive properties
- User control over all data retention and deletion
- Comprehensive audit trails for compliance

### 2. Knowledge Graph-First
- **3 core tables only**: `entities`, `relations`, `observations`
- Everything is an entity with flexible JSON properties
- Rich relationship modeling between any entities
- Temporal data support with `valid_from`/`valid_to`
- Single source of truth for all data

### 3. Performance & Scalability
- Optimized for 50,000+ entities per user
- Partial indexes for each entity and relation type
- Strategic indexing for sub-300ms queries
- Vector embeddings for semantic search
- Efficient batch operations with transactions

### 4. Data Integrity
- Foreign key constraints with CASCADE delete
- Soft deletes with `deleted_at` timestamps
- Temporal validity tracking with `is_current`
- Confidence scoring for AI-extracted data
- Source attribution for all entities

---

## Core Knowledge Graph Schema

### 3 Core Tables Architecture

PersonalFlow's entire data model is built on just 3 tables:

```
entities      ← All data objects (contacts, companies, emails, etc.)
    ↓
relations     ← All connections between entities
    ↓
observations  ← Temporal tracking and metadata
```

### 1. Entities Table

**The foundation of the Knowledge Graph** - stores all data objects as flexible entities.

```sql
CREATE TABLE entities (
  -- Identity
  id TEXT PRIMARY KEY,                    -- UUID
  type TEXT NOT NULL,                     -- Contact, Company, Email, Phone, etc.
  name TEXT,                              -- Display name/identifier

  -- Flexible data storage
  properties JSON,                        -- Type-specific properties

  -- AI and intelligence
  embedding BLOB,                         -- Vector embedding for semantic search
  confidence REAL DEFAULT 1.0,            -- Data quality confidence (0.0-1.0)
  source TEXT,                            -- Data source attribution

  -- Temporal validity (bitemporal model)
  is_current INTEGER DEFAULT 1,           -- Is this the current version?
  valid_from DATETIME,                    -- When this version became valid
  valid_to DATETIME,                      -- When this version became invalid

  -- Audit tracking
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  deleted_at DATETIME,                    -- Soft delete
  created_by TEXT,                        -- User who created
  updated_by TEXT,                        -- User who last updated

  -- Security
  encrypted_properties TEXT               -- Encrypted sensitive data
);
```

**Key Features:**
- **Flexible schema**: Properties stored as JSON, no schema migrations needed
- **Temporal tracking**: Supports version history with `is_current`, `valid_from`, `valid_to`
- **AI-ready**: Embedding storage for semantic search and similarity
- **Soft deletes**: `deleted_at` preserves data for recovery and audit
- **Source tracking**: Know where each entity came from

### 2. Relations Table

**Connects entities in the Knowledge Graph** - stores all relationships with metadata.

```sql
CREATE TABLE relations (
  -- Identity
  id TEXT PRIMARY KEY,                    -- UUID
  from_entity_id TEXT NOT NULL,           -- Source entity
  to_entity_id TEXT NOT NULL,             -- Target entity
  relation_type TEXT NOT NULL,            -- works_at, has_email, etc.

  -- Relationship metadata
  properties JSON,                        -- Relation-specific properties
  confidence REAL DEFAULT 1.0,            -- Relationship confidence
  source TEXT,                            -- How was this relation discovered?

  -- Audit tracking
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  deleted_at DATETIME,
  created_by TEXT,
  updated_by TEXT,

  -- Foreign key constraints
  FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
  FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
);
```

**Key Features:**
- **Directed graph**: Relations flow from `from_entity_id` → `to_entity_id`
- **Typed relationships**: `relation_type` defines semantic meaning
- **Flexible metadata**: Store relation-specific data in `properties`
- **Cascade deletes**: Automatic cleanup when entities are deleted
- **Confidence scoring**: Track relationship quality and certainty

### 3. Observations Table

**Temporal event tracking** - stores time-series data and observations about entities.

```sql
CREATE TABLE observations (
  -- Identity
  id TEXT PRIMARY KEY,                    -- UUID
  entity_id TEXT NOT NULL,                -- Which entity was observed

  -- Observation details
  observed_at DATETIME NOT NULL,          -- When was this observed?
  observer_type TEXT NOT NULL,            -- user, system, ai, external
  observation_type TEXT NOT NULL,         -- viewed, updated, enriched, etc.
  data JSON,                              -- Observation-specific data
  confidence REAL DEFAULT 1.0,            -- Observation confidence

  -- Audit tracking
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,

  -- Foreign key constraint
  FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
);
```

**Key Features:**
- **Time-series data**: Track when and how entities change
- **Multi-source observations**: Track observations from users, AI, and systems
- **Event sourcing**: Reconstruct entity state at any point in time
- **Activity tracking**: Monitor entity usage and access patterns

---

## Entity Types

PersonalFlow supports multiple entity types, each with specialized properties but unified storage.

### Core Entities

#### Contact Entity
**People in your professional network**

```typescript
{
  type: 'Contact',
  name: 'John Doe',                       // Full name
  properties: {
    first_name: 'John',
    last_name: 'Doe',
    bio: 'Software engineer and entrepreneur',
    birthday: '1990-05-15',
    timezone: 'America/New_York',
    linkedin_url: 'https://linkedin.com/in/johndoe',
    twitter_handle: '@johndoe',
    profile_image_url: 'https://...',
    last_interaction_at: '2024-01-15T10:30:00Z',
    relationship_strength: 4,              // 1-5 scale
    how_we_met: 'Conference in 2023',
    tags: ['engineering', 'leadership'],
    custom_fields: { /* user-defined */ }
  },
  confidence: 1.0,
  source: 'manual'
}
```

#### Company Entity
**Organizations and employers**

```typescript
{
  type: 'Company',
  name: 'Acme Corp',
  properties: {
    domain: 'acme.com',
    website: 'https://acme.com',
    industry: 'Technology',
    size: 'medium',                        // startup, small, medium, large, enterprise
    employee_count_range: '51-200',
    founded_year: 2015,
    headquarters_location: 'San Francisco, CA',
    description: 'Leading SaaS company...',
    linkedin_url: 'https://linkedin.com/company/acme',
    status: 'active',                      // active, inactive, acquired
    tags: ['saas', 'b2b']
  },
  confidence: 0.95,
  source: 'linkedin_extraction'
}
```

### Contact Method Entities

#### Email Entity
**Email addresses (work, personal, etc.)**

```typescript
{
  type: 'Email',
  name: 'john@example.com',                // The email address
  properties: {
    address: 'john@example.com',
    email_type: 'work',                    // work, personal, other
    is_verified: true,
    last_verified_at: '2024-01-10T12:00:00Z',
    is_deliverable: true,
    bounce_status: null
  },
  confidence: 1.0,
  source: 'manual'
}
```

**Relation**: `Contact --[has_email]--> Email`

#### Phone Entity
**Phone numbers (mobile, work, home)**

```typescript
{
  type: 'Phone',
  name: '+1-555-123-4567',                 // Normalized format
  properties: {
    number: '+15551234567',                // E.164 format
    country_code: '+1',
    national_number: '5551234567',
    phone_type: 'mobile',                  // mobile, work, home, fax
    is_verified: true,
    can_receive_sms: true
  },
  confidence: 1.0,
  source: 'manual'
}
```

**Relation**: `Contact --[has_phone]--> Phone`

#### MeetingID Entity
**Video conference identifiers (Zoom, Teams, etc.)**

```typescript
{
  type: 'MeetingID',
  name: 'Zoom: 123-456-7890',
  properties: {
    platform: 'zoom',                      // zoom, teams, meet, webex
    meeting_id: '123-456-7890',
    personal_meeting_id: true,
    join_url: 'https://zoom.us/j/1234567890',
    passcode: 'encrypted',
    owner_contact_id: 'contact_uuid'
  },
  confidence: 1.0,
  source: 'manual'
}
```

**Relation**: `Contact --[has_meeting_id]--> MeetingID`

### Supporting Entities

#### Note Entity
**Notes and comments about entities**

```typescript
{
  type: 'Note',
  name: 'Meeting notes - 2024-01-15',
  properties: {
    content: 'Discussed Q4 strategy...',
    note_type: 'meeting',                  // meeting, call, general, private
    is_pinned: false,
    markdown: true,
    tags: ['q4', 'strategy']
  },
  confidence: 1.0,
  source: 'manual'
}
```

**Relations**:
- `Contact --[has_note]--> Note`
- `Company --[has_note]--> Note`
- `Any Entity --[has_note]--> Note`

#### Tag Entity
**Labels and categories for organization**

```typescript
{
  type: 'Tag',
  name: 'Engineering',
  properties: {
    category: 'department',                // department, skill, industry, custom
    color: '#3B82F6',                      // Hex color
    description: 'Software engineering professionals',
    usage_count: 42
  },
  confidence: 1.0,
  source: 'manual'
}
```

**Relation**: `Any Entity --[tagged_with]--> Tag`

---

## Relation Types

PersonalFlow supports typed relationships that define semantic connections between entities.

### Contact → Company Relations

#### works_at
**Current or past employment relationship**

```typescript
{
  relation_type: 'works_at',
  from_entity_id: 'contact_uuid',
  to_entity_id: 'company_uuid',
  properties: {
    job_title: 'Senior Software Engineer',
    department: 'Engineering',
    start_date: '2022-01-15',
    end_date: null,                        // null = current
    is_current: true,
    employment_type: 'full_time',          // full_time, part_time, contract
    seniority: 'senior',                   // junior, mid, senior, lead, director, vp, c-level
    location: 'San Francisco, CA'
  },
  confidence: 1.0,
  source: 'linkedin'
}
```

**Query Example:**
```sql
-- Find all employees at a company
SELECT e.* FROM entities e
JOIN relations r ON r.from_entity_id = e.id
WHERE r.relation_type = 'works_at'
  AND r.to_entity_id = ?
  AND r.properties->>'is_current' = 'true';
```

### Contact → Contact Method Relations

#### has_email
**Contact owns an email address**

```typescript
{
  relation_type: 'has_email',
  from_entity_id: 'contact_uuid',
  to_entity_id: 'email_uuid',
  properties: {
    is_primary: true,                      // Is this the primary email?
    email_type: 'work',                    // work, personal, other
    verified_at: '2024-01-10T12:00:00Z'
  },
  confidence: 1.0,
  source: 'manual'
}
```

#### has_phone
**Contact owns a phone number**

```typescript
{
  relation_type: 'has_phone',
  from_entity_id: 'contact_uuid',
  to_entity_id: 'phone_uuid',
  properties: {
    is_primary: true,
    phone_type: 'mobile',
    preferred_contact_method: true
  },
  confidence: 1.0,
  source: 'manual'
}
```

#### has_meeting_id
**Contact has a video conference ID**

```typescript
{
  relation_type: 'has_meeting_id',
  from_entity_id: 'contact_uuid',
  to_entity_id: 'meeting_id_uuid',
  properties: {
    platform: 'zoom',
    is_default: true,
    shared_at: '2024-01-10T12:00:00Z'
  },
  confidence: 1.0,
  source: 'manual'
}
```

### Universal Relations

#### has_note
**Any entity can have notes attached**

```typescript
{
  relation_type: 'has_note',
  from_entity_id: 'any_entity_uuid',
  to_entity_id: 'note_uuid',
  properties: {
    note_date: '2024-01-15',
    is_pinned: false,
    visibility: 'private'                  // private, shared
  },
  confidence: 1.0,
  source: 'manual'
}
```

**Examples:**
- `Contact --[has_note]--> Note` (notes about a contact)
- `Company --[has_note]--> Note` (notes about a company)
- `Email --[has_note]--> Note` (notes about an email thread)

#### tagged_with
**Any entity can be tagged**

```typescript
{
  relation_type: 'tagged_with',
  from_entity_id: 'any_entity_uuid',
  to_entity_id: 'tag_uuid',
  properties: {
    tagged_at: '2024-01-15T10:00:00Z',
    tagged_by: 'user_uuid',
    auto_tagged: false                     // Was this auto-tagged by AI?
  },
  confidence: 1.0,
  source: 'manual'
}
```

**Examples:**
- `Contact --[tagged_with]--> Tag` (tag a contact as "Engineering")
- `Company --[tagged_with]--> Tag` (tag a company as "Fintech")

---

## Performance Optimization

### Index Strategy

PersonalFlow uses **partial indexes** for optimal query performance while minimizing index overhead.

#### Entity Type Indexes
```sql
-- Partial index for each entity type
CREATE INDEX idx_entities_contacts ON entities(type, name)
  WHERE type = 'Contact';

CREATE INDEX idx_entities_companies ON entities(type, name)
  WHERE type = 'Company';

CREATE INDEX idx_entities_emails ON entities(type, name)
  WHERE type = 'Email';

CREATE INDEX idx_entities_phones ON entities(type, name)
  WHERE type = 'Phone';

CREATE INDEX idx_entities_meeting_ids ON entities(type, name)
  WHERE type = 'MeetingID';

CREATE INDEX idx_entities_notes ON entities(type, created_at DESC)
  WHERE type = 'Note';

CREATE INDEX idx_entities_tags ON entities(type, name)
  WHERE type = 'Tag';
```

**Benefits:**
- Index only contains relevant rows for each type
- Faster queries for type-specific searches
- Reduced index size and maintenance overhead

#### Relation Type Indexes
```sql
-- Partial index for each relation type
CREATE INDEX idx_relations_works_at ON relations(from_entity_id, to_entity_id)
  WHERE relation_type = 'works_at';

CREATE INDEX idx_relations_has_email ON relations(from_entity_id, to_entity_id)
  WHERE relation_type = 'has_email';

CREATE INDEX idx_relations_has_phone ON relations(from_entity_id, to_entity_id)
  WHERE relation_type = 'has_phone';

CREATE INDEX idx_relations_has_meeting_id ON relations(from_entity_id, to_entity_id)
  WHERE relation_type = 'has_meeting_id';

CREATE INDEX idx_relations_has_note ON relations(from_entity_id, to_entity_id, created_at DESC)
  WHERE relation_type = 'has_note';

CREATE INDEX idx_relations_tagged_with ON relations(from_entity_id, to_entity_id)
  WHERE relation_type = 'tagged_with';
```

#### General Performance Indexes
```sql
-- Core entity queries
CREATE INDEX idx_entities_type ON entities(type);
CREATE INDEX idx_entities_name ON entities(name);
CREATE INDEX idx_entities_created ON entities(created_at);
CREATE INDEX idx_entities_deleted ON entities(deleted_at);

-- Relationship traversal
CREATE INDEX idx_relations_from ON relations(from_entity_id);
CREATE INDEX idx_relations_to ON relations(to_entity_id);
CREATE INDEX idx_relations_type ON relations(relation_type);
CREATE INDEX idx_relations_created ON relations(created_at);

-- Observation queries
CREATE INDEX idx_observations_entity ON observations(entity_id);
CREATE INDEX idx_observations_type ON observations(observation_type);
CREATE INDEX idx_observations_observed ON observations(observed_at);
```

### Query Performance Targets

- **Entity lookup by ID**: < 10ms
- **Entity search by type**: < 50ms
- **Relationship traversal**: < 100ms
- **Complex multi-hop queries**: < 300ms
- **Semantic search with embeddings**: < 500ms

---

## Example Queries

### Common Query Patterns

#### 1. Get Contact with All Contact Methods
```sql
-- Get contact with emails, phones, and meeting IDs
SELECT
  c.id,
  c.name,
  c.properties as contact_data,
  (
    SELECT json_group_array(
      json_object(
        'id', e.id,
        'address', e.name,
        'properties', json(e.properties)
      )
    )
    FROM entities e
    JOIN relations r ON r.to_entity_id = e.id
    WHERE r.from_entity_id = c.id
      AND r.relation_type = 'has_email'
      AND e.deleted_at IS NULL
  ) as emails,
  (
    SELECT json_group_array(
      json_object(
        'id', p.id,
        'number', p.name,
        'properties', json(p.properties)
      )
    )
    FROM entities p
    JOIN relations r ON r.to_entity_id = p.id
    WHERE r.from_entity_id = c.id
      AND r.relation_type = 'has_phone'
      AND p.deleted_at IS NULL
  ) as phones
FROM entities c
WHERE c.type = 'Contact'
  AND c.id = ?
  AND c.deleted_at IS NULL;
```

#### 2. Find All Employees at a Company
```sql
-- Get all contacts working at a specific company
SELECT
  c.id,
  c.name,
  r.properties->>'job_title' as title,
  r.properties->>'start_date' as started,
  r.properties->>'is_current' as current
FROM entities c
JOIN relations r ON r.from_entity_id = c.id
WHERE c.type = 'Contact'
  AND r.relation_type = 'works_at'
  AND r.to_entity_id = ?
  AND c.deleted_at IS NULL
ORDER BY r.properties->>'is_current' DESC, c.name;
```

#### 3. Get All Notes for an Entity
```sql
-- Get all notes attached to any entity
SELECT
  n.id,
  n.name,
  n.properties->>'content' as content,
  n.properties->>'note_type' as type,
  n.created_at
FROM entities n
JOIN relations r ON r.to_entity_id = n.id
WHERE n.type = 'Note'
  AND r.relation_type = 'has_note'
  AND r.from_entity_id = ?
  AND n.deleted_at IS NULL
ORDER BY n.created_at DESC;
```

#### 4. Search Contacts by Tag
```sql
-- Find all contacts with a specific tag
SELECT DISTINCT
  c.id,
  c.name,
  c.properties
FROM entities c
JOIN relations rt ON rt.from_entity_id = c.id
JOIN entities t ON t.id = rt.to_entity_id
WHERE c.type = 'Contact'
  AND rt.relation_type = 'tagged_with'
  AND t.type = 'Tag'
  AND t.name = 'Engineering'
  AND c.deleted_at IS NULL;
```

#### 5. Find Contact by Email
```sql
-- Search for contact by email address
SELECT
  c.id,
  c.name,
  c.properties
FROM entities c
JOIN relations r ON r.from_entity_id = c.id
JOIN entities e ON e.id = r.to_entity_id
WHERE c.type = 'Contact'
  AND r.relation_type = 'has_email'
  AND e.type = 'Email'
  AND e.name = 'john@example.com'
  AND c.deleted_at IS NULL;
```

#### 6. Get Company with All Contacts
```sql
-- Get company details with all associated contacts
SELECT
  co.id,
  co.name as company_name,
  co.properties as company_data,
  (
    SELECT json_group_array(
      json_object(
        'id', c.id,
        'name', c.name,
        'job_title', r.properties->>'job_title',
        'is_current', r.properties->>'is_current'
      )
    )
    FROM entities c
    JOIN relations r ON r.from_entity_id = c.id
    WHERE c.type = 'Contact'
      AND r.relation_type = 'works_at'
      AND r.to_entity_id = co.id
      AND c.deleted_at IS NULL
  ) as employees
FROM entities co
WHERE co.type = 'Company'
  AND co.id = ?
  AND co.deleted_at IS NULL;
```

---

## Data Migration & Evolution

### Schema Evolution Benefits

The Knowledge Graph architecture makes schema evolution trivial:

**Adding New Entity Types:**
```typescript
// No migration needed! Just start creating entities
await entityService.createEntity('Meeting', {
  title: 'Q4 Planning',
  start_time: '2024-01-15T14:00:00Z',
  duration_minutes: 60,
  platform: 'zoom'
});
```

**Adding New Properties:**
```typescript
// No migration needed! Just add to properties
await entityService.updateEntity(contactId, {
  properties: {
    ...existingProperties,
    new_field: 'new_value',  // Instantly available
    another_field: 123
  }
});
```

**Adding New Relation Types:**
```typescript
// No migration needed! Just create the relation
await relationshipService.createRelation(
  contactId,
  meetingId,
  'attended',  // New relation type
  { role: 'participant', attendance: 'attended' }
);
```

### Migration from Legacy Schema

If migrating from a traditional relational schema:

```sql
-- Migrate contacts from old schema
INSERT INTO entities (id, type, name, properties)
SELECT
  id,
  'Contact',
  first_name || ' ' || last_name,
  json_object(
    'first_name', first_name,
    'last_name', last_name,
    'bio', bio,
    'linkedin_url', linkedin_url
  )
FROM old_contacts;

-- Migrate emails and create relations
INSERT INTO entities (id, type, name, properties)
SELECT
  uuid(),
  'Email',
  email,
  json_object('address', email, 'email_type', 'work')
FROM old_contacts
WHERE email IS NOT NULL;

INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties)
SELECT
  uuid(),
  c.id,
  e.id,
  'has_email',
  json_object('is_primary', true)
FROM old_contacts c
JOIN entities e ON e.name = c.email AND e.type = 'Email';
```

---

## Security & Privacy

### Data Encryption

**Sensitive Properties:**
```typescript
// Store sensitive data in encrypted_properties
const contact = await entityService.createEntity('Contact', {
  name: 'John Doe',
  properties: {
    first_name: 'John',
    last_name: 'Doe'
  },
  encrypted_properties: encryptData({
    ssn: '123-45-6789',
    salary: 150000,
    private_notes: 'Very sensitive information...'
  })
});
```

**Embedding Privacy:**
```typescript
// Embeddings stored as BLOBs, not human-readable
const embedding = await generateEmbedding(contactData);
await entityRepository.updateEmbedding(contactId, embedding);
```

### Soft Deletes

All entities use soft deletes for recovery and audit:

```sql
-- Soft delete (preferred)
UPDATE entities SET deleted_at = CURRENT_TIMESTAMP WHERE id = ?;

-- Restore from soft delete
UPDATE entities SET deleted_at = NULL WHERE id = ?;

-- Permanent delete (rare, GDPR compliance)
DELETE FROM entities WHERE id = ? AND deleted_at IS NOT NULL;
```

### Audit Trail

Use the `observations` table for comprehensive audit logging:

```typescript
// Track entity access
await observationService.recordObservation(entityId, {
  observer_type: 'user',
  observation_type: 'viewed',
  observed_at: new Date(),
  data: { viewed_from: 'contact_detail_page', user_id: userId }
});

// Track entity updates
await observationService.recordObservation(entityId, {
  observer_type: 'user',
  observation_type: 'updated',
  observed_at: new Date(),
  data: {
    changed_fields: ['bio', 'linkedin_url'],
    old_values: { ... },
    new_values: { ... }
  }
});
```

---

## Implementation Checklist

### Phase 1: Core Knowledge Graph (Complete)
- [x] Entities table with flexible JSON properties
- [x] Relations table with typed relationships
- [x] Observations table for temporal tracking
- [x] Partial indexes for entity and relation types
- [x] Soft delete support with `deleted_at`
- [x] Foreign key constraints with CASCADE

### Phase 2: Entity Types Implementation
- [x] Contact entity with full profile support
- [x] Company entity with organization data
- [x] Email entity for contact methods
- [x] Phone entity for contact methods
- [x] MeetingID entity for video conferencing
- [x] Note entity for annotations
- [x] Tag entity for categorization

### Phase 3: Relationship Types
- [x] `works_at` for employment relationships
- [x] `has_email` for email associations
- [x] `has_phone` for phone associations
- [x] `has_meeting_id` for video conference IDs
- [x] `has_note` for entity annotations
- [x] `tagged_with` for entity categorization

### Phase 4: Advanced Features (In Progress)
- [ ] Vector embeddings for semantic search
- [ ] Full-text search with FTS5
- [ ] Materialized views for complex queries
- [ ] Graph traversal optimizations
- [ ] Batch operations API
- [ ] Migration utilities for legacy data

### Phase 5: Intelligence Features (Planned)
- [ ] AI entity extraction from unstructured text
- [ ] Relationship inference and suggestions
- [ ] Duplicate detection and merging
- [ ] Network analysis and visualization
- [ ] Predictive relationship strength scoring

---

## Architecture Benefits

### Flexibility
- **No schema migrations**: Add new entity types and properties instantly
- **Evolve with requirements**: Adapt to changing business needs without database changes
- **Experimental features**: Test new features without affecting core schema

### Performance
- **Partial indexes**: Efficient queries for specific entity and relation types
- **Denormalized data**: Properties as JSON reduces joins
- **Strategic caching**: LRU caches for frequently accessed entities
- **Batch operations**: Transaction-based bulk operations

### Maintainability
- **Single source of truth**: All data in one unified model
- **Clear relationships**: Explicit typed relationships
- **Simple testing**: Easy to mock and test with 3 tables
- **Consistent patterns**: Same CRUD operations for all entity types

### Privacy & Security
- **Local-first**: All data stored locally in SQLite
- **Encryption support**: Field-level encryption for sensitive data
- **Audit trails**: Comprehensive observation tracking
- **GDPR compliance**: Soft deletes and permanent deletion support

---

**This Knowledge Graph architecture provides PersonalFlow with unmatched flexibility, performance, and privacy while maintaining simplicity through a 3-table design. Everything is an entity, everything is connected, and everything is local.**
