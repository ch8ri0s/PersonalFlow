# ContactModal - Workflow-based Contact Creation

## Status: ACTIVE (Default Modal)

This is the primary contact creation/editing modal using a workflow-based approach with progressive disclosure.

## Architecture

### Component Structure

```
ContactModal/
├── index.tsx                    # Main export (facade)
├── types.ts                     # Shared types
├── constants.ts                 # WORKFLOW_STEPS, etc.
├── steps/
│   ├── InformationStep.tsx     # Basic info form
│   ├── DeduplicationStep.tsx   # Duplicate detection
│   └── CompanyStep.tsx         # Company linking
└── hooks/
    └── useContactModal.ts      # Modal state management
```

### Props

```tsx
interface ContactModalProps {
  mode: 'create' | 'edit';
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: ContactSubmissionData) => void | Promise<void>;
  initialData?: Partial<StreamlinedContactData>;
  initialStep?: number;
  'data-testid'?: string;
}
```

## Features

1. **Progressive Disclosure**: Step-based workflow reduces cognitive load
2. **Deduplication**: Visual feedback and merge capabilities
3. **Knowledge Graph Integration**: Automatic relationship tracking
4. **Reusable Architecture**: Same component for create and edit modes

## Usage

```tsx
import { ContactModal } from './ContactModal';

// Create mode
<ContactModal
  mode="create"
  open={isOpen}
  onOpenChange={setIsOpen}
  onSubmit={handleCreateContact}
/>

// Edit mode
<ContactModal
  mode="edit"
  open={isOpen}
  onOpenChange={setIsOpen}
  onSubmit={handleUpdateContact}
  initialData={existingContact}
/>
```

## Design System

- **Tailwind CSS v4**: Uses Tailwind utility classes
- **shadcn/ui**: Components from shadcn component library
- **Dark Mode**: Full dark mode support via CSS variables
