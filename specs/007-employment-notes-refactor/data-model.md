# Data Model: Employment & Notes Refactor

**Feature**: 007-employment-notes-refactor
**Date**: 2025-12-11

## Overview

This feature uses existing Knowledge Graph entities and relations. No new data structures are required.

## Existing Entities (No Changes)

### Contact Entity

```typescript
interface Contact {
  id: string;
  type: 'Contact';
  name: string;              // Display name
  properties: {
    first_name?: string;
    last_name?: string;
    email?: string;          // Legacy single email
    phone?: string;          // Legacy single phone
    location?: string;
    bio?: string;
    job_title?: string;
    linkedin?: string;
    avatar_url?: string;
  };
  created_at: string;
  updated_at: string;
}
```

### Company Entity

```typescript
interface Company {
  id: string;
  type: 'Company';
  name: string;
  properties: {
    industry?: string;
    description?: string;
    website?: string;
    location?: string;
  };
  created_at: string;
  updated_at: string;
}
```

## Existing Relations (No Changes)

### works_at Relation (Employment)

```typescript
interface WorksAtRelation {
  from_id: string;           // Contact ID
  to_id: string;             // Company ID
  relation_type: 'works_at';
  properties: {
    position?: string;       // Job title at company
    start_date?: string;     // ISO date
    end_date?: string;       // ISO date or null for current
    is_current: boolean;     // True if currently employed
  };
}
```

**Query Pattern**: Get all employment for a contact:
```sql
SELECT r.*, e.name as company_name, e.properties as company_properties
FROM relations r
JOIN entities e ON r.to_id = e.id
WHERE r.from_id = :contactId
  AND r.relation_type = 'works_at'
ORDER BY r.properties->>'start_date' DESC;
```

### has_note Relation (Notes)

Notes are stored as observations in the KG:

```typescript
interface Note {
  id: string;
  entity_id: string;         // Contact ID
  content: string;           // Plain text note content
  observation_type: 'note';
  created_at: string;
  metadata?: {
    author?: string;         // User who created note
  };
}
```

**Query Pattern**: Get all notes for a contact:
```sql
SELECT * FROM observations
WHERE entity_id = :contactId
  AND observation_type = 'note'
ORDER BY created_at DESC;
```

## Frontend Types (Used by Components)

### Employment Display Type

```typescript
interface EmploymentData {
  companyId: string;
  companyName: string;
  position?: string;
  startDate?: string;
  endDate?: string;
  isCurrent: boolean;
  company?: Company;         // Full company entity if loaded
}
```

### Note Display Type

```typescript
interface Note {
  id: string;
  content: string;
  created_at: string;        // Note: snake_case from backend
  author?: string;           // Optional author name
}
```

## Data Flow

### Employment Data Flow

```
ContactDetail.tsx
  └─> contact:getDetail IPC (includeEmployment: true)
      └─> ContactHydrationService
          └─> EntityRepository (get contact)
          └─> RelationRepository (get works_at relations)
              └─> Employment[] returned
  └─> Company tab receives employment array
      └─> EmploymentHistoryCard renders each record
```

### Notes Data Flow

```
ContactDetail.tsx
  └─> useEntityNotes hook
      └─> contact:getNotes IPC
          └─> ObservationRepository
              └─> Notes[] returned
  └─> Notes tab receives notes array
      └─> EntityNotesTab renders notes
      └─> Add note → contact:addNote IPC
      └─> Delete note → contact:deleteNote IPC
```

## Validation Rules (Existing)

### Employment
- `position`: Optional string, max 200 characters
- `start_date`: Optional ISO date string
- `end_date`: Optional ISO date string, must be >= start_date if both present
- `is_current`: Boolean, defaults to false

### Notes
- `content`: Required string, max 10,000 characters
- `observation_type`: Must be 'note'
- `entity_id`: Must reference valid Contact entity

## State Transitions

### Employment (No UI for modification in this feature)
- Created via company linking workflow
- Updated via contact edit modal
- Deleted via company unlinking

### Notes
```
┌─────────────┐    Add Note    ┌─────────────┐
│   Empty     │ ─────────────► │   Has Notes │
└─────────────┘                └─────────────┘
                                     │
                               Delete Note
                                     │
                                     ▼
                               ┌─────────────┐
                               │   Empty     │ (if last note)
                               └─────────────┘
```

## No Schema Changes Required

This feature is UI-only. All required data structures exist and are functional:

| Component | Data Source | Status |
|-----------|-------------|--------|
| Employment display | works_at relations | ✅ Exists |
| Company details | Company entities | ✅ Exists |
| Notes CRUD | observations table | ✅ Exists |
| Note author | observation metadata | ✅ Exists |
