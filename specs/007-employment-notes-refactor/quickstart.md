# Quickstart: Employment & Notes Refactor

**Feature**: 007-employment-notes-refactor
**Date**: 2025-12-11

## Quick Summary

Move employment history from Information tab to Company tab. Ensure notes have full CRUD support.

## Files to Modify

| File | Change |
|------|--------|
| `src/renderer/src/components/ContactDetail/tabs/ContactInfoTab.tsx` | Remove EmploymentHistoryCard |
| `src/renderer/src/pages/ContactDetail.tsx` | Add EmploymentHistoryCard to Company tab |
| `src/renderer/src/components/Employment/EmploymentHistoryCard.tsx` | Enhance to display employment data |
| `src/renderer/src/components/Notes/EntityNotesTab.tsx` | Add delete button to notes |

## Implementation Order

### Step 1: Remove Employment from Information Tab

```diff
// ContactInfoTab.tsx
- import { EmploymentHistoryCard } from '../../Employment';

// In render, remove:
- <EmploymentHistoryCard
-   contactId={contactId}
-   t={t}
-   data-testid="contact-employment-history"
- />
```

### Step 2: Enhance EmploymentHistoryCard

```typescript
// Add props for employment data
interface EmploymentHistoryCardProps {
  contactId: string;
  employment: EmploymentData[];  // Add this
  t: (key: string) => string;
}

// Render employment records instead of just empty state
```

### Step 3: Add Employment to Company Tab

```diff
// ContactDetail.tsx - Company tab content
+ import { EmploymentHistoryCard } from '../components/Employment';

// In Company TabsContent:
+ {/* Employment History */}
+ <EmploymentHistoryCard
+   contactId={id || ''}
+   employment={employmentHistory}
+   t={t}
+ />
```

### Step 4: Add Delete to Notes

```diff
// EntityNotesTab.tsx - Note card
+ import { Trash2 } from 'lucide-react';

// Add delete button to each note:
+ <Button
+   variant="ghost"
+   size="icon"
+   onClick={() => onNoteDeleted(note.id)}
+ >
+   <Trash2 className="h-4 w-4" />
+ </Button>
```

## Testing Commands

```bash
# Run component tests
npm run test:unit -- --grep "ContactInfoTab"
npm run test:unit -- --grep "EntityNotesTab"

# Typecheck
npm run typecheck

# Lint
npm run lint
```

## Verification Checklist

- [ ] Information tab does NOT show employment
- [ ] Company tab shows employment history
- [ ] Employment records show: company name, position, dates
- [ ] Company names are clickable links
- [ ] Notes tab shows all notes
- [ ] Notes have delete button
- [ ] Delete confirmation dialog appears
- [ ] Note count updates after add/delete
- [ ] All tests pass
- [ ] Typecheck passes
- [ ] Lint passes

## Dependencies

None - all components and handlers exist.

## Rollback

If issues arise, revert the component changes:
1. Re-add EmploymentHistoryCard to ContactInfoTab
2. Remove from Company tab
3. Remove delete button from EntityNotesTab
