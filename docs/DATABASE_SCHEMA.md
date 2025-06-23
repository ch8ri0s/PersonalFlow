# PersonalFlow CRM Database Schema Documentation

## Overview

PersonalFlow CRM uses a SQLite database with AES-256 encryption for secure local data storage. The schema follows a modern CRM design pattern inspired by Attio, with support for:

- **Multi-contact data** (multiple emails, phones per contact)
- **Relationship mapping** (people-to-companies, deals, partnerships)
- **Timeline activities** and notes
- **Flexible tagging system**
- **Data validation and integrity constraints**

## Database Configuration

- **Engine**: SQLite 3.x with better-sqlite3
- **Encryption**: AES-256 with keys stored in system keychain
- **Location**: `~/Library/Application Support/personalflow/database.db` (macOS)
- **Schema Version**: 1.0.1 (stored as integer 101)
- **WAL Mode**: Enabled for concurrent read/write performance

## Core Entity Models

### 1. Contacts (Primary Entity)

The central entity representing people in your CRM.

```sql
CREATE TABLE contacts (
  id TEXT PRIMARY KEY,                    -- UUID v4
  first_name TEXT NOT NULL,               -- Pascal Case formatted (e.g., "John Paul")
  last_name TEXT NOT NULL,                -- Pascal Case formatted (e.g., "Smith Jones")
  email TEXT,                            -- Primary email (lowercase, validated)
  phone TEXT,                            -- Primary phone (E.164 format, e.g., "+15551234567")
  company TEXT,                          -- Primary company name (Pascal Case)
  job_title TEXT,                        -- Job title (Pascal Case, e.g., "Senior Software Engineer")
  linkedin TEXT,                         -- LinkedIn profile URL (validated)
  twitter TEXT,                          -- Twitter profile URL (validated)
  website TEXT,                          -- Personal website URL (validated)
  avatar_url TEXT,                       -- Profile image URL
  notes TEXT,                            -- Free-form notes (XSS sanitized)
  last_contacted DATETIME,               -- ISO 8601 timestamp
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

**Key Features:**
- **Input Validation**: Names use pattern `/^[a-zA-Z\s\-\u00C0-\u024F\u1E00-\u1EFF]+$/` (supports international characters)
- **Automatic Formatting**: Names and companies formatted to Pascal Case
- **Email Validation**: RFC 5322 compliant with security checks
- **Phone Formatting**: Automatically formatted to E.164 international standard
- **XSS Protection**: All text fields sanitized against script injection
- **Unicode Support**: Full support for international names and characters

### 2. Multi-Contact Data Tables

#### Contact Emails
```sql
CREATE TABLE contact_emails (
  id TEXT PRIMARY KEY,
  contact_id TEXT NOT NULL,
  email TEXT NOT NULL,                   -- Validated and lowercase
  type TEXT NOT NULL DEFAULT 'work',     -- 'work', 'personal', 'other'
  is_primary BOOLEAN DEFAULT 0,          -- Only one primary per contact
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
);
```

#### Contact Phones
```sql
CREATE TABLE contact_phones (
  id TEXT PRIMARY KEY,
  contact_id TEXT NOT NULL,
  phone TEXT NOT NULL,                   -- E.164 format
  type TEXT NOT NULL DEFAULT 'work',     -- 'work', 'mobile', 'home', 'other'
  is_whatsapp BOOLEAN DEFAULT 0,         -- WhatsApp support flag
  is_primary BOOLEAN DEFAULT 0,          -- Only one primary per contact
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
);
```

#### Contact Meeting IDs
```sql
CREATE TABLE contact_meeting_ids (
  id TEXT PRIMARY KEY,
  contact_id TEXT NOT NULL,
  platform TEXT NOT NULL,               -- 'google_meet', 'zoom', 'teams', 'other'
  meeting_id TEXT NOT NULL,              -- Platform-specific meeting ID
  is_primary BOOLEAN DEFAULT 0,          -- Primary meeting platform per contact
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
  CHECK (platform IN ('google_meet', 'zoom', 'teams', 'other'))
);
```

### 3. Companies/Organizations

```sql
CREATE TABLE companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,                    -- Pascal Case formatted
  domain TEXT,                           -- Primary domain (e.g., "company.com")
  industry TEXT,                         -- Industry classification
  sector TEXT,                           -- Business sector
  size TEXT,                             -- Company size (e.g., "1-10", "50-100")
  location TEXT,                         -- Primary location
  website TEXT,                          -- Company website (validated URL)
  linkedin TEXT,                         -- LinkedIn company page (validated URL)
  description TEXT,                      -- Company description (XSS sanitized)
  logo_url TEXT,                         -- Company logo URL
  confidence_score REAL,                 -- AI confidence score (0.0-1.0)
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### 4. People-Company Relationships

Links contacts to companies with employment history.

