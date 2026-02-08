# Data Models -- PersonalFlow Knowledge Graph

This document provides comprehensive documentation of PersonalFlow's Knowledge Graph data model, covering all database tables, entity types, relationship types, indexes, TypeScript type definitions, and performance characteristics.

---

## Table of Contents

1. [Knowledge Graph Overview](#1-knowledge-graph-overview)
2. [Core Tables](#2-core-tables)
3. [Entity Types](#3-entity-types)
4. [Relationship Types](#4-relationship-types)
5. [Database Indexes](#5-database-indexes)
6. [Additional Tables](#6-additional-tables)
7. [Migration History](#7-migration-history)
8. [PRAGMA Optimizations](#8-pragma-optimizations)
9. [Vector Embeddings](#9-vector-embeddings)
10. [Repository Layer](#10-repository-layer)
11. [TypeScript Type Definitions](#11-typescript-type-definitions)
12. [Performance Characteristics](#12-performance-characteristics)

---

## 1. Knowledge Graph Overview

PersonalFlow stores all data in a **Knowledge Graph** built on three core tables: `entities`, `relations`, and `observations`. This architecture treats everything -- contacts, companies, emails, phones, notes, tags, meetings, settings, and users -- as entities in a single unified table. Relationships between entities are captured in a dedicated relations table.

### Design Principles

- **Everything is an entity.** Contacts, companies, email addresses, phone numbers, notes, tags, meeting identifiers, settings, and users are all stored as rows in the `entities` table. The `type` column discriminates between them.
- **Relationships are first-class.** Connections between entities (such as "contact has email" or "contact works at company") are stored in the `relations` table with their own metadata, confidence scores, and properties.
- **Observations track changes.** The `observations` table records events and state changes for audit, provenance, and intelligence purposes.
- **Soft deletes everywhere.** Active records use `is_current = 1`. Deletion sets `is_current = 0` rather than removing rows, enabling undo and audit trails.
- **Naming convention separation.** Database columns and backend code use `snake_case`. Frontend code uses `camelCase`. A transformer layer converts between the two.

### Architecture Diagram

```
+------------------+       +------------------+       +---------------------+
|     entities     |       |    relations      |       |    observations     |
|------------------|       |------------------|       |---------------------|
| id (PK)          |<------| from_entity_id   |       | id (PK)             |
| type             |<------| to_entity_id     |       | entity_id (FK)      |
| name             |       | relation_type    |       | observed_at         |
| properties (JSON)|       | properties (JSON)|       | observer_type       |
| embedding (BLOB) |       | confidence       |       | observation_type    |
| confidence       |       | source           |       | data (JSON)         |
| source           |       | is_current       |       | confidence          |
| is_current       |       | created_at       |       | created_at          |
| valid_from       |       | updated_at       |       +---------------------+
| valid_to         |       | deleted_at       |
| created_at       |       | created_by       |
| updated_at       |       | updated_by       |
| deleted_at       |       +------------------+
| created_by       |
| updated_by       |
| encrypted_props  |
| embedding_status |
+------------------+
```

---

## 2. Core Tables

### 2.1 entities

The central table storing all business objects. Each row represents a single entity in the Knowledge Graph. The `type` column determines how the `properties` JSON blob is interpreted.

```sql
CREATE TABLE entities (
  id TEXT PRIMARY KEY,                            -- UUID v4
  type TEXT NOT NULL,                             -- Entity type discriminator
  name TEXT,                                      -- Display name (nullable)
  properties JSON,                                -- Type-specific data as JSON
  embedding BLOB,                                 -- 384-dim vector (all-MiniLM-L6-v2)
  confidence REAL DEFAULT 1.0,                    -- 0.0-1.0 confidence score
  source TEXT,                                    -- Origin: manual|apple|gmail|linkedin|system
  is_current INTEGER DEFAULT 1,                   -- Soft delete flag (1=active, 0=deleted)
  valid_from DATETIME,                            -- Temporal validity start
  valid_to DATETIME,                              -- Temporal validity end
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,  -- Row creation timestamp
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,  -- Last modification timestamp
  deleted_at DATETIME,                            -- Soft delete timestamp
  created_by TEXT,                                -- User ID for audit trail
  updated_by TEXT,                                -- User ID for audit trail
  encrypted_properties TEXT,                      -- AES-256 encrypted sensitive data

  -- Added by migration: 20251104000000
  embedding_status TEXT DEFAULT 'none',           -- none|pending|ready|failed

  -- Virtual generated columns (added by migration: 20251026000000)
  email_extracted TEXT GENERATED ALWAYS AS (
    CASE WHEN type = 'Email' THEN json_extract(properties, '$.address') ELSE NULL END
  ) VIRTUAL,
  phone_extracted TEXT GENERATED ALWAYS AS (
    CASE WHEN type = 'Phone' THEN json_extract(properties, '$.number') ELSE NULL END
  ) VIRTUAL,
  company_id_extracted TEXT GENERATED ALWAYS AS (
    CASE WHEN type = 'Contact' THEN json_extract(properties, '$.company_id') ELSE NULL END
  ) VIRTUAL,

  -- Virtual generated column (added by migration: 20251122000000)
  category_extracted TEXT GENERATED ALWAYS AS (
    CASE WHEN type = 'Preference' THEN json_extract(properties, '$.category') ELSE NULL END
  ) VIRTUAL
);
```

**Key design decisions:**

- `properties` is a JSON column, allowing each entity type to define its own schema without altering the table structure.
- `embedding` stores a 384-dimensional float vector as a binary BLOB for semantic search.
- `encrypted_properties` stores AES-256 encrypted data for sensitive fields, kept separate from the main properties JSON.
- Virtual generated columns (`email_extracted`, `phone_extracted`, `company_id_extracted`, `category_extracted`) extract values from JSON for indexing without storage overhead.
- `embedding_status` tracks the lifecycle of embedding generation: `none` (default), `pending` (queued), `ready` (generated), `failed` (error after retries).

### 2.2 relations

Stores directed edges between entities. Each relation connects a source entity (`from_entity_id`) to a target entity (`to_entity_id`) with a typed relationship.

```sql
CREATE TABLE relations (
  id TEXT PRIMARY KEY,                            -- UUID v4
  from_entity_id TEXT NOT NULL,                   -- Source entity
  to_entity_id TEXT NOT NULL,                     -- Target entity
  relation_type TEXT NOT NULL,                    -- Relationship type discriminator
  properties JSON,                                -- Metadata (strength, is_primary, etc.)
  confidence REAL DEFAULT 1.0,                    -- 0.0-1.0 confidence score
  source TEXT,                                    -- Origin: manual|apple|gmail|system
  is_current INTEGER DEFAULT 1,                   -- Soft delete flag (added by migration)
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  deleted_at DATETIME,                            -- Soft delete timestamp
  created_by TEXT,                                -- Audit trail
  updated_by TEXT,                                -- Audit trail

  FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
  FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
);
```

**Key design decisions:**

- Relations are **directed**: `from_entity_id` points to `to_entity_id`. Bidirectional queries search both directions.
- `properties` stores relation-specific metadata. For example, a `has_email` relation may include `{ "is_primary": true }`, and a `works_at` relation may include `{ "is_current": true, "position": "Engineer" }`.
- A unique index (`idx_relations_unique_active`) enforces that only one active relation of each type exists between any two entities.
- Foreign keys with `ON DELETE CASCADE` ensure relations are automatically removed when referenced entities are deleted.

### 2.3 observations

Records events, state changes, and audit entries for entities. Used for provenance tracking and intelligence features.

```sql
CREATE TABLE observations (
  id TEXT PRIMARY KEY,                            -- UUID v4
  entity_id TEXT NOT NULL,                        -- Observed entity
  observed_at DATETIME NOT NULL,                  -- When the observation occurred
  observer_type TEXT NOT NULL,                    -- system|user|api|connector
  observation_type TEXT NOT NULL,                 -- Event type discriminator
  data JSON,                                      -- Event-specific details
  confidence REAL DEFAULT 1.0,                    -- 0.0-1.0 observation confidence
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,

  FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
);
```

**Observation types include:**
- `entity_created` -- New entity was created
- `entity_updated` -- Entity properties were modified
- `relation_changed` -- A relationship was added, modified, or removed
- `import_completed` -- Bulk import operation finished
- `duplicate_detected` -- Potential duplicate identified

---

## 3. Entity Types

The `type` column on the `entities` table discriminates between entity kinds. Each type defines its own properties JSON schema.

### 3.1 Complete Entity Type Union

```typescript
export type EntityType =
  // Core entities
  | 'User'
  | 'Contact'
  | 'Company'
  | 'Tag'
  // Contact method entities
  | 'Email'
  | 'Phone'
  | 'SocialProfile'
  // Interaction entities
  | 'Meeting'
  | 'Call'
  | 'Note'
  | 'Activity'
  // Configuration entities
  | 'Setting'
  | 'Preference'
  | 'Consent'
  | 'Integration'
  // Sync state entities
  | 'SyncState'
  | 'SyncConfig'
  // Platform entities
  | 'VideoConferencePlatform'
  | 'EmailProvider';
```

### 3.2 Property Schemas by Entity Type

#### Contact

| Property | Type | Description |
|---|---|---|
| `first_name` | `string` | First name |
| `last_name` | `string` | Last name |
| `bio` | `string` | Biography or summary |
| `job_title` | `string` | Current job title |
| `linkedin_url` | `string` | LinkedIn profile URL |
| `avatar_url` | `string` | Profile image URL |
| `company_id` | `string` | Reference to current Company entity ID |
| `dedupe_keys` | `object` | Hash-based deduplication keys (see Section 6.2) |

**Name field**: The `name` column is typically set to `"first_name last_name"` as the display name.

#### Company

| Property | Type | Description |
|---|---|---|
| `domain` | `string` | Primary web domain (e.g., `example.com`) |
| `industry` | `string` | Industry classification |
| `sector` | `string` | Business sector |
| `size` | `string` | Company size (e.g., `1-10`, `51-200`) |
| `website` | `string` | Full website URL |
| `description` | `string` | Company description |
| `location` | `string` | Headquarters or primary location |

#### Email

| Property | Type | Description |
|---|---|---|
| `address` | `string` | Email address (e.g., `john@example.com`) |
| `type` | `string` | Category: `work`, `personal`, `other` |
| `verified` | `boolean` | Whether the email has been verified |

**Name field**: Typically set to the email address itself.

#### Phone

| Property | Type | Description |
|---|---|---|
| `number` | `string` | Phone number |
| `type` | `string` | Category: `mobile`, `work`, `home`, `fax`, `other` |
| `country_code` | `string` | International dialing code (e.g., `+1`) |

**Name field**: Typically set to the formatted phone number.

#### Note

| Property | Type | Description |
|---|---|---|
| `content` | `string` | Note body text |
| `format` | `string` | Content format: `text`, `html`, `markdown` |

#### Tag

| Property | Type | Description |
|---|---|---|
| `label` | `string` | Tag display label |
| `color` | `string` | Hex color code for display |
| `category` | `string` | Tag grouping category |

**Name field**: Typically set to the tag label.

#### Meeting (MeetingID)

| Property | Type | Description |
|---|---|---|
| `platform` | `string` | Video platform (e.g., `zoom`, `teams`, `meet`) |
| `meeting_url` | `string` | Meeting join URL |
| `provider` | `string` | Service provider name |

#### Setting

| Property | Type | Description |
|---|---|---|
| `key` | `string` | Setting identifier |
| `value` | `any` | Setting value |
| `category` | `string` | Settings grouping |
| `description` | `string` | Human-readable description |

#### Preference

| Property | Type | Description |
|---|---|---|
| `category` | `string` | Preference grouping (indexed via `category_extracted`) |
| `key` | `string` | Preference key |
| `value` | `any` | Preference value |

#### User

| Property | Type | Description |
|---|---|---|
| `username` | `string` | User login name |
| `role` | `string` | User role (e.g., `admin`, `user`) |
| `preferences` | `object` | User-specific preferences |

#### SocialProfile

| Property | Type | Description |
|---|---|---|
| `platform` | `string` | Social network (e.g., `linkedin`, `twitter`) |
| `url` | `string` | Profile URL |
| `username` | `string` | Platform-specific username |

#### Consent

| Property | Type | Description |
|---|---|---|
| `type` | `string` | Consent type (e.g., `data_processing`, `email_marketing`) |
| `granted` | `boolean` | Whether consent was granted |
| `granted_at` | `string` | ISO 8601 timestamp |

#### Integration

| Property | Type | Description |
|---|---|---|
| `provider` | `string` | Integration provider |
| `status` | `string` | Connection status |
| `config` | `object` | Integration-specific configuration |

---

## 4. Relationship Types

### 4.1 Complete Relationship Type Union

```typescript
export type RelationType =
  // Contact relationships
  | 'has_email'             // Contact/Company -> Email
  | 'has_phone'             // Contact/Company -> Phone
  | 'has_social_profile'    // Contact -> SocialProfile
  | 'works_at'              // Contact -> Company
  | 'reports_to'            // Contact -> Contact
  | 'manages'               // Contact -> Contact
  // Company relationships
  | 'subsidiary_of'         // Company -> Company
  | 'partner_with'          // Company -> Company
  | 'competitor_of'         // Company -> Company
  // Meeting relationships
  | 'participated_in'       // Contact -> Meeting
  | 'organized'             // Contact -> Meeting
  | 'invited_to'            // Contact -> Meeting
  // Tag relationships
  | 'tagged_with'           // Entity -> Tag
  | 'categorized_as'        // Entity -> Tag
  // Settings relationships
  | 'configured_for'        // Setting -> Entity
  | 'prefers'               // User -> Preference
  // Note relationships
  | 'has_note'              // Entity -> Note
  // Generic relationships
  | 'related_to'            // Entity -> Entity
  | 'associated_with'       // Entity -> Entity
  | 'derived_from';         // Entity -> Entity
```

Custom relation types beyond this union are also permitted (the `relation_type` field accepts `RelationType | string`).

### 4.2 Relationship Details and Cardinality

| Relation Type | From | To | Cardinality | Properties (JSON) |
|---|---|---|---|---|
| `has_email` | Contact, Company | Email | 1:N | `is_primary: boolean` |
| `has_phone` | Contact, Company | Phone | 1:N | `is_primary: boolean` |
| `has_social_profile` | Contact | SocialProfile | 1:N | -- |
| `works_at` | Contact | Company | N:N | `is_current: boolean`, `position: string`, `start_date: string` |
| `reports_to` | Contact | Contact | N:1 | -- |
| `manages` | Contact | Contact | 1:N | -- |
| `subsidiary_of` | Company | Company | N:1 | -- |
| `partner_with` | Company | Company | N:N | -- |
| `competitor_of` | Company | Company | N:N | -- |
| `participated_in` | Contact | Meeting | N:N | -- |
| `organized` | Contact | Meeting | N:N | -- |
| `invited_to` | Contact | Meeting | N:N | -- |
| `tagged_with` | Any Entity | Tag | N:N | -- |
| `categorized_as` | Any Entity | Tag | N:N | -- |
| `has_note` | Any Entity | Note | 1:N | -- |
| `related_to` | Any Entity | Any Entity | N:N | -- |
| `associated_with` | Any Entity | Any Entity | N:N | -- |
| `derived_from` | Any Entity | Any Entity | N:1 | -- |

**Uniqueness constraint:** The `idx_relations_unique_active` index enforces that for any given (`from_entity_id`, `to_entity_id`, `relation_type`) triple, only one active (non-deleted) relation can exist.

### 4.3 Relationship Property Examples

```json
// has_email relation
{
  "is_primary": true
}

// works_at relation
{
  "is_current": true,
  "position": "Senior Engineer",
  "start_date": "2023-06-01"
}

// tagged_with relation
{}  // Typically no additional properties
```

---

## 5. Database Indexes

PersonalFlow uses an extensive set of indexes across multiple migration phases to achieve 10-100x performance improvements over baseline queries.

### 5.1 Core Table Indexes (Migration 1)

Created alongside the core tables in the initial migration.

**Entities table:**

| Index Name | Columns | Condition | Purpose |
|---|---|---|---|
| `idx_entities_type` | `type` | -- | Filter entities by type |
| `idx_entities_name` | `name` | -- | Name lookups |
| `idx_entities_created` | `created_at` | -- | Time-based queries |
| `idx_entities_deleted` | `deleted_at` | -- | Find deleted entities |
| `idx_entities_notes` | `type, created_at DESC` | `type = 'Note'` | Note listing |
| `idx_entities_tags` | `type, name` | `type = 'Tag'` | Tag lookups |
| `idx_entities_emails` | `type, name` | `type = 'Email'` | Email lookups |
| `idx_entities_phones` | `type, name` | `type = 'Phone'` | Phone lookups |
| `idx_entities_meeting_ids` | `type, name` | `type = 'MeetingID'` | Meeting lookups |
| `idx_entities_contacts` | `type, name` | `type = 'Contact'` | Contact lookups |
| `idx_entities_companies` | `type, name` | `type = 'Company'` | Company lookups |
| `idx_entities_type_current_created` | `type, is_current, created_at DESC` | `is_current = 1 AND deleted_at IS NULL` | Active entity listing |
| `idx_entities_name_lower` | `LOWER(name)` | `deleted_at IS NULL` | Case-insensitive name search |
| `idx_entities_email_value` | `json_extract(properties, '$.address')` | `type = 'Email'` | Email address lookup |
| `idx_entities_phone_value` | `json_extract(properties, '$.number')` | `type = 'Phone'` | Phone number lookup |
| `idx_entities_temporal` | `valid_from, valid_to` | `is_current = 1` | Temporal range queries |

**Relations table:**

| Index Name | Columns | Condition | Purpose |
|---|---|---|---|
| `idx_relations_from` | `from_entity_id` | -- | Outgoing relations |
| `idx_relations_to` | `to_entity_id` | -- | Incoming relations |
| `idx_relations_type` | `relation_type` | -- | Type filtering |
| `idx_relations_created` | `created_at` | -- | Time-based queries |
| `idx_relations_has_note` | `from_entity_id, to_entity_id, created_at DESC` | `relation_type = 'has_note'` | Note relations |
| `idx_relations_tagged_with` | `from_entity_id, to_entity_id` | `relation_type = 'tagged_with'` | Tag relations |
| `idx_relations_has_email` | `from_entity_id, to_entity_id` | `relation_type = 'has_email'` | Email relations |
| `idx_relations_has_phone` | `from_entity_id, to_entity_id` | `relation_type = 'has_phone'` | Phone relations |
| `idx_relations_has_meeting_id` | `from_entity_id, to_entity_id` | `relation_type = 'has_meeting_id'` | Meeting relations |
| `idx_relations_works_at` | `from_entity_id, to_entity_id` | `relation_type = 'works_at'` | Employment relations |
| `idx_relations_covering` | `from_entity_id, relation_type, to_entity_id, created_at, properties` | `deleted_at IS NULL` | Covering index |

**Observations table:**

| Index Name | Columns | Purpose |
|---|---|---|
| `idx_observations_entity` | `entity_id` | Observations by entity |
| `idx_observations_type` | `observation_type` | Type filtering |
| `idx_observations_observed` | `observed_at` | Time-based queries |

### 5.2 Performance Indexes (Migration 10)

Critical indexes added for 10-100x query improvements.

| Index Name | Columns | Condition | Purpose |
|---|---|---|---|
| `idx_relations_from_type` | `from_entity_id, relation_type` | `deleted_at IS NULL` | Composite relation lookups (most critical) |
| `idx_entities_email_address` | `json_extract(properties, '$.address')` | `type = 'Email' AND is_current = 1` | Fast email search |
| `idx_entities_phone_number` | `json_extract(properties, '$.number')` | `type = 'Phone' AND is_current = 1` | Fast phone search |

### 5.3 Advanced Performance Indexes (Migration 11)

| Index Name | Columns | Condition | Purpose |
|---|---|---|---|
| `idx_relations_to_type_current` | `to_entity_id, relation_type, is_current` | `deleted_at IS NULL` | Reverse relation lookups |
| `idx_entities_type_confidence_current` | `type, confidence, is_current` | `is_current = 1 AND deleted_at IS NULL` | Confidence filtering |
| `idx_entities_created_desc_current` | `created_at DESC` | `is_current = 1 AND deleted_at IS NULL` | Recent entities |
| `idx_entities_email_extracted` | `email_extracted` | `type = 'Email' AND is_current = 1 AND deleted_at IS NULL` | Generated column index |
| `idx_entities_phone_extracted` | `phone_extracted` | `type = 'Phone' AND is_current = 1 AND deleted_at IS NULL` | Generated column index |
| `idx_entities_contact_company` | `company_id_extracted` | `type = 'Contact' AND is_current = 1 AND deleted_at IS NULL` | Company employee queries |
| `idx_relations_type_confidence` | `relation_type, confidence` | `is_current = 1 AND deleted_at IS NULL` | High-confidence relations |

### 5.4 Relationship Optimization Indexes (Migration 14)

| Index Name | Columns | Condition | Purpose |
|---|---|---|---|
| `idx_entities_validation` | `id, is_current, deleted_at` | `is_current = 1 AND deleted_at IS NULL` | Entity validation |
| `idx_relations_validation` | `from_entity_id, relation_type, deleted_at` | `deleted_at IS NULL` | Relation validation |
| `idx_relations_stats_outgoing` | `from_entity_id, relation_type, deleted_at` | `deleted_at IS NULL` | Outgoing stats |
| `idx_relations_stats_incoming` | `to_entity_id, deleted_at` | `deleted_at IS NULL` | Incoming stats |
| `idx_relations_unique_active` | `from_entity_id, to_entity_id, relation_type` (UNIQUE) | `deleted_at IS NULL` | Uniqueness enforcement |
| `idx_relations_bidirectional` | `to_entity_id, from_entity_id, relation_type` | `deleted_at IS NULL` | Common connections |
| `idx_relations_temporal` | `from_entity_id, created_at` | `deleted_at IS NULL` | Temporal ordering |
| `idx_relations_all_entities` | `from_entity_id, to_entity_id, deleted_at` | `deleted_at IS NULL` | Orphan detection |
| `idx_relations_email_primary` | `from_entity_id, json_extract(properties, '$.is_primary')` | `relation_type = 'has_email' AND deleted_at IS NULL` | Primary email lookup |
| `idx_relations_employment_current` | `from_entity_id, json_extract(properties, '$.is_current')` | `relation_type = 'works_at' AND deleted_at IS NULL` | Current employment |
| `idx_relations_covering_full` | `from_entity_id, relation_type, to_entity_id, properties, confidence, created_at` | `deleted_at IS NULL` | Full covering index |

### 5.5 Specialized Indexes

**Preference category index (Migration 16):**

| Index Name | Columns | Condition | Purpose |
|---|---|---|---|
| `idx_entities_preference_category` | `category_extracted` | `type = 'Preference' AND is_current = 1 AND deleted_at IS NULL` | Category lookups |
| `idx_entities_preference_current` | `type, is_current` | `type = 'Preference' AND deleted_at IS NULL` | Preference listing |

**Dedupe key index (Migration 17):**

| Index Name | Columns | Condition | Purpose |
|---|---|---|---|
| `idx_entities_dedupe_primary_key` | `json_extract(properties, '$.dedupe_keys.primary_key')` | `type = 'Contact' AND primary_key IS NOT NULL` | O(1) duplicate detection |

**Embedding status indexes (Migration 13):**

| Index Name | Columns | Condition | Purpose |
|---|---|---|---|
| `idx_entities_embedding_status` | `embedding_status` | `embedding_status != 'none'` | Embedding lifecycle |

---

## 6. Additional Tables

Beyond the three core Knowledge Graph tables, PersonalFlow includes several operational and performance tables.

### 6.1 apple_sync_state

Tracks Apple Contacts synchronization state. Stored outside the Knowledge Graph per ADR-003 because sync state is operational metadata, not business data.

```sql
CREATE TABLE apple_sync_state (
  id TEXT PRIMARY KEY,
  contact_id TEXT,                                          -- FK to entities.id
  apple_identifier TEXT UNIQUE NOT NULL,                    -- Apple Contacts unique ID
  change_token TEXT,                                        -- Apple change tracking token
  last_synced DATETIME NOT NULL,
  sync_status TEXT NOT NULL
    CHECK(sync_status IN ('pending', 'synced', 'conflict', 'error')),
  sync_direction TEXT NOT NULL
    CHECK(sync_direction IN ('to_apple', 'from_apple', 'bidirectional')),
  conflict_data TEXT,                                       -- JSON conflict details
  metadata TEXT,                                            -- JSON sync metadata
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (contact_id) REFERENCES entities(id) ON DELETE CASCADE
);
```

### 6.2 contact_list_cache

A materialized cache table for contact list queries, providing 100x performance improvement for the primary contact list view. Maintained automatically by 12 SQLite triggers that react to changes in the `entities` and `relations` tables.

```sql
CREATE TABLE contact_list_cache (
  id TEXT PRIMARY KEY,                    -- FK to entities.id
  name TEXT,
  first_name TEXT,
  last_name TEXT,
  primary_email TEXT,                     -- Denormalized from has_email relation
  primary_phone TEXT,                     -- Denormalized from has_phone relation
  email_count INTEGER DEFAULT 0,
  phone_count INTEGER DEFAULT 0,
  current_company TEXT,                   -- Denormalized company name
  current_company_id TEXT,                -- FK to entities.id (Company)
  current_position TEXT,                  -- Denormalized from works_at relation
  linkedin_url TEXT,
  tags TEXT,                              -- JSON array of tag names
  tag_count INTEGER DEFAULT 0,
  last_interaction_date TEXT,
  last_interaction_type TEXT,
  note_count INTEGER DEFAULT 0,
  meeting_count INTEGER DEFAULT 0,
  confidence REAL DEFAULT 1.0,
  created_at TEXT,
  cached_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (id) REFERENCES entities(id) ON DELETE CASCADE,
  FOREIGN KEY (current_company_id) REFERENCES entities(id) ON DELETE SET NULL
);
```

**Triggers** (12 total):

| Trigger | Event | Purpose |
|---|---|---|
| `trg_contact_cache_insert` | `AFTER INSERT ON entities` | Create cache entry for new Contact |
| `trg_contact_cache_update` | `AFTER UPDATE ON entities` | Update cache on Contact modification |
| `trg_contact_cache_delete` | `AFTER UPDATE ON entities` | Remove cache on Contact soft delete |
| `trg_contact_cache_email_insert` | `AFTER INSERT ON relations` | Update primary email (is_primary=1) |
| `trg_contact_cache_email_count_insert` | `AFTER INSERT ON relations` | Update email count (non-primary) |
| `trg_contact_cache_phone_insert` | `AFTER INSERT ON relations` | Update primary phone (is_primary=1) |
| `trg_contact_cache_phone_count_insert` | `AFTER INSERT ON relations` | Update phone count (non-primary) |
| `trg_contact_cache_company_insert` | `AFTER INSERT ON relations` | Update company on works_at creation |
| `trg_contact_cache_company_update` | `AFTER UPDATE ON relations` | Update company on works_at change |
| `trg_contact_cache_tag_insert` | `AFTER INSERT ON relations` | Update tag list and count |
| `trg_contact_cache_note_insert` | `AFTER INSERT ON relations` | Update note count |
| `trg_contact_cache_relation_delete` | `AFTER UPDATE ON relations` | Recalculate all counts on relation soft delete |

### 6.3 integrations

Tracks OAuth integration metadata. Token values themselves are stored in the platform-native keystore (macOS Keychain, Windows Credential Manager), not in the database.

```sql
CREATE TABLE integrations (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL
    CHECK (provider IN ('gmail', 'linkedin', 'outlook', 'salesforce')),
  user_email TEXT,
  profile_id TEXT,
  status TEXT DEFAULT 'pending'
    CHECK (status IN ('pending', 'active', 'expired', 'revoked', 'disconnected')),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  authorized_at DATETIME,
  expires_at DATETIME,
  metadata TEXT                           -- JSON integration metadata
);
```

### 6.4 duplicate_groups

Tracks groups of potentially duplicate entities identified by deduplication algorithms.

```sql
CREATE TABLE duplicate_groups (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL DEFAULT 'Contact',
  confidence_score REAL NOT NULL
    CHECK (confidence_score >= 0.0 AND confidence_score <= 1.0),
  detection_method TEXT NOT NULL
    CHECK (detection_method IN ('vector', 'fuzzy', 'manual')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'reviewed', 'merged', 'skipped', 'dismissed')),
  reviewed_at DATETIME,
  reviewed_by TEXT,
  review_decision TEXT,
  review_notes TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  batch_id TEXT,                          -- Group operations by batch
  priority INTEGER DEFAULT 0             -- Processing priority
);
```

### 6.5 duplicate_group_members

Links entities to their duplicate group with per-field similarity scores.

```sql
CREATE TABLE duplicate_group_members (
  id TEXT PRIMARY KEY,
  duplicate_group_id TEXT NOT NULL,       -- FK to duplicate_groups
  entity_id TEXT NOT NULL,                -- FK to entities
  field_scores JSON,                      -- Per-field similarity scores
  is_representative INTEGER DEFAULT 0,   -- Whether this is the "golden record"
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (duplicate_group_id) REFERENCES duplicate_groups(id) ON DELETE CASCADE,
  FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE,
  UNIQUE(duplicate_group_id, entity_id)
);
```

### 6.6 merge_history

Audit trail for entity merge operations, supporting undo functionality.

```sql
CREATE TABLE merge_history (
  id TEXT PRIMARY KEY,
  source_entity_ids TEXT NOT NULL,        -- JSON array of merged entity IDs
  source_entity_type TEXT NOT NULL,
  target_entity_id TEXT NOT NULL,         -- FK to entities (surviving entity)
  field_selections JSON NOT NULL,         -- Which field values were chosen
  relationship_handling JSON,             -- How relationships were transferred
  merged_by TEXT NOT NULL,                -- User who performed the merge
  merged_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  merge_strategy TEXT DEFAULT 'manual',   -- manual|auto
  is_undone INTEGER DEFAULT 0,            -- Whether merge was reversed
  undone_at DATETIME,
  undone_by TEXT,
  undo_reason TEXT,
  duplicate_group_id TEXT,                -- FK to duplicate_groups (if from dedup)
  FOREIGN KEY (target_entity_id) REFERENCES entities(id),
  FOREIGN KEY (duplicate_group_id) REFERENCES duplicate_groups(id)
);
```

### 6.7 contact_snapshots

Pre-merge snapshots of entity state for undo support. Snapshots have optional TTL-based automatic cleanup.

```sql
CREATE TABLE contact_snapshots (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,                -- FK to entities
  entity_type TEXT NOT NULL DEFAULT 'Contact',
  snapshot_data JSON NOT NULL,            -- Complete entity state
  snapshot_relationships JSON,            -- Complete relationship state
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  snapshot_reason TEXT DEFAULT 'pre_merge',
  merge_history_id TEXT,                  -- FK to merge_history
  expires_at DATETIME,                    -- TTL for automatic cleanup
  FOREIGN KEY (entity_id) REFERENCES entities(id),
  FOREIGN KEY (merge_history_id) REFERENCES merge_history(id) ON DELETE CASCADE
);
```

### 6.8 embeddings_errors

Tracks embedding generation failures for debugging and retry mechanisms.

```sql
CREATE TABLE embeddings_errors (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,                -- FK to entities
  entity_type TEXT NOT NULL,
  error_message TEXT NOT NULL,
  error_stack TEXT,
  attempt_count INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_attempt_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
);
```

---

## 7. Migration History

PersonalFlow uses a sequential migration system. Each migration is a TypeScript file with `up()` and `down()` functions.

| # | Migration ID | Name | Description |
|---|---|---|---|
| 1 | `20251001000000` | create-kg-core-tables | Create entities, relations, observations tables with 20+ indexes |
| 2 | `20251001100000` | add-company-domain-index | Add index for company domain lookups |
| 3 | `20251004000000` | add-missing-is-current-column | Ensure is_current column exists on all tables |
| 4 | `20251004120000` | create-apple-sync-state-table | Apple Contacts sync state tracking (ADR-003) |
| 5 | `20251004192346` | add-apple-sync-indexes | Performance indexes for Apple sync queries |
| 6 | `20251005000000` | add-oauth-tokens-table | OAuth integration metadata table |
| 7 | `20251008000000` | add-contact-list-cache | Materialized cache with 12 triggers for 100x contact list speedup |
| 8 | `20251009080210` | cleanup-duplicate-settings | Remove duplicate Setting entities |
| 9 | `20251022000000` | update-schema-add-deleted-columns | Add deleted_at, source, audit columns to relations |
| 10 | `20251023000000` | add-performance-indexes | 5 critical indexes (10-100x faster queries) |
| 11 | `20251026000000` | add-advanced-performance-indexes | Generated columns + 7 advanced indexes |
| 12 | `20251029000000` | deprecate-secure-config-table | Drop secure_config; credentials moved to OS keystore |
| 13 | `20251104000000` | add-embedding-status | embedding_status column + embeddings_errors table |
| 14 | `20251108000000` | optimize-relationship-indexes | 11 relationship-specific indexes (validation, stats, traversal) |
| 15 | `20251117000000` | add-dedup-merge-tables | duplicate_groups, duplicate_group_members, merge_history, contact_snapshots |
| 16 | `20251122000000` | add-preference-category-index | Preference category generated column + index |
| 17 | `20251219000000` | add-dedupe-key-index | O(1) hash-based dedupe key index for Contacts |

---

## 8. PRAGMA Optimizations

PersonalFlow configures SQLite with performance-oriented PRAGMA settings applied at database initialization.

```sql
PRAGMA journal_mode = WAL;        -- Write-Ahead Logging for concurrent reads
PRAGMA synchronous = NORMAL;      -- Balanced durability (safe with WAL)
PRAGMA cache_size = -64000;       -- 64MB page cache (negative = KB)
PRAGMA foreign_keys = ON;         -- Enforce foreign key constraints
PRAGMA temp_store = MEMORY;       -- In-memory temporary tables and indexes
```

### PRAGMA Details

| PRAGMA | Value | Effect |
|---|---|---|
| `journal_mode` | `WAL` | Enables Write-Ahead Logging. Allows concurrent read access while writing. 3-5x improvement for mixed read/write workloads. |
| `synchronous` | `NORMAL` | Reduces fsync calls compared to `FULL`. With WAL mode, this is safe against corruption except in power-loss scenarios (OS-level crash is still safe). |
| `cache_size` | `-64000` | Allocates 64MB for SQLite's page cache. Keeps frequently accessed pages in memory, reducing disk I/O. Negative value specifies kilobytes. |
| `foreign_keys` | `ON` | Enforces referential integrity. All `FOREIGN KEY` constraints in the schema are validated on insert, update, and delete. Required for `ON DELETE CASCADE` to work. |
| `temp_store` | `MEMORY` | Temporary tables and indexes (used during sorting, grouping, and CTE evaluation) are stored in RAM instead of disk. Speeds up complex queries. |

---

## 9. Vector Embeddings

PersonalFlow uses vector embeddings for semantic search, duplicate detection, and entity clustering.

### Embedding Model

| Property | Value |
|---|---|
| Model | `Xenova/all-MiniLM-L6-v2` (via Transformers.js) |
| Dimensions | 384 |
| Storage format | BLOB column in entities table |
| Similarity metric | Cosine similarity (via `vec_distance_l2` with sqlite-vec) |

### Embedding Lifecycle

```
Entity Created
  |
  v
embedding_status = 'none'
  |
  v
Embedding queued
  |
  v
embedding_status = 'pending'
  |
  +---> Success ---> embedding_status = 'ready', embedding = <384-dim BLOB>
  |
  +---> Failure ---> embedding_status = 'failed', error logged to embeddings_errors
                     |
                     +---> Retry (up to N attempts)
```

### Text Generation Model

| Property | Value |
|---|---|
| Model | `Xenova/flan-t5-base` (580M parameters) |
| Purpose | Text generation for intelligence features |
| Runtime | Transformers.js (local-first, no cloud API) |

### Vector Search Implementation

The `SqliteVecRepository` provides brute-force vector similarity search using the sqlite-vec extension.

**Performance characteristics:**

| Dataset Size | Query Time |
|---|---|
| 1,000 entities | 5-10ms |
| 10,000 entities | 10-20ms |
| 100,000 entities | 50-100ms |

For datasets exceeding 50,000 entities, the architecture supports upgrading to HNSW indexing (vectorlite).

### AI Provider Fallback

PersonalFlow uses an `AIProviderManager` with automatic fallback:

1. **Primary**: Ollama (local LLM server, if available)
2. **Fallback**: Transformers.js (in-process, always available)

All AI processing runs locally. No data is sent to external APIs.

---

## 10. Repository Layer

The repository layer provides a clean abstraction over raw SQL, with prepared statement caching, performance monitoring, and transaction support.

### Repository Architecture

```
IRepository<T, TCreate, TUpdate>     (interface)
  |
  v
BaseRepository<T, TCreate, TUpdate>  (abstract class)
  |-- LRU statement cache (100 entries, 30-min TTL)
  |-- Performance monitoring
  |-- Transaction support (sync and async)
  |-- Soft delete support
  |
  +-- EntityRepository               (entities table)
  +-- RelationRepository             (relations table)
  +-- AppleSyncStateRepository        (apple_sync_state table)
  +-- ContactSnapshotRepository       (contact_list_cache / contact_snapshots)
  +-- DuplicateGroupRepository        (duplicate_groups, duplicate_group_members)
  +-- MergeHistoryRepository          (merge_history)
  +-- SqliteVecRepository             (vector operations via sqlite-vec)
```

### Repository Capabilities

| Repository | Table(s) | Key Operations |
|---|---|---|
| `EntityRepository` | `entities` | CRUD, search by type/property, soft delete/restore, batch create, embedding management, JSON property queries, version history |
| `RelationRepository` | `relations` | CRUD, graph traversal (depth 1-2: JOINs, depth 3+: recursive CTEs), shortest path, bidirectional search, batch create, cycle detection |
| `AppleSyncStateRepository` | `apple_sync_state` | Sync state tracking, conflict resolution, batch updates |
| `ContactSnapshotRepository` | `contact_list_cache`, `contact_snapshots` | Contact list caching, pre-merge snapshots |
| `DuplicateGroupRepository` | `duplicate_groups`, `duplicate_group_members` | Dedup group management, member management, batch review |
| `MergeHistoryRepository` | `merge_history` | Merge audit trail, undo support |
| `SqliteVecRepository` | (entities via sqlite-vec) | Vector similarity search, batch indexing, performance metrics |

### Graph Traversal Strategy

The `RelationRepository` uses a depth-aware query strategy:

| Depth | Strategy | Performance |
|---|---|---|
| 1 | Single JOIN query | ~10ms for 100 relations |
| 2 | Two-hop JOIN query | ~50ms for complex graphs |
| 3+ | Recursive CTE with cycle detection | ~100ms for depth 10 on chain of 20 nodes |

```typescript
// Depth 1-2: Optimized JOINs
const network = await relationRepo.getEntityNetwork(entityId, 2);

// Depth 3+: Recursive CTE
const paths = await relationRepo.traverseFromEntity(entityId, undefined, 5);

// Shortest path between two entities
const path = await relationRepo.findShortestPath(entityA, entityB, 6);
```

---

## 11. TypeScript Type Definitions

### 11.1 Core Entity Types

```typescript
// src/types/kg/entity.types.ts

export interface Entity {
  id: string;
  type: EntityType;
  name: string | null;
  properties: Record<string, any> | null;
  embedding?: Buffer;

  // Knowledge Graph metadata
  confidence: number;
  source?: string;
  source_metadata?: Record<string, any>;

  // Encryption
  is_encrypted?: number;
  encryption_key_id?: string;
  encrypted_properties?: Buffer;

  // Temporal
  valid_from?: string;
  valid_to?: string;
  is_current: number;

  // Audit
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
  created_by?: string;
  updated_by?: string;
}
```

### 11.2 Core Relation Types

```typescript
// src/services/kg/RelationshipService.types.ts

export interface Relation {
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: RelationType | string;
  properties?: Record<string, any>;

  // Relationship metadata
  strength?: number;
  confidence?: number;
  source?: string;
  source_metadata?: Record<string, any>;

  // Temporal
  valid_from?: Date;
  valid_to?: Date;
  is_current?: boolean;

  // Audit
  created_at?: Date;
  updated_at?: Date;
  created_by?: string;
}
```

### 11.3 Repository-Level Types

```typescript
// src/repositories/interfaces/IEntityRepository.ts

export interface EntityCreateData {
  type: string;
  name: string;
  properties: Record<string, any>;
  confidence?: number;
  source?: string;
  encrypted_properties?: string;
  embedding?: Buffer;
  created_by?: string;
  updated_by?: string;
}

export interface EntityUpdateData {
  name?: string;
  properties?: Record<string, any>;
  confidence?: number;
  source?: string;
  encrypted_properties?: string;
  embedding?: Buffer;
}

export interface EntitySearchOptions {
  type?: string;
  types?: string[];
  query?: string;
  limit?: number;
  offset?: number;
  confidence_threshold?: number;
  include_deleted?: boolean;
  orderBy?: 'name' | 'type' | 'created_at' | 'updated_at' | 'confidence';
  orderDirection?: 'ASC' | 'DESC';
}
```

```typescript
// src/repositories/interfaces/IRelationRepository.ts

export interface RelationCreateData {
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  properties?: Record<string, any>;
  confidence?: number;
  source?: string;
  created_by?: string;
  updated_by?: string;
}

export interface RelationUpdateData {
  relation_type?: string;
  properties?: Record<string, any>;
  confidence?: number;
  source?: string;
}

export interface RelationSearchOptions {
  from_entity_id?: string;
  to_entity_id?: string;
  relation_type?: string;
  relation_types?: string[];
  bidirectional?: boolean;
  limit?: number;
  offset?: number;
  confidence_threshold?: number;
  include_deleted?: boolean;
  orderBy?: 'relation_type' | 'created_at' | 'updated_at' | 'confidence';
  orderDirection?: 'ASC' | 'DESC';
}
```

### 11.4 Query and Result Types

```typescript
// src/types/kg/entity.types.ts

export interface EntityQueryFilter {
  type?: EntityType | EntityType[];
  properties?: Record<string, any>;
  created_after?: Date;
  created_before?: Date;
  updated_after?: Date;
  updated_before?: Date;
  confidence_min?: number;
  confidence_max?: number;
  is_current?: boolean;
}

export interface EntityQueryOptions {
  limit?: number;
  offset?: number;
  order_by?: string;
  order_direction?: 'ASC' | 'DESC';
  include_deleted?: boolean;
}

export interface EntityQueryResult {
  entities: Entity[];
  total: number;
  limit: number;
  offset: number;
}

export interface ContactListItem {
  contact_id: string;
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  primary_email: string | null;
  primary_phone: string | null;
  company_name: string | null;
  company_id: string | null;
  job_title: string | null;
  last_interaction_date: string | null;
  interaction_count: number;
  tags: string[];
  confidence: number;
}
```

### 11.5 Batch Operation Types

```typescript
export interface BatchCreateOptions {
  entities: Array<{
    type: EntityType;
    data: EntityCreateData;
  }>;
  stopOnError?: boolean;
}

export interface BatchResult<T> {
  total: number;
  successful: number;
  failed: number;
  errors: Array<{ index: number; id?: string; error: string }>;
  results: T[];
}
```

### 11.6 Network Graph Types

```typescript
// src/services/kg/RelationshipService.types.ts

export interface NetworkGraph {
  rootEntity: Entity;
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  metadata: {
    totalNodes: number;
    totalEdges: number;
    maxDepth: number;
    cyclesDetected: number;
    executionTimeMs: number;
  };
}

export interface NetworkNode {
  entity: Entity;
  depth: number;
  path: string[];        // Entity IDs from root to this node
}

export interface NetworkEdge {
  from: string;           // Entity ID
  to: string;             // Entity ID
  relationType: string;
  properties?: any;
}

export interface NetworkTraversalOptions {
  relationTypes?: string[];
  entityTypes?: string[];
  includeMetadata?: boolean;
}
```

---

## 12. Performance Characteristics

### 12.1 Query Performance After Optimizations

| Operation | Before Optimization | After Optimization | Improvement |
|---|---|---|---|
| Entity validation | 100ms | 10ms | 10x |
| Relationship statistics | 500ms | 10ms | 50x |
| Network traversal (depth 1) | 200ms | 15ms | 13x |
| Existence checks | 50ms | <1ms | 100x |
| Contact list query | 500ms+ | ~5ms | 100x (via cache) |
| Email/phone lookup | 100ms | <5ms | 20x+ |
| Common connections | 200ms | 10ms | 20x |
| Reverse relation lookups | 100ms | 5ms | 20x |
| Preference category queries | 300ms | <5ms | 60x+ |

### 12.2 Index Strategy Summary

The index strategy follows these principles:

1. **Partial indexes** -- Most indexes include `WHERE deleted_at IS NULL` and/or `WHERE is_current = 1` conditions to exclude soft-deleted records and reduce index size.
2. **Covering indexes** -- Key query paths include all selected columns in the index to avoid table lookups entirely.
3. **Generated columns** -- Virtual columns extract JSON values (`email_extracted`, `phone_extracted`, `company_id_extracted`, `category_extracted`) for direct indexing without storage overhead.
4. **JSON extraction indexes** -- Where generated columns are not used, `json_extract()` indexes enable fast property-based lookups.
5. **Composite indexes** -- Multi-column indexes match common query patterns (e.g., `from_entity_id + relation_type`).

### 12.3 Prepared Statement Caching

The `BaseRepository` maintains an LRU cache of 100 prepared statements with a 30-minute TTL. This eliminates repeated query compilation overhead for frequently executed queries.

### 12.4 Transaction Performance

- Batch operations (create, update, delete) run within a single SQLite transaction for atomicity.
- The `EntityRepository.createMany()` and `RelationRepository.createMany()` methods use synchronous transaction APIs (`db.transaction()`) for maximum throughput.
- WAL mode allows concurrent reads during write transactions.

### 12.5 Cache Architecture

| Cache Layer | Mechanism | Invalidation |
|---|---|---|
| Contact list | `contact_list_cache` table + 12 SQLite triggers | Automatic (trigger-based) |
| Prepared statements | LRU cache in BaseRepository (100 entries, 30-min TTL) | TTL + manual clear |
| Entity service | In-memory LRU cache in EntityServiceFacade | Manual invalidation on write |

---

## Source Files

| File | Description |
|---|---|
| `/src/types/kg/entity.types.ts` | Core entity and relation TypeScript types |
| `/src/services/kg/EntityService.types.ts` | EntityService interface and re-exported types |
| `/src/services/kg/RelationshipService.types.ts` | RelationshipService interface and relation types |
| `/src/services/kg/SearchService.types.ts` | SearchService interface and search types |
| `/src/repositories/interfaces/IEntityRepository.ts` | EntityRepository interface |
| `/src/repositories/interfaces/IRelationRepository.ts` | RelationRepository interface |
| `/src/repositories/interfaces/IVectorRepository.ts` | VectorRepository interface |
| `/src/repositories/EntityRepository.ts` | EntityRepository implementation |
| `/src/repositories/RelationRepository.ts` | RelationRepository implementation |
| `/src/repositories/BaseRepository.ts` | Base repository with caching and monitoring |
| `/src/repositories/vector/SqliteVecRepository.ts` | Vector similarity search implementation |
| `/src/database/migrations/` | All 17 migration files |
