# Epic 1 Established Patterns

Patterns established during Epic 1: Core Contact & Company Management (February 2026).

## 1. Naming Conventions

**CRITICAL RULE**: Backend uses `snake_case`, Frontend uses `camelCase`.

| Layer | Convention | Examples |
|-------|-----------|----------|
| Database/SQL | `snake_case` | `first_name`, `is_current`, `start_date` |
| Backend Services | `snake_case` | `entity_id`, `relation_type` |
| Frontend/React | `camelCase` | `firstName`, `isCurrent`, `startDate` |
| IPC Boundary | Transformer converts | `toFrontend()`, `toBackend()` |

## 2. Soft Delete Pattern

All entities and relations use soft delete to enable undo functionality:

```sql
-- Soft delete entity
UPDATE entities
SET is_current = 0, valid_to = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
WHERE id = ? AND is_current = 1;

-- Cascade to relations
UPDATE relations
SET is_current = 0, valid_to = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1;
```

**Key Points**:
- `is_current = 1` means active, `is_current = 0` means deleted
- `valid_to` timestamp marks when soft-deleted
- Observations are immutable (no soft delete, use `ON DELETE CASCADE` only)
- Restore by setting `is_current = 1, valid_to = NULL`

## 3. Undo Architecture

Uses `useUndoStack` hook with TTL (Time-To-Live) for temporary undo capability:

```typescript
// Hook usage
const { pushUndo, popUndo } = useUndoStack({ ttlMs: 10000 });

// Before destructive action
const snapshot = await captureSnapshot(entityId);
pushUndo({
  type: 'delete_contact',
  payload: snapshot,
  restore: async () => entityService.restore(snapshot),
});

// Toast with undo action
rawToast.custom((t) => (
  <div className="flex items-center gap-2">
    <span>Contact deleted</span>
    <Button
      size="sm"
      variant="outline"
      onClick={() => {
        const undo = popUndo();
        if (undo) undo.restore();
        toast.dismiss(t.id);
      }}
    >
      Undo
    </Button>
  </div>
), { duration: 10000 });
```

**Undo Windows**:
- Delete operations: 10 seconds
- Complex operations: 30 seconds
- After window expires, undo is no longer available

## 4. Toast Notifications

Using `rawToast.custom()` for toasts with actions:

```typescript
// Simple success toast
toast.success(t('contacts.saved'));

// Error toast
toast.error(t('contacts.saveFailed'));

// Toast with undo action
rawToast.custom((t) => (
  <ToastContent
    message="Contact deleted"
    action={
      <Button size="sm" onClick={() => handleUndo(t.id)}>
        Undo
      </Button>
    }
  />
), { duration: 10000 });
```

## 5. IPC Validation

All IPC handlers use Zod schemas for validation:

```typescript
// Schema definition
export const contactUpdateEmploymentSchema = z.object({
  contactId: z.string().uuid(),
  relationId: z.string().uuid(),
  jobTitle: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  isCurrent: z.boolean().optional(),
});

// Handler registration with validation
factory.registerHandler(
  'contact:updateEmployment',
  schemas.contactUpdateEmployment,
  async (params) => {
    // params are validated and typed
    return contactRelationService.updateWorksAtRelation(
      params.relationId,
      params
    );
  }
);
```

## 6. Facade Pattern

Services follow facade pattern with specialized internal services:

```
EntityServiceFacade (303 lines)
├── EntityCRUDService      - Create, read, update, delete
├── EntityValidationService - Validation logic
├── EntityQueryService      - Complex queries
├── EntitySearchService     - Search operations
└── EntityTransformService  - Data transformations
```

**Import Pattern**:
```typescript
// Production code - type-only imports
import type { Entity } from '../services/kg/EntityService.types';

// Tests - import facade
import { EntityService } from '../services/kg/EntityServiceFacade';
```

## 7. Options Object Pattern

Functions with more than 4 parameters use options object:

```typescript
// ❌ Too many positional parameters
async createWorksAtRelation(
  contact: Entity,
  company: Entity,
  jobTitle?: string,
  startDate?: string,
  endDate?: string,
  isCurrent?: boolean,
  userId?: string
)

// ✅ Options object pattern
async createWorksAtRelation(
  contact: Entity,
  company: Entity,
  options?: CreateWorksAtOptions
)

interface CreateWorksAtOptions {
  jobTitle?: string;
  startDate?: string;
  endDate?: string;
  isCurrent?: boolean;
  userId?: string;
}
```

## Common Mistakes to Avoid

### React Keys

```typescript
// ❌ WRONG - Array index
{items.map((item, index) => <Card key={index} />)}

// ✅ CORRECT - Stable ID
{items.map((item) => <Card key={item.id} />)}
```

### Dialog Accessibility

```typescript
// ❌ WRONG - Missing DialogDescription
<Dialog>
  <DialogContent>
    <DialogTitle>Edit</DialogTitle>
  </DialogContent>
</Dialog>

// ✅ CORRECT - With DialogDescription
<Dialog>
  <DialogContent>
    <DialogTitle>Edit Employment</DialogTitle>
    <DialogDescription className="sr-only">
      Edit employment details
    </DialogDescription>
  </DialogContent>
</Dialog>
```

### Modal Data Flow

```typescript
// ❌ WRONG - Bypasses step data collection
<Button onClick={() => {
  if (isLastStep) handleSubmit(); // Data lost!
  else handleNext();
}}>

// ✅ CORRECT - Goes through data collection
<Button onClick={handleNext}> // handleNext calls handleSubmit on last step
```

---

*Established during Epic 1 development (February 2026)*
