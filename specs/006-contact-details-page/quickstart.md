# Quickstart: Contact Details Page

**Feature**: 006-contact-details-page
**Date**: 2025-12-08

## Overview

This guide provides step-by-step implementation guidance for the Contact Details Page feature. Follow the tasks in order to build the feature incrementally with TDD.

---

## Prerequisites

1. **Environment Setup**
   ```bash
   npm install && npm run rebuild && npm run migration:up
   ```

2. **Verify Existing Dependencies**
   - shadcn/ui Tabs component installed
   - react-router-dom configured
   - IPC handlers infrastructure in place

3. **Run Tests to Verify Baseline**
   ```bash
   npm test -- --run
   ```

---

## Implementation Order

### Phase 1: Backend (IPC Handlers)

#### 1.1 Contact Detail Handler

**File**: `src/electron/handlers/migrated/contact/contactDetailHandlers.ts`

```typescript
// Pattern to follow
import { createIpcHandlerFactory } from '@/electron/handlers/createIpcHandlerFactory';
import { z } from 'zod';

const GetContactDetailSchema = z.object({
  id: z.string().uuid(),
  includeEmployment: z.boolean().optional().default(true),
  includeNotes: z.boolean().optional().default(false),
});

export const registerContactDetailHandlers = (
  ipcMain: Electron.IpcMain,
  services: ServiceContainer
) => {
  const factory = createIpcHandlerFactory('contact', ipcMain, services);

  factory.register('getDetail', GetContactDetailSchema, async (data, services) => {
    // 1. Fetch contact entity
    // 2. Hydrate emails, phones via ContactHydrationService
    // 3. Fetch employment relations if requested
    // 4. Fetch notes if requested
    // 5. Transform to camelCase response
  });
};
```

**Test First** (`tests/unit/electron/handlers/contactDetailHandlers.test.ts`):
```typescript
describe('contactDetailHandlers', () => {
  it('should return hydrated contact with employment', async () => {
    // Arrange: seed contact with employment relation
    // Act: call handler
    // Assert: response contains hydrated data
  });

  it('should return 404 for non-existent contact', async () => {
    // ...
  });
});
```

#### 1.2 Tag Handlers

**File**: `src/electron/handlers/migrated/contact/contactTagHandlers.ts`

Implement:
- `contact:updateTags` (set/add/remove operations)
- `contact:getAvailableTags` (unique tags query)

#### 1.3 List Context Handler

**File**: `src/electron/handlers/migrated/contact/contactListHandlers.ts`

Extend with `contact:getListContext` for prev/next navigation.

---

### Phase 2: Frontend Hooks

#### 2.1 useContactDetail Hook

**File**: `src/renderer/src/hooks/domain/useContactDetail.ts`

```typescript
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

export function useContactDetail(contactId: string) {
  const queryClient = useQueryClient();

  const { data: contact, isLoading, error } = useQuery({
    queryKey: ['contact', contactId],
    queryFn: () => window.kg.contact.getDetail({ id: contactId }),
    enabled: !!contactId,
  });

  const updateMutation = useMutation({
    mutationFn: (updates: Partial<Contact>) =>
      window.kg.workflow.updateContact({ id: contactId, ...updates }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['contact', contactId] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => window.kg.entity.delete({ id: contactId }),
  });

  return {
    contact: contact?.data?.contact,
    employment: contact?.data?.employment ?? [],
    isLoading,
    error,
    updateContact: updateMutation.mutate,
    deleteContact: deleteMutation.mutate,
    isUpdating: updateMutation.isPending,
    isDeleting: deleteMutation.isPending,
  };
}
```

**Test First** (`tests/unit/renderer/hooks/useContactDetail.test.ts`):
```typescript
describe('useContactDetail', () => {
  it('should fetch contact data on mount', async () => {
    // Mock IPC, render hook, assert data loaded
  });

  it('should handle update with optimistic UI', async () => {
    // ...
  });
});
```

#### 2.2 useContactNavigation Hook

**File**: `src/renderer/src/hooks/domain/useContactNavigation.ts`

