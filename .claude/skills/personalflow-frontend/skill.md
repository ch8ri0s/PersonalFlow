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
import { Button } from '../../ui';
import { useTranslation } from '../../hooks';
import { useToast } from '../../hooks/app/useToast';
import { contactClient } from '../../ipc/clients'; // typed client: camelCase in, snake_case on the wire (AD-5)

interface MyComponentProps {
  entityId: string;
  onSuccess?: () => void;
}

export function MyComponent({ entityId, onSuccess }: MyComponentProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const [isLoading, setIsLoading] = useState(false);

  const handleAction = useCallback(async () => {
    setIsLoading(true);
    try {
      // Pick the real operation from the client's type
      const result = await contactClient.someOperation({ entityId });

      if (result.success) {
        toast.success(t('myFeature.actionDone'));
        onSuccess?.();
      } else {
        toast.error(result.error || t('myFeature.actionFailed')); // error is a string
      }
    } finally {
      setIsLoading(false);
    }
  }, [entityId, onSuccess, t, toast]);

  return (
    <Button onClick={handleAction} disabled={isLoading}>
      {isLoading ? t('common.processing') : t('myFeature.action')}
    </Button>
  );
}
```

### Custom Hook with IPC

```typescript
import { useState, useCallback } from 'react';
import { contactClient } from '../ipc/clients';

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
      const result = await contactClient.someOperation({ entityId });

      if (!result.success) {
        setError(result.error || 'Action failed');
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
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from '../../ui';
import { useTranslation } from '../../hooks';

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
  const { t } = useTranslation();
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
          <DialogTitle>{t('myModal.title')}</DialogTitle>
          <DialogDescription className="sr-only">
            {t('myModal.description')}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="firstName">{t('contact.firstName')}</Label>
            <Input
              id="firstName"
              value={formData.firstName}
              onChange={(e) => setFormData(prev => ({ ...prev, firstName: e.target.value }))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="lastName">{t('contact.lastName')}</Label>
            <Input
              id="lastName"
              value={formData.lastName}
              onChange={(e) => setFormData(prev => ({ ...prev, lastName: e.target.value }))}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" type="button" onClick={onClose} disabled={isSubmitting}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? t('common.saving') : t('common.save')}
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

Call the backend through the typed clients in `src/renderer/src/ipc/clients.ts` with camelCase arguments. The client converts camelCase to snake_case at the bridge (AD-5), so components never build snake_case payloads or call `window.*` directly. Each call resolves to a `ServiceResult` (`result.success`, `result.data`, and `result.error` as a string). Pick the operation from the client's type, for example `contactClient`, `companyClient`, `tagClient`.

Import UI primitives from the `ui` barrel (`src/renderer/src/ui/index.ts`), toasts from `useToast()` (`hooks/app/useToast`), debouncing from `hooks/ui/useDebounce`, and virtualized lists from `@tanstack/react-virtual` (`useVirtualizer`).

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

> Read [gotchas.md](gotchas.md) before frontend work: it covers React keys, accessibility, i18n and modal data flow pitfalls.

## Escalation

For complex components (multi-step wizards, data grids, advanced forms):

→ Use **@personalflow-frontend** agent

```
@personalflow-frontend implement a multi-step contact creation wizard
```

## Full Reference

→ `src/renderer/CLAUDE.md` - Frontend guide (auto-loaded when editing under src/renderer/)
