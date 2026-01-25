# Data Model: Contact Details Page

**Feature**: 006-contact-details-page
**Date**: 2025-12-08

## Overview

This document defines the entity relationships and data structures for the Contact Details Page feature. All data follows the PersonalFlow Knowledge Graph architecture using entities, relations, and observations tables.

---

## Entity Relationship Diagram

```
┌─────────────┐       has_email       ┌─────────────┐
│   Contact   │──────────────────────>│    Email    │
│             │       (1:N)           │             │
└─────────────┘                       └─────────────┘
       │
       │ has_phone                    ┌─────────────┐
       ├─────────────────────────────>│    Phone    │
       │       (1:N)                  │             │
       │                              └─────────────┘
       │
       │ works_at                     ┌─────────────┐
       ├─────────────────────────────>│   Company   │
       │       (N:M)                  │             │
       │                              └─────────────┘
       │
       │ has_note                     ┌─────────────┐
       ├─────────────────────────────>│    Note     │
       │       (1:N)                  │             │
       │                              └─────────────┘
       │
       │ tagged_with                  ┌─────────────┐
       └─────────────────────────────>│     Tag     │
               (N:M)                  │             │
                                      └─────────────┘
```

---

## Entities

### Contact Entity

The primary entity representing a person in the CRM.

**Entity Type**: `Contact`
**Table**: `entities`

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| id | string (UUID) | Yes | Unique identifier |
| type | string | Yes | Always "Contact" |
| properties.first_name | string | Yes | First name |
| properties.last_name | string | Yes | Last name |
| properties.display_name | string | No | Computed or override display name |
| properties.job_title | string | No | Current job title |
| properties.bio | string | No | Biography or description |
| properties.tags | string[] | No | Array of tag strings |
| properties.linkedin | string | No | LinkedIn profile URL |
| properties.twitter | string | No | Twitter handle |
| properties.github | string | No | GitHub username |
| properties.website | string | No | Personal website URL |
| confidence | number | No | Data confidence score (0-1) |
| source | string | No | Data source (manual, import, etc.) |
| created_at | datetime | Yes | Creation timestamp |
| updated_at | datetime | Yes | Last update timestamp |
| created_by | string | No | User who created the record |

**Validation Rules**:
- `first_name` OR `last_name` required (at least one)
- `display_name` computed as `{first_name} {last_name}` if not provided
- `tags` must be unique strings within array

---

### Email Entity

Contact method entity for email addresses.

**Entity Type**: `Email`
**Table**: `entities`

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| id | string (UUID) | Yes | Unique identifier |
| type | string | Yes | Always "Email" |
| properties.address | string | Yes | Email address |
| properties.is_primary | boolean | No | Primary email flag |
| properties.type | string | No | Type: work, personal, other |
| properties.verified | boolean | No | Email verified status |
| created_at | datetime | Yes | Creation timestamp |
| updated_at | datetime | Yes | Last update timestamp |

**Validation Rules**:
- `address` must be valid email format
- Only one email per contact can be `is_primary: true`

---

### Phone Entity

Contact method entity for phone numbers.

**Entity Type**: `Phone`
**Table**: `entities`

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| id | string (UUID) | Yes | Unique identifier |
| type | string | Yes | Always "Phone" |
| properties.number | string | Yes | Phone number |
| properties.country_code | string | No | Country code (e.g., +1) |
| properties.is_primary | boolean | No | Primary phone flag |
| properties.type | string | No | Type: mobile, work, home |
| properties.is_whatsapp | boolean | No | WhatsApp enabled |
| created_at | datetime | Yes | Creation timestamp |
| updated_at | datetime | Yes | Last update timestamp |

**Validation Rules**:
- `number` must be valid phone format
- Only one phone per contact can be `is_primary: true`

---

### Company Entity

Business entity that contacts can be employed by.

**Entity Type**: `Company`
**Table**: `entities`

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| id | string (UUID) | Yes | Unique identifier |
| type | string | Yes | Always "Company" |
| properties.name | string | Yes | Company name |
| properties.domain | string | No | Company domain |
| properties.industry | string | No | Industry sector |
| properties.size | string | No | Company size range |
| properties.description | string | No | Company description |
| properties.linkedin | string | No | LinkedIn company page |
| properties.website | string | No | Company website |
| created_at | datetime | Yes | Creation timestamp |
| updated_at | datetime | Yes | Last update timestamp |

---

### Note Entity

Text entry associated with a contact.

**Entity Type**: `Note`
**Table**: `entities`

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| id | string (UUID) | Yes | Unique identifier |
| type | string | Yes | Always "Note" |
| properties.content | string | Yes | Plain text content |
| properties.created_by | string | No | Author user ID |
| created_at | datetime | Yes | Creation timestamp |
| updated_at | datetime | Yes | Last update timestamp |

**Validation Rules**:
- `content` cannot be empty
- `content` is plain text only (no HTML/Markdown)

---

### Tag Entity

Categorization label for contacts.

**Entity Type**: `Tag`
**Table**: `entities`

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| id | string (UUID) | Yes | Unique identifier |
| type | string | Yes | Always "Tag" |
| properties.name | string | Yes | Tag name |
| properties.color | string | No | Display color (hex) |
| properties.description | string | No | Tag description |
| created_at | datetime | Yes | Creation timestamp |
| updated_at | datetime | Yes | Last update timestamp |

**Note**: Tags can be stored both as entities (for `tagged_with` relations) and as string arrays in contact properties for simpler queries.

---

## Relations

### has_email

Links a Contact to their Email entities.

**Table**: `relations`

