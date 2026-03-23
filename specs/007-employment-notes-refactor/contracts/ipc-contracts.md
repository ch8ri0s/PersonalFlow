# IPC Contracts: Employment & Notes Refactor

**Feature**: 007-employment-notes-refactor
**Date**: 2025-12-11

## Overview

This feature uses existing IPC handlers. No new contracts are required.

## Existing Contracts (Used As-Is)

### contact:getDetail

**Purpose**: Fetch contact with optional employment data
**Channel**: `contact:getDetail`
**Handler**: `src/electron/handlers/migrated/contact/contactDetailHandlers.ts`

**Request Schema**:
```typescript
const GetContactDetailSchema = z.object({
  id: z.string().uuid(),
  includeEmployment: z.boolean().optional().default(false),
});
```

**Response**:
```typescript
interface GetContactDetailResponse {
  success: boolean;
  data?: {
    contact: Contact;
    employment?: EmploymentData[];
  };
  error?: string;
}
```

**Usage in Feature**:
- Called by `ContactDetail.tsx` on mount
- Returns employment array for Company tab display

---

### contact:getNotes

**Purpose**: Fetch all notes for a contact
**Channel**: `contact:getNotes`
**Handler**: Existing notes handler

**Request Schema**:
```typescript
const GetNotesSchema = z.object({
  entityId: z.string().uuid(),
  entityType: z.string().default('Contact'),
});
```

**Response**:
```typescript
interface GetNotesResponse {
  success: boolean;
  data?: Note[];
  error?: string;
}
```

**Usage in Feature**:
- Called by `useEntityNotes` hook
- Returns notes array for Notes tab display

---

### contact:addNote

**Purpose**: Create a new note for a contact
**Channel**: `contact:addNote`
**Handler**: Existing notes handler

**Request Schema**:
```typescript
const AddNoteSchema = z.object({
  entityId: z.string().uuid(),
  entityType: z.string().default('Contact'),
  content: z.string().min(1).max(10000),
});
```

**Response**:
```typescript
interface AddNoteResponse {
  success: boolean;
  data?: Note;
  error?: string;
}
```

**Usage in Feature**:
- Called when user submits new note from dialog
- Returns created note to update UI optimistically

---

### contact:deleteNote

**Purpose**: Delete a note by ID
**Channel**: `contact:deleteNote`
**Handler**: Existing notes handler

**Request Schema**:
```typescript
const DeleteNoteSchema = z.object({
  noteId: z.string().uuid(),
  entityId: z.string().uuid(),
});
```

**Response**:
```typescript
interface DeleteNoteResponse {
  success: boolean;
  error?: string;
}
```

**Usage in Feature**:
- Called when user confirms note deletion
- UI removes note from list on success

---

## No New Contracts Required

All data operations for this feature are supported by existing IPC handlers:

| Operation | Handler | Status |
|-----------|---------|--------|
| Get contact + employment | `contact:getDetail` | ✅ Exists |
| Get notes | `contact:getNotes` | ✅ Exists |
| Add note | `contact:addNote` | ✅ Exists |
| Delete note | `contact:deleteNote` | ✅ Exists |

## Type Definitions Location

All types are defined in existing files:
- Contact types: `src/renderer/src/types/domain/contact.ts`
- Note types: `src/renderer/src/components/Notes/EntityNotesTab.tsx`
- Employment types: `src/renderer/src/pages/ContactDetail.tsx`
