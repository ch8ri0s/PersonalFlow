# PersonalFlow CRM - TRUE Knowledge Graph Data Architecture

## Overview

PersonalFlow CRM implements a **pure Knowledge Graph architecture** with ONLY three core tables:
- **entities** - All data objects (contacts, companies, tags, emails, etc.)
- **relations** - All relationships between entities
- **observations** - Temporal facts and events

There are NO traditional relational tables. Everything is an entity with relationships.

---

## Core Knowledge Graph Schema

### **Entities Table**
The single source of truth for all data objects in the system.

```sql
CREATE TABLE entities (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL, -- Contact, Company, Tag, Email, Phone, etc.
    name TEXT NOT NULL,
    properties TEXT, -- JSON object with all entity-specific data

    -- Vector embeddings for semantic search
    embedding BLOB,
    embedding_model TEXT,
    embedding_dimension INTEGER,

    -- Knowledge Graph metadata
    confidence REAL DEFAULT 1.0,
    source TEXT,
    source_metadata TEXT, -- JSON

    -- Encryption
    is_encrypted BOOLEAN DEFAULT FALSE,
    encryption_key_id TEXT,
    encrypted_properties BLOB,

    -- Temporal validity
    valid_from DATETIME,
    valid_to DATETIME,

    -- System fields
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    created_by TEXT,
    updated_by TEXT,

    -- Soft delete
    deleted_at DATETIME
);

-- Indexes for performance
CREATE INDEX idx_entities_type ON entities(type);
CREATE INDEX idx_entities_name ON entities(name);
CREATE INDEX idx_entities_deleted ON entities(deleted_at) WHERE deleted_at IS NULL;
CREATE INDEX idx_entities_type_name ON entities(type, name) WHERE deleted_at IS NULL;
```

### **Relations Table**
All relationships between entities.

```sql
CREATE TABLE relations (
    id TEXT PRIMARY KEY,
    from_entity_id TEXT NOT NULL,
    to_entity_id TEXT NOT NULL,
    relation_type TEXT NOT NULL, -- has_email, works_at, has_tag, etc.

    -- Relationship properties
    properties TEXT, -- JSON object with relationship-specific data
    strength REAL DEFAULT 1.0,
    confidence REAL DEFAULT 1.0,

    -- Temporal validity
    valid_from DATETIME,
    valid_to DATETIME,

    -- System fields
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    created_by TEXT,
    updated_by TEXT,

    -- Soft delete
    deleted_at DATETIME,

    FOREIGN KEY (from_entity_id) REFERENCES entities(id),
    FOREIGN KEY (to_entity_id) REFERENCES entities(id)
);

-- Indexes for graph traversal
CREATE INDEX idx_relations_from ON relations(from_entity_id);
CREATE INDEX idx_relations_to ON relations(to_entity_id);
CREATE INDEX idx_relations_type ON relations(relation_type);
CREATE INDEX idx_relations_from_type ON relations(from_entity_id, relation_type);
```

### **Observations Table**
Temporal facts and events about entities.

```sql
CREATE TABLE observations (
    id TEXT PRIMARY KEY,
    entity_id TEXT NOT NULL,
    observation_type TEXT NOT NULL,

    -- Observation data
    value TEXT, -- Can be JSON for complex observations
    confidence REAL DEFAULT 1.0,
    source TEXT,

    -- Temporal
    observed_at DATETIME NOT NULL,
    valid_from DATETIME,
    valid_to DATETIME,

    -- System fields
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    created_by TEXT,

    FOREIGN KEY (entity_id) REFERENCES entities(id)
);

-- Indexes for temporal queries
CREATE INDEX idx_observations_entity ON observations(entity_id);
CREATE INDEX idx_observations_type ON observations(observation_type);
CREATE INDEX idx_observations_temporal ON observations(entity_id, observed_at);
```

---

## Entity Types

### Core Entity Types
```typescript
type CoreEntityType =
  | 'User'
  | 'Contact'
  | 'Company'
  | 'Tag';

type ContactMethodEntityType =
  | 'Email'
  | 'Phone'
  | 'SocialProfile';

type InteractionEntityType =
  | 'Meeting'
  | 'Call'
  | 'Note'
  | 'Activity';

type ConfigurationEntityType =
  | 'Setting'
  | 'Preference'
  | 'Consent'
  | 'Integration';
```