```typescript
import { useLocation, useNavigate } from 'react-router-dom';

interface ListContext {
  ids: string[];
  currentIndex: number;
}

export function useContactNavigation() {
  const location = useLocation();
  const navigate = useNavigate();

  const listContext: ListContext = location.state?.listContext ?? {
    ids: [],
    currentIndex: -1,
  };

  const hasPrev = listContext.currentIndex > 0;
  const hasNext = listContext.currentIndex < listContext.ids.length - 1;

  const goToPrev = () => {
    if (hasPrev) {
      const prevId = listContext.ids[listContext.currentIndex - 1];
      navigate(`/contacts/${prevId}`, {
        state: {
          listContext: { ...listContext, currentIndex: listContext.currentIndex - 1 },
        },
      });
    }
  };

  const goToNext = () => {
    if (hasNext) {
      const nextId = listContext.ids[listContext.currentIndex + 1];
      navigate(`/contacts/${nextId}`, {
        state: {
          listContext: { ...listContext, currentIndex: listContext.currentIndex + 1 },
        },
      });
    }
  };

  return {
    hasPrev,
    hasNext,
    goToPrev,
    goToNext,
    currentPosition: listContext.currentIndex + 1,
    totalCount: listContext.ids.length,
  };
}
```

#### 2.3 useContactNotes Hook

Extend existing pattern or create:

**File**: `src/renderer/src/hooks/domain/useContactNotes.ts`

---

### Phase 3: UI Components

#### 3.1 Component Structure

Create directory: `src/renderer/src/components/ContactDetail/`

```
ContactDetail/
├── index.ts                    # Barrel exports
├── ContactDetailPage.tsx       # Main container
├── ContactDetailHeader.tsx     # Name + actions row
├── ContactDetailActions.tsx    # Edit, Delete, Add Note, Add Tag buttons
├── ContactDetailTabs.tsx       # Tab container
├── tabs/
│   ├── ContactInfoTab.tsx      # Contact information display/edit
│   ├── CompanyTab.tsx          # Employment history
│   └── NotesTab.tsx            # Notes list + add
├── InlineEditForm.tsx          # Edit mode form
└── DeleteConfirmDialog.tsx     # Delete confirmation
```

#### 3.2 ContactDetailPage Component

**File**: `src/renderer/src/components/ContactDetail/ContactDetailPage.tsx`

```tsx
import { useParams } from 'react-router-dom';
import { useContactDetail } from '@/hooks/domain/useContactDetail';
import { useContactNavigation } from '@/hooks/domain/useContactNavigation';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/ui/shadcn/tabs';
import { ContactDetailHeader } from './ContactDetailHeader';
import { ContactInfoTab } from './tabs/ContactInfoTab';
import { CompanyTab } from './tabs/CompanyTab';
import { NotesTab } from './tabs/NotesTab';

export function ContactDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { contact, employment, isLoading, error } = useContactDetail(id!);
  const navigation = useContactNavigation();
  const [activeTab, setActiveTab] = useState('info');
  const [isEditing, setIsEditing] = useState(false);

  if (isLoading) return <LoadingState />;
  if (error || !contact) return <ErrorState />;

  return (
    <div className="flex flex-col h-full">
      <ContactDetailHeader
        contact={contact}
        navigation={navigation}
        isEditing={isEditing}
        onEditToggle={() => setIsEditing(!isEditing)}
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1">
        <TabsList>
          <TabsTrigger value="info">Contact</TabsTrigger>
          <TabsTrigger value="company">Company</TabsTrigger>
          <TabsTrigger value="notes">Notes</TabsTrigger>
        </TabsList>

        <TabsContent value="info">
          <ContactInfoTab
            contact={contact}
            isEditing={isEditing}
            onSave={handleSave}
            onCancel={() => setIsEditing(false)}
          />
        </TabsContent>

        <TabsContent value="company">
          <CompanyTab employment={employment} />
        </TabsContent>

        <TabsContent value="notes">
          <NotesTab contactId={contact.id} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
```

**Test First** (`tests/unit/renderer/components/ContactDetail/ContactDetailPage.test.tsx`):
```typescript
describe('ContactDetailPage', () => {
  it('should render contact info tab by default', () => {
    // ...
  });

  it('should switch tabs when clicked', () => {
    // ...
  });

  it('should show edit form when edit button clicked', () => {
    // ...
  });
});
```

#### 3.3 Key Component Patterns

**ContactInfoTab** (View Mode):
```tsx
<div className="space-y-6">
  <Section title="Contact Methods">
    {contact.emails.map(email => <EmailBadge key={email.id} {...email} />)}
    {contact.phones.map(phone => <PhoneBadge key={phone.id} {...phone} />)}
  </Section>

  <Section title="Tags">
    {contact.tags.map(tag => <Badge key={tag}>{tag}</Badge>)}
    <AddTagButton />
  </Section>

  <Section title="Social">
    {contact.linkedin && <SocialLink type="linkedin" url={contact.linkedin} />}
    {/* ... */}
  </Section>
</div>
```

