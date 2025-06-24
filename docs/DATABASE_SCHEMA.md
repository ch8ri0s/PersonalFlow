# PersonalFlow CRM Database Schema Documentation

## Overview

PersonalFlow CRM uses a SQLite database with AES-256 encryption for secure local data storage. The schema has evolved from a traditional relational model to a **hybrid graph-relational architecture** for maximum flexibility and relationship modeling.

### Key Features:
- **Graph-first data model** with entities, observations, and relations
- **Unified contact methods** (emails, phones, addresses, social media)
- **Flexible relationship mapping** between any entities
- **Timeline activities** and notes
- **AI-enhanced data** with confidence scores
- **Comprehensive security** and data validation

## Database Configuration

- **Engine**: SQLite 3.x with better-sqlite3
- **Encryption**: AES-256 with keys stored in system keychain
- **Location**: `~/Library/Application Support/personalflow/database.db` (macOS)
- **Schema Version**: Latest (managed through Umzug migrations)
- **WAL Mode**: Enabled for concurrent read/write performance
- **Architecture**: Hybrid graph-relational with backward compatibility views

## Core Entity Models

### 1. Contacts (Streamlined Core Entity)

The central entity representing people, streamlined for the graph-first architecture.

```sql
CREATE TABLE contacts (
  id TEXT PRIMARY KEY,                    -- UUID v4
  first_name TEXT NOT NULL,               -- Pascal Case formatted (e.g., "John Paul")
  last_name TEXT NOT NULL,                -- Pascal Case formatted (e.g., "Smith Jones")
  notes TEXT,                            -- Free-form notes (XSS sanitized)
  last_contacted DATETIME,               -- ISO 8601 timestamp
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

**Key Changes:**
- **Streamlined design**: Multi-value fields moved to `contact_methods` table
- **Graph integration**: Contacts can be linked to graph entities
- **Backward compatibility**: Views provide access to old structure

**Key Features:**
- **Input Validation**: Names use pattern `/^[a-zA-Z\s\-\u00C0-\u024F\u1E00-\u1EFF]+$/` (supports international characters)
- **Automatic Formatting**: Names and companies formatted to Pascal Case
- **Email Validation**: RFC 5322 compliant with security checks
- **Phone Formatting**: Automatically formatted to E.164 international standard
- **XSS Protection**: All text fields sanitized against script injection
- **Unicode Support**: Full support for international names and characters

### 2. Contact Methods (Unified Multi-Value Table)

Unified table for all contact methods (emails, phones, addresses, social media, etc.).

```sql
CREATE TABLE contact_methods (
  id TEXT PRIMARY KEY,
  contact_id TEXT NOT NULL,
  method_type TEXT NOT NULL,              -- 'email', 'phone', 'meeting', 'address', 'social'
  subtype TEXT,                          -- Type-specific subtype (e.g., 'work', 'personal', 'linkedin')
  value TEXT NOT NULL,                   -- The actual contact method value
  is_primary BOOLEAN DEFAULT 0,          -- Primary method per type per contact
  metadata JSON,                         -- Additional structured data
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
  CHECK (method_type IN ('email', 'phone', 'meeting', 'address', 'social'))
);
```

**Examples:**
- **Email**: `method_type='email'`, `subtype='work'`, `value='john@company.com'`
- **Phone**: `method_type='phone'`, `subtype='mobile'`, `value='+15551234567'`, `metadata='{"is_whatsapp": true}'`
- **Address**: `method_type='address'`, `subtype='work'`, `value='123 Main St, City, State'`, `metadata='{"street": "123 Main St", "city": "City"}'`
- **Social**: `method_type='social'`, `subtype='linkedin'`, `value='https://linkedin.com/in/john'`
- **Meeting**: `method_type='meeting'`, `subtype='zoom'`, `value='john.doe.zoom'`

### 3. Graph Entity Model

The core of the graph-first architecture - entities can represent companies, people, projects, events, etc.

#### Entities (Graph Nodes)
```sql
CREATE TABLE entities (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,                    -- Entity type (e.g., 'Company', 'Person', 'Project')
  name TEXT NOT NULL,                    -- Entity name
  description TEXT,                      -- Entity description
  properties JSON,                       -- Flexible properties storage
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

**Example Company Entity:**
```json
{
  "id": "company-123",
  "type": "Company",
  "name": "TechCorp Inc",
  "description": "Leading technology company",
  "properties": {
    "domain": "techcorp.com",
    "industry": "Technology",
    "sector": "Software",
    "size": "100-500",
    "location": "San Francisco, CA",
    "website": "https://techcorp.com",
    "linkedin": "https://linkedin.com/company/techcorp",
    "logo_url": "https://techcorp.com/logo.png",
    "confidence_score": 0.95
  }
}
```

### 4. Graph Relationships

#### Relations (Graph Edges)
Flexible relationships between any entities in the graph.

```sql
CREATE TABLE relations (
  id TEXT PRIMARY KEY,
  from_entity_id TEXT NOT NULL,          -- Source entity
  to_entity_id TEXT NOT NULL,            -- Target entity
  type TEXT NOT NULL,                    -- Relationship type
  properties JSON,                       -- Relationship properties
  confidence REAL DEFAULT 1.0,          -- Confidence score (0.0-1.0)
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
  FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
);
```

**Example Employment Relationship:**
```json
{
  "from_entity_id": "contact-123",
  "to_entity_id": "company-456",
  "type": "employment",
  "properties": {
    "role": "Senior Software Engineer",
    "start_date": "2022-01-15",
    "end_date": null,
    "is_primary": true,
    "detection_method": "linkedin"
  },
  "confidence": 0.92
}
```

#### Observations (Entity Attributes)
Flexible attributes and facts about entities.

```sql
CREATE TABLE observations (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  type TEXT NOT NULL,                    -- Observation type
  content TEXT NOT NULL,                 -- Observation content
  confidence REAL DEFAULT 1.0,          -- Confidence score
  source TEXT,                           -- Data source
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
);
```

## Business Logic Models

### 5. Deals/Opportunities

```sql
CREATE TABLE deals (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,                    -- Deal name/title
  stage TEXT NOT NULL,                   -- Sales stage
  value DECIMAL(10,2),                   -- Deal value
  currency TEXT DEFAULT 'USD',           -- Currency code
  status TEXT,                           -- Deal status
  close_date DATE,                       -- Expected close date
  probability INTEGER,                   -- Close probability (0-100)
  description TEXT,                      -- Deal description
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### 6. Partnerships

```sql
CREATE TABLE partnerships (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,                    -- Partnership name
  type TEXT NOT NULL,                    -- Partnership type
  start_date DATE,                       -- Partnership start
  end_date DATE,                         -- Partnership end
  status TEXT,                           -- Current status
  notes TEXT,                            -- Partnership notes
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

## Activity and Content Models

### 7. Activities (Timeline Events)

```sql
CREATE TABLE activities (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,                    -- Activity type (e.g., 'email', 'call', 'meeting')
  entity_type TEXT NOT NULL,             -- Target entity type ('contact', 'company', 'deal')
  entity_id TEXT NOT NULL,               -- Target entity ID
  title TEXT NOT NULL,                   -- Activity title
  description TEXT,                      -- Activity description
  metadata JSON,                         -- Additional structured data
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### 8. Notes

```sql
CREATE TABLE notes (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,             -- 'contact', 'company', 'deal', etc.
  entity_id TEXT NOT NULL,               -- Target entity ID
  content TEXT NOT NULL,                 -- Note content (XSS sanitized)
  ai_summary TEXT,                       -- AI-generated summary
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### 9. Tags

```sql
CREATE TABLE tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,             -- Tag name
  color TEXT,                            -- Hex color code
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

## Relationship Tables

### 10. Deal Participants

```sql
CREATE TABLE deal_participants (
  id TEXT PRIMARY KEY,
  deal_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,             -- 'contact' or 'company'
  entity_id TEXT NOT NULL,               -- Contact or company ID
  role TEXT,                             -- Role in deal
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (deal_id) REFERENCES deals(id) ON DELETE CASCADE
);
```

### 11. Partnership Entities

```sql
CREATE TABLE partnership_entities (
  id TEXT PRIMARY KEY,
  partnership_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,             -- 'contact' or 'company'
  entity_id TEXT NOT NULL,               -- Contact or company ID
  role TEXT NOT NULL,                    -- Role in partnership
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (partnership_id) REFERENCES partnerships(id) ON DELETE CASCADE
);
```

### 12. Entity Tags

```sql
CREATE TABLE entity_tags (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,             -- 'contact', 'company', 'deal', etc.
  entity_id TEXT NOT NULL,               -- Target entity ID
  tag_id TEXT NOT NULL,                  -- Tag ID
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);
```

## System Tables

### 13. Settings

```sql
CREATE TABLE settings (
  key TEXT PRIMARY KEY,                  -- Setting key
  value TEXT,                            -- Setting value (may be encrypted)
  encrypted BOOLEAN DEFAULT 0,           -- Whether value is encrypted
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### 14. Users

```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,            -- User email (validated)
  name TEXT,                             -- User display name
  language TEXT DEFAULT 'en',            -- Preferred language
  avatar_url TEXT,                       -- User avatar URL
  encrypted_master_key TEXT NOT NULL,    -- Encrypted master key for AES-256
  biometric_enabled BOOLEAN DEFAULT 0,   -- Biometric authentication enabled
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

## Utility Tables

### 15. Company Bookmarks

```sql
CREATE TABLE company_bookmarks (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
);
```

### 16. Sync Log

```sql
CREATE TABLE sync_log (
  id TEXT PRIMARY KEY,
  operation TEXT NOT NULL,               -- CRUD operation
  entity_type TEXT NOT NULL,             -- Entity type modified
  entity_id TEXT NOT NULL,               -- Entity ID
  device_id TEXT NOT NULL,               -- Device identifier
  timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

## Knowledge Graph Tables

### 17. Entities (Knowledge Graph)

```sql
CREATE TABLE entities (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,                    -- Entity type
  name TEXT NOT NULL,                    -- Entity name
  description TEXT,                      -- Entity description
  properties JSON,                       -- Additional properties
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### 18. Observations

```sql
CREATE TABLE observations (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  type TEXT NOT NULL,                    -- Observation type
  content TEXT NOT NULL,                 -- Observation content
  confidence REAL DEFAULT 1.0,          -- Confidence score
  source TEXT,                           -- Data source
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
);
```

### 19. Relations

```sql
CREATE TABLE relations (
  id TEXT PRIMARY KEY,
  from_entity_id TEXT NOT NULL,
  to_entity_id TEXT NOT NULL,
  type TEXT NOT NULL,                    -- Relationship type
  properties JSON,                       -- Relationship properties
  confidence REAL DEFAULT 1.0,          -- Confidence score
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (from_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
  FOREIGN KEY (to_entity_id) REFERENCES entities(id) ON DELETE CASCADE
);
```

## Performance Indexes

Critical indexes for query performance in the graph-first architecture:

```sql
-- Contact indexes
CREATE INDEX idx_contacts_name ON contacts(first_name, last_name);
CREATE INDEX idx_contacts_last_contacted ON contacts(last_contacted);
CREATE INDEX idx_contacts_created_at ON contacts(created_at);

-- Contact methods indexes (unified table)
CREATE INDEX idx_contact_methods_contact_id ON contact_methods(contact_id);
CREATE INDEX idx_contact_methods_method_type ON contact_methods(method_type);
CREATE INDEX idx_contact_methods_value ON contact_methods(value);
CREATE INDEX idx_contact_methods_primary ON contact_methods(method_type, is_primary);
CREATE INDEX idx_contact_methods_type_subtype ON contact_methods(method_type, subtype);
CREATE UNIQUE INDEX idx_contact_methods_primary_per_type ON contact_methods(contact_id, method_type) WHERE is_primary = 1;

-- Graph entity indexes
CREATE INDEX idx_entities_type ON entities(type);
CREATE INDEX idx_entities_name ON entities(name);
CREATE INDEX idx_entities_created_at ON entities(created_at);

-- Graph observation indexes
CREATE INDEX idx_observations_entity_id ON observations(entity_id);
CREATE INDEX idx_observations_type ON observations(type);
CREATE INDEX idx_observations_confidence ON observations(confidence);
CREATE INDEX idx_observations_entity_type ON observations(entity_id, type);

-- Graph relation indexes (critical for traversals)
CREATE INDEX idx_relations_from_entity ON relations(from_entity_id);
CREATE INDEX idx_relations_to_entity ON relations(to_entity_id);
CREATE INDEX idx_relations_type ON relations(type);
CREATE INDEX idx_relations_confidence ON relations(confidence);
CREATE INDEX idx_relations_from_to ON relations(from_entity_id, to_entity_id);
CREATE INDEX idx_relations_type_confidence ON relations(type, confidence);

-- Activity indexes
CREATE INDEX idx_activities_entity ON activities(entity_type, entity_id);
CREATE INDEX idx_notes_entity ON notes(entity_type, entity_id);

-- Tag indexes
CREATE INDEX idx_entity_tags_entity ON entity_tags(entity_type, entity_id);
CREATE INDEX idx_entity_tags_tag ON entity_tags(tag_id);
```

## Useful Views

### Contact Details View (Graph-Based)
```sql
CREATE VIEW contact_details AS
SELECT 
  c.*,
  primary_email.value as email,
  primary_phone.value as phone,
  primary_company.name as company_name,
  primary_company.id as company_id
FROM contacts c
LEFT JOIN contact_methods primary_email ON c.id = primary_email.contact_id 
  AND primary_email.method_type = 'email' AND primary_email.is_primary = 1
LEFT JOIN contact_methods primary_phone ON c.id = primary_phone.contact_id 
  AND primary_phone.method_type = 'phone' AND primary_phone.is_primary = 1
LEFT JOIN relations employment ON c.id = employment.from_entity_id 
  AND employment.type = 'employment' 
  AND JSON_EXTRACT(employment.properties, '$.is_primary') = 1
LEFT JOIN entities primary_company ON employment.to_entity_id = primary_company.id 
  AND primary_company.type = 'Company';
```

### Company Details View (Graph-Based)
```sql
CREATE VIEW company_details AS
SELECT 
  e.*,
  COUNT(DISTINCT employment.from_entity_id) as contact_count
FROM entities e
LEFT JOIN relations employment ON e.id = employment.to_entity_id 
  AND employment.type = 'employment'
WHERE e.type = 'Company'
GROUP BY e.id;
```

### Contact Methods Summary View
```sql
CREATE VIEW contact_methods_summary AS
SELECT 
  contact_id,
  GROUP_CONCAT(CASE WHEN method_type = 'email' AND is_primary = 1 THEN value END) as primary_email,
  GROUP_CONCAT(CASE WHEN method_type = 'phone' AND is_primary = 1 THEN value END) as primary_phone,
  COUNT(CASE WHEN method_type = 'email' THEN 1 END) as email_count,
  COUNT(CASE WHEN method_type = 'phone' THEN 1 END) as phone_count,
  COUNT(CASE WHEN method_type = 'address' THEN 1 END) as address_count,
  COUNT(CASE WHEN method_type = 'social' THEN 1 END) as social_count
FROM contact_methods
GROUP BY contact_id;
```

### Activity Timeline View
```sql
CREATE VIEW activity_timeline AS
SELECT 
  a.*,
  COALESCE(c.first_name || ' ' || c.last_name, e.name) as entity_name
FROM activities a
LEFT JOIN contacts c ON a.entity_type = 'contact' AND a.entity_id = c.id
LEFT JOIN entities e ON a.entity_type != 'contact' AND a.entity_id = e.id
ORDER BY a.created_at DESC;
```

## Data Validation Rules

### Contact Validation
- **Names**: Required, 1-100 characters, letters/spaces/hyphens only, Unicode support
- **Email**: Optional, RFC 5322 compliant, max 254 characters, XSS protection
- **Phone**: Optional, E.164 format, international formatting applied
- **URLs**: HTTPS/HTTP only, dangerous protocols blocked
- **Text Fields**: XSS sanitization, length limits, CSV injection prevention

### Company Validation
- **Name**: Required, Pascal Case formatting
- **Domain**: Optional, valid domain format
- **URLs**: Same as contact URL validation

### Security Features
- **SQL Injection Prevention**: All queries use parameterized statements
- **XSS Protection**: HTML/JavaScript stripped from text fields
- **CSV Injection Prevention**: Formula prefixes neutralized
- **Encryption**: Database encrypted with AES-256, keys in system keychain
- **Data Integrity**: Foreign key constraints, unique indexes

## Migration History

The database evolves through timestamped migrations:

1. **20231015000000**: Add reminders table
2. **20240320000000**: Add LinkedIn credentials table
3. **20241227000000**: Enhance company tracking
4. **20250101000000**: Add knowledge graph tables
5. **20250102000000**: Add company bookmarks table
6. **20250614000000**: Add contact interactions table
7. **20250620000000**: Unify contact data model
8. **20250622000000**: Add missing companies columns
9. **20250623000000**: Add missing contact fields
10. **20250624000000**: Add contact addresses table
11. **🔄 20250624000000**: **Refactor to Graph Schema** (Major architectural change)
12. **20250701000000**: Add sector column to companies

## Usage Patterns

### Common Queries (Graph-Based)

**Find contacts by company (graph-based):**
```sql
SELECT c.*, e.name as company_name
FROM contacts c
JOIN relations r ON c.id = r.from_entity_id 
  AND r.type = 'employment'
  AND JSON_EXTRACT(r.properties, '$.is_primary') = 1
JOIN entities e ON r.to_entity_id = e.id AND e.type = 'Company'
WHERE e.name LIKE '%TechCorp%';
```

**Get all contact methods for a contact:**
```sql
SELECT 
  method_type,
  subtype,
  value,
  is_primary,
  metadata
FROM contact_methods
WHERE contact_id = ?
ORDER BY method_type, is_primary DESC;
```

**Find entities by relationship type:**
```sql
SELECT 
  from_e.name as from_entity,
  to_e.name as to_entity,
  r.type as relationship_type,
  r.properties,
  r.confidence
FROM relations r
JOIN entities from_e ON r.from_entity_id = from_e.id
JOIN entities to_e ON r.to_entity_id = to_e.id
WHERE r.type = 'employment'
  AND r.confidence > 0.8
ORDER BY r.confidence DESC;
```

**Graph traversal - find connections:**
```sql
-- Find all companies connected to a contact through any relationship
WITH RECURSIVE entity_connections AS (
  SELECT 
    ? as start_entity,
    to_entity_id as connected_entity,
    type as connection_type,
    1 as depth
  FROM relations 
  WHERE from_entity_id = ?
  
  UNION ALL
  
  SELECT 
    ec.start_entity,
    r.to_entity_id,
    r.type,
    ec.depth + 1
  FROM entity_connections ec
  JOIN relations r ON ec.connected_entity = r.from_entity_id
  WHERE ec.depth < 3  -- Limit traversal depth
)
SELECT 
  e.name,
  e.type,
  ec.connection_type,
  ec.depth
FROM entity_connections ec
JOIN entities e ON ec.connected_entity = e.id
WHERE e.type = 'Company';
```

## Architecture Benefits

### Graph-First Advantages
1. **Flexible Relationships**: Model complex connections between any entities
2. **AI-Enhanced Data**: Built-in confidence scores and source tracking
3. **Scalable Structure**: Easy to add new entity types and relationship types
4. **Rich Metadata**: JSON properties allow for flexible data storage
5. **Graph Traversals**: Powerful relationship queries and network analysis

### Backward Compatibility
- **Views**: Maintain compatibility with existing application code
- **Migration Safety**: Comprehensive data migration with rollback support
- **Gradual Adoption**: Legacy code can use views while new features use graph tables

### Security & Performance
- **Comprehensive Indexing**: Optimized for both relational and graph queries
- **Data Validation**: Strong constraints and input sanitization
- **Encryption**: AES-256 database encryption with keychain integration
- **Transaction Safety**: All migrations are atomic with rollback support

This hybrid graph-relational schema provides a robust, flexible foundation for a modern CRM system that can evolve with changing business needs while maintaining strong data integrity and performance characteristics.