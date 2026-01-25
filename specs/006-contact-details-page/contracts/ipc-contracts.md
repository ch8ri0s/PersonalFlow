# IPC Contracts: Contact Details Page

**Feature**: 006-contact-details-page
**Date**: 2025-12-08

## Overview

This document defines the IPC (Inter-Process Communication) contracts for the Contact Details Page feature. All handlers follow the existing PersonalFlow patterns with Zod validation and ServiceResult responses.

---

## Existing Channels (Reuse)

These channels already exist and will be reused as-is:

| Channel | Purpose | Handler File |
|---------|---------|--------------|
| `kg:workflow:updateContact` | Update contact fields | contactCRUDHandlers.ts |
| `contact:getNotes` | Fetch notes for contact | contactNotesHandlers.ts |
| `contact:addNote` | Add note to contact | contactNotesHandlers.ts |
| `contact:deleteNote` | Delete note from contact | contactNotesHandlers.ts |
| `kg:entity:get` | Get single entity by ID | entityHandlers.ts |
| `kg:entity:delete` | Soft delete entity | entityHandlers.ts |
| `kg:relation:get` | Query relations | relationHandlers.ts |

---

## New/Extended Channels

### contact:getDetail

Fetch complete contact details with hydrated relations for the detail page.

**Channel**: `contact:getDetail`
**Direction**: Renderer → Main
**Handler**: `contactDetailHandlers.ts` (new)

#### Request Schema

```typescript
const GetContactDetailSchema = z.object({
  id: z.string().uuid(),
  includeEmployment: z.boolean().optional().default(true),
  includeNotes: z.boolean().optional().default(false), // Lazy load
});

type GetContactDetailRequest = z.infer<typeof GetContactDetailSchema>;
```

#### Response Schema

```typescript
interface GetContactDetailResponse {
  success: true;
  data: {
    contact: HydratedContact;
    employment: Employment[];
    notes?: ContactNote[];  // Only if includeNotes: true
  };
} | {
  success: false;
  error: string;
  code: 'NOT_FOUND' | 'VALIDATION_ERROR' | 'INTERNAL_ERROR';
}

interface HydratedContact {
  id: string;
  firstName: string;
  lastName: string;
  displayName: string;
  jobTitle?: string;
  bio?: string;
  tags: string[];
  emails: ContactEmail[];
  phones: ContactPhone[];
  meetingIds: ContactMeetingId[];
  addresses: ContactAddress[];
  linkedin?: string;
  twitter?: string;
  github?: string;
  website?: string;
  confidence?: number;
  source?: string;
  createdAt: string;
  updatedAt: string;
}

interface Employment {
  companyId: string;
  companyName: string;
  position?: string;
  startDate?: string;
  endDate?: string;
  isCurrent: boolean;
}

interface ContactNote {
  id: string;
  content: string;
  createdAt: string;
  createdBy?: string;
}
```

#### Example Usage

```typescript
// Renderer
const result = await window.kg.contact.getDetail({
  id: contactId,
  includeEmployment: true,
  includeNotes: false
});

if (result.success) {
  setContact(result.data.contact);
  setEmployment(result.data.employment);
}
```

---

### contact:updateTags

Update tags for a contact.

**Channel**: `contact:updateTags`
**Direction**: Renderer → Main
**Handler**: `contactTagHandlers.ts` (new)

#### Request Schema

```typescript
const UpdateContactTagsSchema = z.object({
  contactId: z.string().uuid(),
  tags: z.array(z.string().min(1).max(50)),
  operation: z.enum(['set', 'add', 'remove']).default('set'),
});

type UpdateContactTagsRequest = z.infer<typeof UpdateContactTagsSchema>;
```

#### Response Schema

```typescript
interface UpdateContactTagsResponse {
  success: true;
  data: {
    contactId: string;
    tags: string[];
  };
} | {
  success: false;
  error: string;
  code: 'NOT_FOUND' | 'VALIDATION_ERROR' | 'INTERNAL_ERROR';
}
```

#### Operations

| Operation | Behavior |
|-----------|----------|
| `set` | Replace all tags with provided array |
| `add` | Add tags to existing (deduped) |
| `remove` | Remove specified tags |

#### Example Usage

```typescript
// Add a tag
await window.kg.contact.updateTags({
  contactId: contact.id,
  tags: ['VIP'],
  operation: 'add'
});

// Remove a tag
await window.kg.contact.updateTags({
  contactId: contact.id,
  tags: ['inactive'],
  operation: 'remove'
});

// Replace all tags
await window.kg.contact.updateTags({
  contactId: contact.id,
  tags: ['customer', 'enterprise'],
  operation: 'set'
});
```

---

### contact:getAvailableTags

Fetch all unique tags used across contacts.

**Channel**: `contact:getAvailableTags`
**Direction**: Renderer → Main
**Handler**: `contactTagHandlers.ts`

#### Request Schema

```typescript
const GetAvailableTagsSchema = z.object({
  search: z.string().optional(),
  limit: z.number().min(1).max(100).optional().default(50),
});

type GetAvailableTagsRequest = z.infer<typeof GetAvailableTagsSchema>;
```

#### Response Schema

```typescript
interface GetAvailableTagsResponse {
  success: true;
  data: {
    tags: string[];
    total: number;
  };
} | {
  success: false;
  error: string;
}
```

#### Example Usage

```typescript
// Fetch all tags for autocomplete
const result = await window.kg.contact.getAvailableTags({
  search: 'cust',
  limit: 20
});

if (result.success) {
  setAvailableTags(result.data.tags); // ['customer', 'custom-plan']
}
```

---

### contact:deleteWithConfirmation

Delete a contact (soft delete) with validation.

