---
name: personalflow-frontend
description: Use when building React components, hooks, modals, or pages in PersonalFlow's Electron renderer. Enforces camelCase, i18n, accessibility (DialogDescription, aria-label), stable React keys, and shadcn/ui patterns.
allowed-tools: Read, Write, Edit
---

# PersonalFlow Frontend Skill

PersonalFlow-specific React scaffolding with correct patterns, IPC hooks, and shadcn/ui components.

## When I Activate

- New component created in `src/renderer/`
- New hook created in `src/renderer/src/hooks/`
- User mentions "component", "UI", or "frontend"

## Quick Templates

### Component with IPC

```typescript
import { useState, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';

interface MyComponentProps {
  entityId: string;
  onSuccess?: () => void;
}

export function MyComponent({ entityId, onSuccess }: MyComponentProps) {
  const [isLoading, setIsLoading] = useState(false);

  const handleAction = useCallback(async () => {
    setIsLoading(true);
    try {
      const result = await window.kg.invoke('entity:action', { entity_id: entityId });

      if (result.success) {
        toast.success('Action completed');
        onSuccess?.();
      } else {
        toast.error(result.error?.message || 'Action failed');
      }
    } finally {
      setIsLoading(false);
    }
  }, [entityId, onSuccess]);

  return (
    <Button onClick={handleAction} disabled={isLoading}>
      {isLoading ? 'Processing...' : 'Do Action'}
    </Button>
  );
}
```

### Custom Hook with IPC

```typescript
import { useState, useCallback } from 'react';

interface UseEntityActionResult {
  execute: (entityId: string) => Promise<boolean>;
  isLoading: boolean;
  error: string | null;
}

export function useEntityAction(): UseEntityActionResult {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const execute = useCallback(async (entityId: string): Promise<boolean> => {
    setIsLoading(true);
    setError(null);

    try {
      const result = await window.kg.invoke('entity:action', {
        entity_id: entityId,
      });

      if (!result.success) {
        setError(result.error?.message || 'Action failed');
        return false;
      }
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
      return false;
    } finally {
      setIsLoading(false);
    }
  }, []);

  return { execute, isLoading, error };
}
```

### Modal with Form

```typescript
import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface MyModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: FormData) => Promise<void>;
}

interface FormData {
  firstName: string;
  lastName: string;
}

export function MyModal({ isOpen, onClose, onSubmit }: MyModalProps) {
  const [formData, setFormData] = useState<FormData>({
    firstName: '',
    lastName: '',
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await onSubmit(formData);
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Create New</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="firstName">First Name</Label>
            <Input
              id="firstName"
              value={formData.firstName}
              onChange={(e) => setFormData(prev => ({ ...prev, firstName: e.target.value }))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="lastName">Last Name</Label>
            <Input
              id="lastName"
              value={formData.lastName}
              onChange={(e) => setFormData(prev => ({ ...prev, lastName: e.target.value }))}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" type="button" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Saving...' : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
```

### Zustand Store

```typescript
import { create } from 'zustand';

interface MyState {
  items: Item[];
  isLoading: boolean;
  selectedId: string | null;

  // Actions
  setItems: (items: Item[]) => void;
  selectItem: (id: string | null) => void;
  reset: () => void;
}

export const useMyStore = create<MyState>((set) => ({
  items: [],
  isLoading: false,
  selectedId: null,

  setItems: (items) => set({ items }),
  selectItem: (id) => set({ selectedId: id }),
  reset: () => set({ items: [], isLoading: false, selectedId: null }),
}));
```

## Naming Convention: camelCase

**Frontend always uses camelCase:**

```typescript
// Props interface
interface ContactCardProps {
  firstName: string;      // NOT first_name
  lastName: string;       // NOT last_name
  companyId?: string;     // NOT company_id
  isCurrent: boolean;     // NOT is_current
}

// State
const [isLoading, setIsLoading] = useState(false);
const [hasError, setHasError] = useState(false);

// Event handlers
const handleSaveContact = async () => { ... };
const onCompanySelect = (companyId: string) => { ... };
```

## IPC Call Pattern

```typescript
// Always use window.kg.invoke with snake_case params (backend convention)
const result = await window.kg.invoke('entity:create', {
  entity_type: 'Contact', // snake_case for IPC
  data: {
    first_name: firstName, // Convert camelCase → snake_case
    last_name: lastName,
  },
});

// Handle ServiceResult
if (result.success) {
  // result.data available
} else {
  // result.error?.message, result.error?.code
}
```

## Performance Patterns

```typescript
// Memoize expensive computations
const sortedItems = useMemo(
  () => items.sort((a, b) => a.name.localeCompare(b.name)),
  [items]
);

// Memoize callbacks
const handleClick = useCallback(() => {
  doSomething(id);
}, [id]);

// Virtualize large lists
import { VirtualizedDataTable } from '@/ui/VirtualizedDataTable';

// Debounce search
import { useDebouncedCallback } from 'use-debounce';
const debouncedSearch = useDebouncedCallback(search, 300);
```

## UI Components

Use shadcn/ui from `@/components/ui/`:

| Component              | Import                   |
| ---------------------- | ------------------------ |
| Button, Input, Select  | `@/components/ui/button` |
| Dialog, Sheet, Popover | `@/components/ui/dialog` |
| Table, Card, Badge     | `@/components/ui/table`  |
| Toast                  | `sonner`                 |

## File Structure

```
src/renderer/src/
├── components/           # Feature components
│   └── MyFeature/
│       ├── MyFeature.tsx
│       └── hooks/
├── hooks/               # Shared hooks
├── pages/               # Route pages
├── stores/              # Zustand stores
└── ui/                  # shadcn/ui components
```

## Gotchas

> **MUST READ before frontend work.** See [gotchas.md](gotchas.md) for React keys, accessibility, i18n, and modal data flow pitfalls.

## Escalation

For complex components (multi-step wizards, data grids, advanced forms):

→ Use **@personalflow-frontend** agent

```
@personalflow-frontend implement a multi-step contact creation wizard
```

## Full Reference

→ `src/renderer/CLAUDE.md` - Frontend guide (auto-loaded when editing under src/renderer/)
