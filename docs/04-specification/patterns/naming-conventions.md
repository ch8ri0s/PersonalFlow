# Naming Conventions

## Overview

PersonalFLOW enforces strict naming convention separation between backend and frontend layers to align with their respective ecosystems.

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  Database Layer (SQLite)                                    │
│  ✅ snake_case: first_name, last_name, is_current           │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────────┐
│  Backend Services (Node.js)                                 │
│  ✅ snake_case: entity.properties.first_name                │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────────┐
│  Transformer Layer ← 🔄 CONVERSION HAPPENS HERE             │
│  entityToContact() converts snake_case → camelCase          │
└──────────────────────┬──────────────────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────────────────┐
│  Frontend (React/TypeScript)                                │
│  ✅ camelCase: contact.firstName, contact.lastName          │
└─────────────────────────────────────────────────────────────┘
```

## Backend (snake_case)

### Database Schema

```sql
CREATE TABLE entities (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  name TEXT,
  properties JSON,        -- Contains: first_name, last_name, job_title, etc.
  is_current INTEGER,     -- snake_case
  created_at DATETIME,    -- snake_case
  updated_at DATETIME
);

CREATE TABLE relations (
  id TEXT PRIMARY KEY,
  from_entity_id TEXT,    -- snake_case
  to_entity_id TEXT,      -- snake_case
  relation_type TEXT,     -- snake_case
  is_current INTEGER      -- snake_case
);
```

### Backend Services

```typescript
// ✅ CORRECT - Backend using snake_case
const entity = await entityService.createEntity('Contact', {
  first_name: 'John',  // ✅ Correct
  last_name: 'Doe',
  job_title: 'Engineer',
  company_id: 'comp-123',
  is_current: 1
});
```

```typescript
// ❌ WRONG - Backend using camelCase
const entity = await entityService.createEntity('Contact', {
  firstName: 'John',  // ❌ Backend should use snake_case
  lastName: 'Doe'
});
```

## Transformer Layer

The transformer layer is the **single boundary** where naming conventions change:

```typescript
// ✅ CORRECT - Transformer converts to camelCase
export async function transformEntityToContact(
  entity: Entity,
  db: DatabaseService
): Promise<Contact> {
  const props = entity.properties || {};

  return {
    id: entity.id,
    firstName: props.first_name,      // ✅ Convert to camelCase
    lastName: props.last_name,        // ✅ Convert to camelCase
    jobTitle: props.job_title,        // ✅ Convert to camelCase
    companyId: props.company_id,      // ✅ Convert to camelCase
    createdAt: entity.created_at,     // ✅ Convert to camelCase
  };
}
```

## Frontend (camelCase)

### TypeScript Interfaces

```typescript
interface Contact {
  id: string;
  firstName: string;   // camelCase
  lastName: string;    // camelCase
  jobTitle?: string;   // camelCase
  companyId?: string;  // camelCase
  createdAt?: string;  // camelCase
  updatedAt?: string;  // camelCase
}
```

### React Components

```typescript
// ✅ CORRECT - Frontend using camelCase
const ContactCard = ({ contact }: { contact: Contact }) => (
  <div>
    <h2>{contact.firstName} {contact.lastName}</h2>
    <p>{contact.jobTitle}</p>
  </div>
);
```

```typescript
// ❌ WRONG - Frontend using snake_case
const ContactCard = ({ contact }: { contact: Contact }) => (
  <div>
    <h2>{contact.first_name} {contact.last_name}</h2>  {/* ❌ Wrong */}
  </div>
);
```

## Why This Matters

- **Backend consistency**: Aligns with SQL/database conventions
- **Frontend consistency**: Aligns with JavaScript/TypeScript conventions
- **Clean separation**: Transformer layer is the single boundary
- **Type safety**: TypeScript enforces correct usage in frontend
- **No confusion**: Each layer has its own clear convention

## Rule of Thumb

- Writing SQL queries or backend services? → Use `snake_case`
- Writing React components or frontend hooks? → Use `camelCase`
- Writing transformers? → Convert between the two

## Entity Types

```typescript
// Core Entities
type CoreEntity = 'User' | 'Contact' | 'Company' | 'Tag';

// Contact Method Entities
type ContactMethodEntity = 'Email' | 'Phone' | 'SocialProfile';

// Interaction Entities
type InteractionEntity = 'Meeting' | 'Call' | 'Note' | 'Activity';

// Configuration Entities
type ConfigEntity = 'Setting' | 'Preference' | 'Consent' | 'Integration';

// Platform Entities
type PlatformEntity = 'VideoConferencePlatform' | 'EmailProvider';
```
