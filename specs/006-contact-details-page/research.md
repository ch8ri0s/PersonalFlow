# Research: Contact Details Page

**Feature**: 006-contact-details-page
**Date**: 2025-12-08

## Overview

This document captures research findings for implementing the Contact Details Page feature. All technical decisions are documented with rationale and alternatives considered.

---

## 1. Existing Contact Detail Implementation

### Decision
Refactor the existing `ContactDetail.tsx` (680+ lines) into modular components under `ContactDetail/` directory.

### Rationale
- Current file exceeds recommended 500-line component limit
- Modularity improves testability and maintainability
- Follows existing pattern from DuplicateManagement (50+ modular components)
- Enables parallel development of tabs

### Alternatives Considered
| Alternative | Rejected Because |
|-------------|------------------|
| Keep monolithic file | Exceeds size guidelines, hard to test |
| Create separate pages per tab | Breaks UX, loses tab context |

### Key Files
- Current: `/src/renderer/src/pages/ContactDetail.tsx`
- Pattern reference: `/src/renderer/src/components/DuplicateManagement/`

---

## 2. Tab Component Pattern

### Decision
Use shadcn/ui `Tabs` component with controlled state for tab management.

### Rationale
- Already used throughout the app (DuplicateManagement uses tabs)
- Consistent with design system
- Built-in accessibility (ARIA)
- URL-friendly with query params (`?tab=company`)

### Implementation Pattern
```tsx
<Tabs defaultValue="info" value={activeTab} onValueChange={setActiveTab}>
  <TabsList>
    <TabsTrigger value="info">Contact</TabsTrigger>
    <TabsTrigger value="company">Company</TabsTrigger>
    <TabsTrigger value="notes">Notes</TabsTrigger>
  </TabsList>
  <TabsContent value="info"><ContactInfoTab /></TabsContent>
  <TabsContent value="company"><CompanyTab /></TabsContent>
  <TabsContent value="notes"><NotesTab /></TabsContent>
</Tabs>
```

### Alternatives Considered
| Alternative | Rejected Because |
|-------------|------------------|
| Custom tab implementation | Reinvents wheel, accessibility concerns |
| React Router nested routes | Overkill for simple tab switching |

---

## 3. Inline Edit Pattern

### Decision
Implement inline edit mode with form state toggle (view mode → edit mode on same page).

### Rationale
- Clarified in spec: "Inline edit mode on the same page (fields become editable in place)"
- Better UX than modal (preserves context, no overlay)
- Pattern exists in ContactMethods components
- Simpler state management than form in modal

### Implementation Pattern
```tsx
const [isEditing, setIsEditing] = useState(false);

{isEditing ? (
  <InlineEditForm contact={contact} onSave={handleSave} onCancel={() => setIsEditing(false)} />
) : (
  <ContactInfoDisplay contact={contact} />
)}
```

### Key Components
- `InlineEditForm.tsx` - Form with all contact fields
- Uses controlled inputs with local state
- Save triggers `kg:workflow:updateContact` IPC
- Cancel reverts to view mode without API call

### Alternatives Considered
| Alternative | Rejected Because |
|-------------|------------------|
| Modal form | Spec clarified inline editing preferred |
| Separate edit page | Loses context, extra navigation |
| Per-field edit buttons | Complex UX, many small modals |

---

## 4. Notes Implementation

### Decision
Use existing `EntityNotesTab` pattern with plain text notes stored as Note entities.

### Rationale
- Spec clarified: "Plain text only (simple textarea, no formatting)"
- Existing pattern in `src/renderer/src/components/Notes/EntityNotesTab.tsx`
- Notes stored as KG entities with `has_note` relation
- IPC handlers exist: `contact:getNotes`, `contact:addNote`, `contact:deleteNote`

### Note Entity Structure
```typescript
interface Note {
  id: string
  content: string        // Plain text content
  created_at: string     // ISO timestamp
  created_by?: string    // Author (current user)
}
```

### Relation Pattern
```
Contact --[has_note]--> Note
```

### Alternatives Considered
| Alternative | Rejected Because |
|-------------|------------------|
| Rich text / Markdown | Spec clarified plain text only |
| Notes as contact properties | Doesn't scale, loses metadata |
| Separate notes table | Violates KG-first principle |

---

## 5. Company/Employment Tab

### Decision
Display employment history from `works_at` relations with company entity hydration.

### Rationale
- Existing `ContactHydrationService` handles batch loading
- `works_at` relation has properties: `role`, `start_date`, `end_date`, `is_current`
- Company detail navigation already exists (`/companies/:id`)

### Data Pattern
```typescript
interface Employment {
  companyId: string
  companyName: string
  position?: string       // Job title from relation properties
  startDate?: string
  endDate?: string
  isCurrent: boolean
}
```

### Query Pattern
```typescript
// Get employment relations for contact
const relations = await RelationRepository.findBySource(contactId, 'works_at');
// Batch hydrate company entities
const companies = await EntityRepository.findByIds(relations.map(r => r.target_id));
```

### Empty State
Display message with call-to-action to link a company (future enhancement).

---

## 6. Tag Management

### Decision
Tags stored as `string[]` in contact properties with `tagged_with` relation support for future.