**InlineEditForm**:
```tsx
<form onSubmit={handleSubmit} className="space-y-4">
  <div className="grid grid-cols-2 gap-4">
    <Input label="First Name" {...register('firstName')} />
    <Input label="Last Name" {...register('lastName')} />
  </div>
  <Input label="Job Title" {...register('jobTitle')} />
  {/* Email/Phone management with add/remove */}
  <div className="flex gap-2">
    <Button type="submit">Save</Button>
    <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>
  </div>
</form>
```

**CompanyTab** (Employment History):
```tsx
<div className="space-y-4">
  {employment.length === 0 ? (
    <EmptyState message="No employment history" />
  ) : (
    employment.map(emp => (
      <EmploymentCard
        key={emp.companyId}
        company={emp.companyName}
        position={emp.position}
        period={formatPeriod(emp.startDate, emp.endDate)}
        isCurrent={emp.isCurrent}
        onViewCompany={() => navigate(`/companies/${emp.companyId}`)}
      />
    ))
  )}
</div>
```

**NotesTab**:
```tsx
const { notes, addNote, deleteNote, isLoading } = useContactNotes(contactId);

<div className="space-y-4">
  <AddNoteForm onSubmit={addNote} />

  {notes.length === 0 ? (
    <EmptyState message="No notes yet" />
  ) : (
    notes.map(note => (
      <NoteCard
        key={note.id}
        content={note.content}
        createdAt={note.createdAt}
        onDelete={() => deleteNote(note.id)}
      />
    ))
  )}
</div>
```

---

### Phase 4: Integration

#### 4.1 Update Contact List Navigation

Modify `ContactList` / `ContactTable` to pass list context when navigating:

```tsx
// In ContactList.tsx onClick handler
const handleContactClick = (contact: Contact, index: number) => {
  navigate(`/contacts/${contact.id}`, {
    state: {
      listContext: {
        ids: filteredContacts.map(c => c.id),
        currentIndex: index,
      },
    },
  });
};
```

#### 4.2 Register New IPC Handlers

**File**: `src/electron/handlers/registerHandlers.ts`

```typescript
import { registerContactDetailHandlers } from './migrated/contact/contactDetailHandlers';
import { registerContactTagHandlers } from './migrated/contact/contactTagHandlers';

// In registerAllHandlers function:
registerContactDetailHandlers(ipcMain, services);
registerContactTagHandlers(ipcMain, services);
```

#### 4.3 Update Preload Types

**File**: `src/main/preload.ts`

Add new method type definitions for TypeScript intellisense.

---

## Testing Commands

```bash
# Unit tests for new components
npm test -- --run tests/unit/renderer/components/ContactDetail

# Integration tests
npm test -- --run tests/integration/contact-detail

# E2E tests
npm run test:e2e -- --grep "contact detail"

# Full test suite
npm test

# Type check
npm run typecheck
```

---

## Verification Checklist

### Backend
- [ ] `contact:getDetail` returns hydrated contact
- [ ] `contact:updateTags` supports set/add/remove
- [ ] `contact:getAvailableTags` returns unique tags
- [ ] `contact:delete` cascades to related entities
- [ ] All handlers have Zod validation
- [ ] All handlers return ServiceResult

### Frontend
- [ ] Contact Info tab displays all fields
- [ ] Company tab shows employment history
- [ ] Notes tab shows notes in reverse chronological order
- [ ] Inline edit mode works correctly
- [ ] Prev/Next navigation works with list context
- [ ] Delete confirmation dialog appears
- [ ] Tag add/remove works
- [ ] Empty states display appropriately
- [ ] Loading states display appropriately
- [ ] Error states display appropriately

### Integration
- [ ] Navigation from list preserves filter context
- [ ] Company link navigates to company detail
- [ ] Data persists across navigation
- [ ] Tab state preserved during edit

---

## Common Issues

### Issue: Prev/Next not working
**Cause**: List context not passed from contacts list
**Fix**: Ensure navigate call includes `state.listContext`

### Issue: Tags not updating
**Cause**: Query cache not invalidated
**Fix**: Call `queryClient.invalidateQueries(['contact', id])` after mutation

### Issue: Notes not loading
**Cause**: Lazy loading not triggered
**Fix**: Ensure `includeNotes: true` when Notes tab activated

### Issue: Employment relations empty
**Cause**: Relations not properly queried
**Fix**: Check `works_at` relation query in ContactHydrationService