```sql
CREATE TABLE people_companies (
  id TEXT PRIMARY KEY,
  contact_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  role TEXT,                             -- Job role/title at company
  start_date DATE,                       -- Employment start date
  end_date DATE,                         -- Employment end date (NULL if current)
  is_primary BOOLEAN DEFAULT 0,          -- Primary company for contact
  confidence_score REAL,                 -- AI detection confidence
  detection_method TEXT DEFAULT 'manual', -- 'manual', 'linkedin', 'email_domain'
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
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

Critical indexes for query performance:

```sql
-- Contact indexes
CREATE INDEX idx_contacts_name ON contacts(first_name, last_name);
CREATE INDEX idx_contacts_created_at ON contacts(created_at);
CREATE INDEX idx_contacts_updated_at ON contacts(updated_at);

-- Multi-contact data indexes
CREATE INDEX idx_contact_emails_contact ON contact_emails(contact_id);
CREATE INDEX idx_contact_emails_email ON contact_emails(email);
CREATE UNIQUE INDEX idx_contact_primary_email ON contact_emails(contact_id) WHERE is_primary = 1;

CREATE INDEX idx_contact_phones_contact ON contact_phones(contact_id);
CREATE INDEX idx_contact_phones_phone ON contact_phones(phone);
CREATE UNIQUE INDEX idx_contact_primary_phone ON contact_phones(contact_id) WHERE is_primary = 1;

-- Company indexes
CREATE INDEX idx_companies_name ON companies(name);
CREATE INDEX idx_companies_domain ON companies(domain);
CREATE INDEX idx_companies_sector ON companies(sector);
CREATE INDEX idx_companies_linkedin ON companies(linkedin);

-- Relationship indexes
CREATE INDEX idx_people_companies_contact ON people_companies(contact_id);
CREATE INDEX idx_people_companies_company ON people_companies(company_id);
CREATE UNIQUE INDEX idx_contact_primary_company ON people_companies(contact_id) WHERE is_primary = 1;

-- Activity indexes
CREATE INDEX idx_activities_entity ON activities(entity_type, entity_id);
CREATE INDEX idx_notes_entity ON notes(entity_type, entity_id);

-- Tag indexes
CREATE INDEX idx_entity_tags_entity ON entity_tags(entity_type, entity_id);
CREATE INDEX idx_entity_tags_tag ON entity_tags(tag_id);
```

## Useful Views

### Contact Details View
```sql
CREATE VIEW contact_details AS
SELECT 
  c.*,
  co.name as company_name,
  co.id as company_id,
  ce.email as primary_email,
  cp.phone as primary_phone
FROM contacts c
LEFT JOIN people_companies pc ON c.id = pc.contact_id AND pc.is_primary = 1
LEFT JOIN companies co ON pc.company_id = co.id
LEFT JOIN contact_emails ce ON c.id = ce.contact_id AND ce.is_primary = 1
LEFT JOIN contact_phones cp ON c.id = cp.contact_id AND cp.is_primary = 1;
```

### Company Summary View
```sql
CREATE VIEW company_summary AS
SELECT c.*,
       COUNT(DISTINCT pc.contact_id) as contact_count,
       GROUP_CONCAT(DISTINCT t.name) as tags
FROM companies c
LEFT JOIN people_companies pc ON c.id = pc.company_id
LEFT JOIN entity_tags et ON c.id = et.entity_id AND et.entity_type = 'company'
LEFT JOIN tags t ON et.tag_id = t.id
GROUP BY c.id;
```

### Activity Timeline View
```sql
CREATE VIEW activity_timeline AS
SELECT 
  a.*,
  COALESCE(c.first_name || ' ' || c.last_name, co.name) as entity_name
FROM activities a
LEFT JOIN contacts c ON a.entity_type = 'contact' AND a.entity_id = c.id
LEFT JOIN companies co ON a.entity_type = 'company' AND a.entity_id = co.id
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
10. **20250701000000**: Add sector column to companies

## Usage Patterns

### Common Queries

**Find contacts by company:**
```sql
SELECT c.*, co.name as company_name
FROM contacts c
JOIN people_companies pc ON c.id = pc.contact_id AND pc.is_primary = 1
JOIN companies co ON pc.company_id = co.id
WHERE co.name LIKE '%TechCorp%';
```

**Get contact timeline:**
```sql
SELECT * FROM activity_timeline
WHERE entity_type = 'contact' AND entity_id = ?
ORDER BY created_at DESC;
```

**Find contacts by tag:**
```sql
SELECT c.* FROM contacts c
JOIN entity_tags et ON c.id = et.entity_id AND et.entity_type = 'contact'
JOIN tags t ON et.tag_id = t.id
WHERE t.name = 'VIP';
```

This schema provides a robust foundation for a modern CRM system with strong data validation, security, and performance characteristics.