### Rationale
- Current pattern stores tags in contact `properties.tags` array
- Simpler for display and basic add/remove operations
- `tagged_with` relation available for advanced queries

### Implementation
- Display: Badge components for each tag
- Add: Dropdown/combobox with existing tags + create new option
- IPC: Use existing `kg:workflow:updateContact` to update tags array

### IPC Pattern
```typescript
// Add tag via contact update
await window.kg.workflow.updateContact({
  id: contactId,
  tags: [...existingTags, newTag]
});
```

### Alternatives Considered
| Alternative | Rejected Because |
|-------------|------------------|
| Tags as separate entities only | Adds complexity, current pattern works |
| Tag management modal | Simple add is sufficient for MVP |

---

## 7. Prev/Next Navigation

### Decision
Store contact list context in React state/context, navigate by index.

### Rationale
- Spec: "Navigation should respect the current list context and filter"
- Need to preserve filter/sort state from contacts list
- Index-based navigation for performance

### Implementation Pattern
```typescript
// useContactNavigation hook
const useContactNavigation = () => {
  const location = useLocation();
  const navigate = useNavigate();

  // Get list context from state (passed from Contacts page)
  const listContext = location.state?.listContext ?? { ids: [], currentIndex: -1 };

  const hasPrev = listContext.currentIndex > 0;
  const hasNext = listContext.currentIndex < listContext.ids.length - 1;

  const goToPrev = () => {
    if (hasPrev) {
      const prevId = listContext.ids[listContext.currentIndex - 1];
      navigate(`/contacts/${prevId}`, {
        state: { listContext: { ...listContext, currentIndex: listContext.currentIndex - 1 } }
      });
    }
  };

  const goToNext = () => {
    if (hasNext) {
      const nextId = listContext.ids[listContext.currentIndex + 1];
      navigate(`/contacts/${nextId}`, {
        state: { listContext: { ...listContext, currentIndex: listContext.currentIndex + 1 } }
      });
    }
  };

  return { hasPrev, hasNext, goToPrev, goToNext };
};
```

### State Passing Pattern
From Contacts list to Contact detail:
```tsx
// ContactList onClick
navigate(`/contacts/${contact.id}`, {
  state: {
    listContext: {
      ids: filteredContacts.map(c => c.id),
      currentIndex: index,
      filters: currentFilters,
      sort: currentSort
    }
  }
});
```

### Alternatives Considered
| Alternative | Rejected Because |
|-------------|------------------|
| Store list in global state | Overkill, router state sufficient |
| Query adjacent contacts from DB | Doesn't preserve filter context |
| Always re-fetch list | Performance overhead, loses context |

---

## 8. Delete Confirmation

### Decision
Use shadcn/ui `AlertDialog` for delete confirmation.

### Rationale
- Consistent with existing patterns (DuplicateManagement undo dialog)
- Built-in accessibility
- Clear destructive action pattern

### Implementation
```tsx
<AlertDialog>
  <AlertDialogTrigger asChild>
    <Button variant="destructive">Delete</Button>
  </AlertDialogTrigger>
  <AlertDialogContent>
    <AlertDialogHeader>
      <AlertDialogTitle>Delete Contact?</AlertDialogTitle>
      <AlertDialogDescription>
        This action cannot be undone. This will permanently delete {contact.displayName}.
      </AlertDialogDescription>
    </AlertDialogHeader>
    <AlertDialogFooter>
      <AlertDialogCancel>Cancel</AlertDialogCancel>
      <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
    </AlertDialogFooter>
  </AlertDialogContent>
</AlertDialog>
```

---

## 9. Performance Considerations

### Decision
Use existing batch loading patterns and optimistic UI updates.

### Techniques
1. **Batch hydration**: Load contact with relations in single query via `ContactHydrationService`
2. **Lazy tab loading**: Only fetch tab-specific data when tab is activated
3. **Optimistic updates**: Update UI immediately, rollback on error
4. **Memoization**: Use `useMemo` for computed values, `useCallback` for handlers

### Performance Targets
| Operation | Target | Technique |
|-----------|--------|-----------|
| Page load | <1s | Batch hydration |
| Tab switch | <100ms | Lazy loading + cache |
| Prev/Next | <300ms | Index-based, no refetch |
| Save edit | <500ms | Optimistic update |

---

## 10. Testing Strategy

### Unit Tests
- Component rendering (each tab component)
- Hook behavior (useContactDetail, useContactNavigation)
- Edge cases (empty states, validation errors)

### Integration Tests
- Contact CRUD through IPC handlers
- Note add/delete operations
- Tag management
- Employment relation hydration

### E2E Tests
- Full user flow: navigate to contact → view tabs → edit → save
- Prev/next navigation through list
- Delete with confirmation

---

## Summary

| Topic | Decision |
|-------|----------|
| Component structure | Modular under `ContactDetail/` directory |
| Tab pattern | shadcn/ui Tabs with URL sync |
| Edit mode | Inline edit on same page |
| Notes | Plain text, KG entities with `has_note` relation |
| Employment | `works_at` relations with hydrated company data |
| Tags | String array in properties |
| Navigation | React Router state with list context |
| Delete | AlertDialog confirmation |
| Performance | Batch loading, lazy tabs, optimistic updates |