**Channel**: `contact:delete`
**Direction**: Renderer → Main
**Handler**: `contactCRUDHandlers.ts` (existing, verify behavior)

#### Request Schema

```typescript
const DeleteContactSchema = z.object({
  id: z.string().uuid(),
  permanent: z.boolean().optional().default(false),
});

type DeleteContactRequest = z.infer<typeof DeleteContactSchema>;
```

#### Response Schema

```typescript
interface DeleteContactResponse {
  success: true;
  data: {
    deletedId: string;
    relatedDeleted: {
      emails: number;
      phones: number;
      notes: number;
    };
  };
} | {
  success: false;
  error: string;
  code: 'NOT_FOUND' | 'INTERNAL_ERROR';
}
```

#### Cascade Behavior

| Related Entity | Soft Delete | Hard Delete |
|----------------|-------------|-------------|
| Emails | Yes | Yes |
| Phones | Yes | Yes |
| Notes | Yes | Yes |
| Employment Relations | Preserved | Removed |

---

### contact:getListContext

Get contact IDs for prev/next navigation (preserving filter context).

**Channel**: `contact:getListContext`
**Direction**: Renderer → Main
**Handler**: `contactListHandlers.ts` (existing, extend)

#### Request Schema

```typescript
const GetListContextSchema = z.object({
  filters: z.object({
    search: z.string().optional(),
    tags: z.array(z.string()).optional(),
    companyId: z.string().uuid().optional(),
    hasEmail: z.boolean().optional(),
    hasPhone: z.boolean().optional(),
  }).optional(),
  sort: z.object({
    field: z.enum(['firstName', 'lastName', 'createdAt', 'updatedAt']),
    direction: z.enum(['asc', 'desc']),
  }).optional().default({ field: 'lastName', direction: 'asc' }),
});

type GetListContextRequest = z.infer<typeof GetListContextSchema>;
```

#### Response Schema

```typescript
interface GetListContextResponse {
  success: true;
  data: {
    ids: string[];
    total: number;
  };
} | {
  success: false;
  error: string;
}
```

#### Example Usage

```typescript
// Get sorted contact IDs for navigation
const result = await window.kg.contact.getListContext({
  filters: { tags: ['VIP'] },
  sort: { field: 'lastName', direction: 'asc' }
});

// result.data.ids = ['uuid1', 'uuid2', 'uuid3', ...]
```

---

## Preload API Extensions

Add to `src/main/preload.ts`:

```typescript
// Existing window.kg namespace extensions
declare global {
  interface Window {
    kg: {
      // ... existing methods
      contact: {
        // ... existing methods
        getDetail: (req: GetContactDetailRequest) => Promise<GetContactDetailResponse>;
        updateTags: (req: UpdateContactTagsRequest) => Promise<UpdateContactTagsResponse>;
        getAvailableTags: (req: GetAvailableTagsRequest) => Promise<GetAvailableTagsResponse>;
        getListContext: (req: GetListContextRequest) => Promise<GetListContextResponse>;
      };
    };
  }
}
```

---

## Error Codes

| Code | HTTP Equiv | Description |
|------|------------|-------------|
| `NOT_FOUND` | 404 | Contact/entity does not exist |
| `VALIDATION_ERROR` | 400 | Invalid request parameters |
| `CONFLICT` | 409 | Concurrent edit detected |
| `INTERNAL_ERROR` | 500 | Unexpected server error |

---

## Rate Limiting

| Channel | Limit | Window |
|---------|-------|--------|
| `contact:getDetail` | 100/min | Per user |
| `contact:updateTags` | 50/min | Per user |
| `contact:delete` | 10/min | Per user |
| `contact:addNote` | 50/min | Per user |

---

## Validation Examples

### Zod Schema for Contact Update

```typescript
const UpdateContactSchema = z.object({
  id: z.string().uuid(),
  firstName: z.string().min(1).max(100).optional(),
  lastName: z.string().min(1).max(100).optional(),
  displayName: z.string().max(200).optional(),
  jobTitle: z.string().max(200).optional(),
  bio: z.string().max(5000).optional(),
  tags: z.array(z.string().min(1).max(50)).optional(),
  linkedin: z.string().url().optional().or(z.literal('')),
  twitter: z.string().max(50).optional(),
  github: z.string().max(50).optional(),
  website: z.string().url().optional().or(z.literal('')),
  emails: z.array(z.object({
    id: z.string().uuid().optional(), // Omit for new
    address: z.string().email(),
    isPrimary: z.boolean().optional(),
    type: z.enum(['work', 'personal', 'other']).optional(),
  })).optional(),
  phones: z.array(z.object({
    id: z.string().uuid().optional(), // Omit for new
    number: z.string().min(5).max(20),
    countryCode: z.string().max(5).optional(),
    isPrimary: z.boolean().optional(),
    type: z.enum(['mobile', 'work', 'home']).optional(),
    isWhatsapp: z.boolean().optional(),
  })).optional(),
}).refine(
  data => data.firstName || data.lastName,
  { message: "At least firstName or lastName required" }
);
```

### Zod Schema for Note

```typescript
const AddNoteSchema = z.object({
  contactId: z.string().uuid(),
  content: z.string().min(1).max(10000).trim(),
});

const DeleteNoteSchema = z.object({
  noteId: z.string().uuid(),
  permanent: z.boolean().optional().default(false),
});
```

---

## Implementation Checklist

- [ ] Create `contactDetailHandlers.ts` with `contact:getDetail`
- [ ] Create `contactTagHandlers.ts` with tag operations
- [ ] Extend `contactListHandlers.ts` with `getListContext`
- [ ] Update preload.ts with new type definitions
- [ ] Add Zod schemas to validation layer
- [ ] Write handler unit tests
- [ ] Write integration tests with real SQLite