### Example: Contact as Entity
```json
{
  "id": "cnt_abc123",
  "type": "Contact",
  "name": "John Doe",
  "properties": {
    "first_name": "John",
    "last_name": "Doe",
    "title": "Software Engineer",
    "bio": "Full-stack developer specializing in React and Node.js",
    "skills": ["React", "Node.js", "TypeScript"],
    "preferences": {
      "communication": "email",
      "timezone": "PST"
    }
  },
  "confidence": 0.95,
  "source": "manual_entry"
}
```

---

## Relationship Types

### Core Relationships
```typescript
type RelationType =
  // Contact relationships
  | 'has_email'
  | 'has_phone'
  | 'has_social_profile'
  | 'works_at'
  | 'worked_at'
  | 'reports_to'
  | 'knows'

  // Company relationships
  | 'subsidiary_of'
  | 'acquired_by'
  | 'partner_of'
  | 'competitor_of'

  // Tag relationships
  | 'has_tag'
  | 'related_to'

  // Interaction relationships
  | 'participated_in'
  | 'organized_by'
  | 'mentioned_in';
```

### Example: Employment Relationship
```json
{
  "id": "rel_xyz789",
  "from_entity_id": "cnt_abc123",  // Contact
  "to_entity_id": "com_def456",     // Company
  "relation_type": "works_at",
  "properties": {
    "title": "Senior Software Engineer",
    "department": "Engineering",
    "start_date": "2022-01-15",
    "is_current": true,
    "responsibilities": ["Backend development", "System architecture"]
  },
  "strength": 1.0,
  "confidence": 0.98
}
```

---

## The 7 Core Services

### 1. EntityService
Manages all entity CRUD operations.

### 2. RelationshipService
Handles all relationships between entities.

### 3. SearchService
Unified search across all entities using keywords and vectors.

### 4. IntelligenceService
AI/ML features including embeddings, extraction, and insights.

### 5. WorkflowService
Complex business operations like contact creation, merging, and enrichment.

### 6. SettingsService
User preferences and configuration stored as entities.

### 7. UserService
User management and authentication.

---

## Benefits of Pure Knowledge Graph

### 1. **Infinite Flexibility**
- Add new entity types without schema changes
- Create new relationship types dynamically
- No migration needed for new features

### 2. **Zero Duplication**
- Single source of truth for all data
- Relationships explicitly modeled
- No redundant foreign keys

### 3. **Rich Querying**
- Graph traversal for network analysis
- Temporal queries across all data
- Semantic search with embeddings

### 4. **Natural Data Model**
- Matches how humans think about relationships
- Easy to explain and understand
- Maps directly to business concepts

### 5. **Performance**
- Optimized indexes for graph traversal
- Vector embeddings for similarity search
- Efficient joins through relationships

---

## Example Queries

### Find all contacts at a company
```sql
SELECT e.* FROM entities e
JOIN relations r ON e.id = r.from_entity_id
WHERE r.to_entity_id = ?
  AND r.relation_type = 'works_at'
  AND e.type = 'Contact';
```

### Get contact with all contact methods
```sql
SELECT
  c.id, c.name, c.properties,
  cm.type as method_type,
  cm.properties as method_properties
FROM entities c
LEFT JOIN relations r ON c.id = r.from_entity_id
LEFT JOIN entities cm ON r.to_entity_id = cm.id
WHERE c.id = ?
  AND r.relation_type IN ('has_email', 'has_phone', 'has_social_profile');
```

### Find similar contacts using embeddings
```sql
SELECT * FROM entities
WHERE type = 'Contact'
  AND embedding IS NOT NULL
ORDER BY vector_distance(embedding, ?) -- Using vector similarity
LIMIT 10;
```

---

## Migration from Relational

All legacy relational tables have been DROPPED:
- ❌ contacts table → ✅ Contact entities
- ❌ companies table → ✅ Company entities
- ❌ tags table → ✅ Tag entities
- ❌ contact_methods table → ✅ Email/Phone entities with relations
- ❌ employments table → ✅ works_at relations
- ❌ contact_tags table → ✅ has_tag relations

The system is now 100% Knowledge Graph with NO relational tables.

---

## Conclusion

PersonalFlow CRM implements a TRUE Knowledge Graph architecture where:
1. **Everything is an entity** - contacts, companies, emails, settings
2. **All connections are explicit relationships** - no hidden foreign keys
3. **Temporal data is first-class** - observations track changes over time
4. **Only 3 tables needed** - entities, relations, observations
5. **7 services manage everything** - clean, focused, maintainable

This is architectural honesty - we promise Knowledge Graph, we deliver Knowledge Graph.