# Research: Employment & Notes Refactor

**Feature**: 007-employment-notes-refactor
**Date**: 2025-12-11

## Research Summary

This is a UI refactoring feature with no unknowns requiring research. All components, hooks, and patterns already exist in the codebase.

## Existing Component Analysis

### EmploymentHistoryCard

**Location**: `src/renderer/src/components/Employment/EmploymentHistoryCard.tsx`
**Current State**: Basic placeholder component showing empty state only
**Enhancement Needed**: Add actual employment data display with company links

```typescript
interface EmploymentHistoryCardProps {
  contactId: string;
  t: (key: string) => string;
}
```

**Decision**: Enhance component to accept employment data and render full history
**Rationale**: Component structure exists; needs data integration
**Alternatives Considered**: Create new component → Rejected (unnecessary duplication)

### EntityNotesTab

**Location**: `src/renderer/src/components/Notes/EntityNotesTab.tsx`
**Current State**: Functional component with view/add capability
**Missing Features**:
- Note deletion UI (delete handler exists in props but not rendered)
- Author display (only showing date, not author)

```typescript
interface EntityNotesTabProps {
  entityId: string;
  entityType: string;
  entityName: string;
  notes: Note[];
  isLoadingNotes: boolean;
  isAddNoteDialogOpen: boolean;
  onOpenAddNoteDialog: () => void;
  onCloseAddNoteDialog: () => void;
  onNoteAdded: (note: Note) => void;
  onNoteDeleted: (noteId: string) => void;  // Exists but not used in UI
  t: (key: string) => string;
}
```

**Decision**: Add delete button to note cards, display author if available
**Rationale**: Props already support deletion; just needs UI
**Alternatives Considered**: None - straightforward enhancement

### ContactInfoTab

**Location**: `src/renderer/src/components/ContactDetail/tabs/ContactInfoTab.tsx`
**Current State**: Contains EmploymentHistoryCard reference
**Required Change**: Remove EmploymentHistoryCard import and usage

**Decision**: Simple removal of one component from render
**Rationale**: Employment belongs with Company tab per spec
**Alternatives Considered**: None - clear requirement from spec

### ContactDetail Page

**Location**: `src/renderer/src/pages/ContactDetail.tsx`
**Current State**: Company tab shows current company card only
**Required Change**: Add EmploymentHistoryCard to Company tab content

**Decision**: Add EmploymentHistoryCard below existing company details card
**Rationale**: Consolidates all company-related info in one tab
**Alternatives Considered**: Replace company card entirely → Rejected (lose current company details)

## Data Flow Analysis

### Employment Data

**Source**: `contact:getDetail` IPC handler with `includeEmployment: true`
**Current Consumer**: ContactDetail.tsx stores in `employment` state
**Change Needed**: Pass employment array to Company tab and EmploymentHistoryCard

### Notes Data

**Source**: `useEntityNotes` hook
**Current Flow**:
1. Hook fetches notes via IPC
2. Passes to EntityNotesTab component
3. Add/delete callbacks update state

**Status**: ✅ Fully functional - no changes needed to data layer

## Pattern Decisions

### Employment History Display Pattern

**Decision**: Reverse chronological order with "Present" indicator
**Rationale**: Most relevant (current) job shown first
**Implementation**: Sort by `startDate` DESC, show "Present" when `endDate` is null

### Note Deletion Pattern

**Decision**: Inline delete button with confirmation
**Rationale**: Consistent with other delete actions in app
**Implementation**: Add Trash2 icon button, use AlertDialog for confirmation

## Technology Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| State Management | Existing useState/hooks | UI-only changes, no new state patterns |
| Component Library | shadcn/ui (existing) | Consistency with rest of app |
| Icons | lucide-react (existing) | Already used throughout |
| Testing | Vitest + RTL | Existing test infrastructure |

## No Further Research Required

All technical decisions are straightforward:
1. Components exist and need minor modifications
2. Data layer is complete and functional
3. Patterns follow existing codebase conventions
4. No external integrations or dependencies