| Field | Value |
|-------|-------|
| source_id | Contact.id |
| target_id | Email.id |
| relation_type | "has_email" |
| properties | {} |

**Cardinality**: One Contact → Many Emails
**Cascade**: Deleting Contact soft-deletes related Emails

---

### has_phone

Links a Contact to their Phone entities.

**Table**: `relations`

| Field | Value |
|-------|-------|
| source_id | Contact.id |
| target_id | Phone.id |
| relation_type | "has_phone" |
| properties | {} |

**Cardinality**: One Contact → Many Phones
**Cascade**: Deleting Contact soft-deletes related Phones

---

### works_at

Links a Contact to a Company (employment relationship).

**Table**: `relations`

| Field | Value |
|-------|-------|
| source_id | Contact.id |
| target_id | Company.id |
| relation_type | "works_at" |
| properties.position | string (job title) |
| properties.start_date | datetime |
| properties.end_date | datetime (null if current) |
| properties.is_current | boolean |

**Cardinality**: Many Contacts ↔ Many Companies (with temporal data)
**Cascade**: None - relationships persist independently

**Query Pattern** (employment history):
```sql
SELECT r.*, e.properties->>'name' as company_name
FROM relations r
JOIN entities e ON r.target_id = e.id
WHERE r.source_id = :contact_id
  AND r.relation_type = 'works_at'
ORDER BY r.properties->>'is_current' DESC,
         r.properties->>'end_date' DESC NULLS FIRST;
```

---

### has_note

Links a Contact to their Note entities.

**Table**: `relations`

| Field | Value |
|-------|-------|
| source_id | Contact.id |
| target_id | Note.id |
| relation_type | "has_note" |
| properties | {} |

**Cardinality**: One Contact → Many Notes
**Cascade**: Deleting Contact soft-deletes related Notes

**Query Pattern** (notes list):
```sql
SELECT n.*
FROM relations r
JOIN entities n ON r.target_id = n.id
WHERE r.source_id = :contact_id
  AND r.relation_type = 'has_note'
  AND n.deleted_at IS NULL
ORDER BY n.created_at DESC;
```

---

### tagged_with

Links a Contact to Tag entities (alternative to properties.tags array).

**Table**: `relations`

| Field | Value |
|-------|-------|
| source_id | Contact.id |
| target_id | Tag.id |
| relation_type | "tagged_with" |
| properties | {} |

**Cardinality**: Many Contacts ↔ Many Tags
**Note**: Currently tags are stored as `string[]` in contact properties for simplicity. This relation type is available for future advanced tag features (e.g., tag metadata, tag-based queries).

---

## Frontend Types

### Contact (camelCase)

```typescript
interface Contact extends TrackedEntity {
  // Core fields
  id: string;
  firstName: string;
  lastName: string;
  displayName?: string;

  // Professional
  jobTitle?: string;
  companyId?: string;
  company?: string;  // Hydrated company name

  // Contact methods (hydrated)
  emails?: ContactEmail[];
  phones?: ContactPhone[];
  meetingIds?: ContactMeetingId[];
  addresses?: ContactAddress[];

  // Social profiles
  linkedin?: string;
  twitter?: string;
  github?: string;
  website?: string;

  // Organization
  tags?: string[];
  bio?: string;

  // Metadata
  confidence?: number;
  source?: string;
  createdAt: string;
  updatedAt: string;
}

interface ContactEmail {
  id: string;
  address: string;
  isPrimary?: boolean;
  type?: 'work' | 'personal' | 'other';
}

interface ContactPhone {
  id: string;
  number: string;
  countryCode?: string;
  isPrimary?: boolean;
  type?: 'mobile' | 'work' | 'home';
  isWhatsapp?: boolean;
}
```

### Employment (camelCase)

```typescript
interface Employment {
  companyId: string;
  companyName: string;
  position?: string;
  startDate?: string;
  endDate?: string;
  isCurrent: boolean;
}
```

### Note (camelCase)

```typescript
interface ContactNote {
  id: string;
  content: string;
  createdAt: string;
  createdBy?: string;
}
```

---

## State Transitions

### Contact Edit Flow

```
┌─────────────┐    Edit Click    ┌─────────────┐
│  View Mode  │ ───────────────> │  Edit Mode  │
│             │                  │             │
└─────────────┘                  └─────────────┘
       ^                               │
       │         Save / Cancel         │
       └───────────────────────────────┘
```

### Note Lifecycle

```
┌──────────┐    Add     ┌──────────┐    Delete    ┌──────────────┐
│  (none)  │ ────────>  │  Active  │  ─────────>  │ Soft Deleted │
└──────────┘            └──────────┘              └──────────────┘
```

---

## Data Volume Assumptions

| Entity | Expected Volume per User |
|--------|-------------------------|
| Contacts | 100 - 10,000 |
| Emails per Contact | 1 - 5 |
| Phones per Contact | 1 - 3 |
| Companies | 50 - 2,000 |
| Notes per Contact | 0 - 50 |
| Tags (total) | 10 - 100 |

---

## Index Recommendations

```sql
-- Contact lookup
CREATE INDEX idx_entities_type_contact ON entities(type) WHERE type = 'Contact';

-- Relation queries for contact hydration
CREATE INDEX idx_relations_source_type ON relations(source_id, relation_type);
CREATE INDEX idx_relations_target_type ON relations(target_id, relation_type);

-- Notes chronological order
CREATE INDEX idx_entities_type_note_created ON entities(type, created_at DESC)
  WHERE type = 'Note' AND deleted_at IS NULL;
```
