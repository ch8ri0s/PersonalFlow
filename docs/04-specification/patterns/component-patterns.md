# Component Composition Patterns

## How to read this guide

This guide has two halves:

1. **Enforced rules** — the four numeric guardrails (below) and the six
   no-go category rules (next section). These have automated checks; PR CI
   gates them. A new component MUST comply.
2. **Patterns reference** — the rest of the document. Catalog entries
   illustrating common shapes (Container/Presentation, Custom Hook,
   Compound Component, Render Props, HOC, Page Layout, Card, Form,
   Memoization, Virtual Scrolling). These are _recommendations_, not
   contracts — pick the one that fits, propose a new one if none do.

If you're skimming for "what will fail CI", read the next two sections only.
If you're writing a new component and want a template, jump to
[Patterns reference](#core-patterns).

## Design Principles

### Single Responsibility Principle (SRP)

Each component should have one clear purpose:

- **Container Components**: Handle data fetching and state management
- **Presentation Components**: Focus on UI rendering and user interaction
- **Hook Components**: Encapsulate reusable logic
- **Layout Components**: Define structure and positioning

### Component Size Guidelines (script-enforced, CI integration pending)

These are the four mechanically-checked guardrails. All four are enforced
by `scripts/check-component-sizes.cjs` — run via `npm run check:components`.

> **Current state (2026-05-21):** the gate is NOT yet wired into the
> Quality job in `.github/workflows/optimized-unified-ci-cd.yml`. As of
> this writing the script is RED on four pre-existing offenders:
> `useCompaniesLogic` (172/100 lines), `useContactsLogic` (230/100),
> `buildSettingsItems` (166/100), `useSettingsLogic` (205/100). The gate
> must be wired in by the PR that finishes refactoring those four —
> not before, or it would block every merge.

| Rule                                | Enforcement                                                  |
| ----------------------------------- | ------------------------------------------------------------ |
| Maximum **500 lines** per component | `LIMITS.MAX_LINES` in `scripts/check-component-sizes.cjs`    |
| Maximum **100 lines** per function  | `LIMITS.MAX_FUNCTION_LINES` in the same script               |
| Maximum **10 props** per component  | `LIMITS.MAX_PROPS` — no native ESLint equivalent             |
| Maximum **6 levels** of JSX nesting | `LIMITS.MAX_JSX_DEPTH` in the same script                    |

## Universal no-go coverage (component layer)

This guide covers the _component-layer_ rules from PersonalFLOW's six
universal no-go categories. The full preset lives at
`.claude/skills/facts-first-sectors/references/personalflow/no-go-preset.md`;
the cuts below are what specifically governs UI code.

### Accessibility

- Every modal carries `DialogDescription` (`sr-only` if visually hidden),
  `aria-labelledby` on the title, a focus trap, and Escape-to-close.
- Icon-only buttons have `aria-label`.
- Every interactive element is reachable via Tab with a visible focus
  ring. Color is never the sole carrier of meaning.
- Every list uses **stable IDs** (`entity.id`, `relation.id`,
  `emp.relationId`) as the React key — **never** array indices.
- Every user-visible string goes through `useTranslation()`.
- **Check:** axe-core in component + e2e CI; zero `serious`/`critical`.
  Keyboard-only manual pass once per slice on the critical path.

### Privacy / data-protection

- Components MUST NOT log PII (names, emails, phones, LinkedIn URLs,
  free-form notes) — not via `console.log`, not via error reporting,
  not via telemetry.
- Components that surface destructive actions show a **10-30 s undo
  window** before the action is hard-applied.
- **Check:** log-scanner test in CI fails on PII regex.

### Audit trail

- Components never write directly to the database. They invoke
  service-facade methods which write an immutable observation row for
  every state change.
- Plugin-driven components tag observations with the plugin name +
  source event.
- **Check:** Gherkin assertion on every state-changing scenario:
  `Then a new observation is written with action "<name>" and source "<user | plugin:<name>>"`.

### Domain conformance

- Backend payloads cross the IPC seam in **snake_case**; the transformer
  converts to **camelCase** for React state and props.
- Forms work in camelCase; the transformer converts to snake_case on
  submit. See [`naming-conventions.md`](./naming-conventions.md).
- Every IPC payload validates against a Zod schema in both directions.
- **Check:** Zod at every handler; round-trip transformer unit test;
  snapshot of the entity-type / relation-type registries.

### Performance / SLO

The patterns in this guide must support PersonalFLOW's global budgets:

- IPC read p95 < 50 ms on a 50k-entity graph.
- FCP < 1.5 s; cold startup < 2.5 s to a usable contact list.
- Lists with > ~200 items use virtualization (see Virtual Scrolling).
- **Check:** Vitest performance gates with the 50k fixture; CI fails on
  > 20 % regression vs. main.

### Backward compatibility

- i18n keys are **renames-only-with-migration**. A removed key with live
  translations is a breaking change.
- React keys are stable across reorderings (same as the Accessibility
  rule above).
- IPC channel adds are additive; shape changes are breaking and the
  renderer's Zod schema must move in the same commit.
- **Check:** `tests/unit/architecture/locale-parity.test.ts` fails on
  missing/mismatched keys between locales; contract-diff in CI vs.
  previous tag.

## Core Patterns

### 1. Container-Presentation Pattern

```typescript
// ❌ Monolithic Component (BAD)
export function ContactDetailBad({ contactId }: { contactId: string }) {
  const [contact, setContact] = useState<Contact | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  // ... 400+ more lines of mixed logic and UI
}

// ✅ Separated Container and Presentation (GOOD)
// ContactDetailContainer.tsx
export function ContactDetailContainer({ contactId }: { contactId: string }) {
  const { contact, loading, error } = useContact(contactId);
  const { editing, setEditing, handleSave } = useContactEditing(contact);

  if (loading) return <ContactDetailSkeleton />;
  if (error) return <ErrorBoundary error={error} />;
  if (!contact) return <NotFound />;

  return (
    <ContactDetailPresentation
      contact={contact}
      editing={editing}
      onEdit={setEditing}
      onSave={handleSave}
    />
  );
}

// ContactDetailPresentation.tsx
export function ContactDetailPresentation({
  contact,
  editing,
  onEdit,
  onSave
}: ContactDetailPresentationProps) {
  return (
    <div className="contact-detail">
      <ContactHeader contact={contact} />
      <ContactTabs contact={contact} editing={editing} />
      <ContactActions onEdit={onEdit} onSave={onSave} />
    </div>
  );
}
```

### 2. Custom Hook Pattern

Extract complex logic into reusable hooks:

```typescript
// useContact.ts
export function useContact(contactId: string) {
  const [contact, setContact] = useState<Contact | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchContact() {
      try {
        setLoading(true);
        setError(null);
        // Canonical KG IPC channel — `<domain>:<resource>:<action>` per
        // naming-conventions.md. `contact:getById` was an earlier
        // shorthand and no longer exists.
        const result = await window.api.invoke('kg:entity:get', { id: contactId });
        if (!result.success) {
          // Surface the typed error rather than dropping it silently.
          setError(result.error?.message ?? 'Unknown error');
          return;
        }
        setContact(result.data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unknown error');
      } finally {
        setLoading(false);
      }
    }

    fetchContact();
  }, [contactId]);

  return { contact, loading, error, refetch: () => fetchContact() };
}

// useContactEditing.ts
export function useContactEditing(contact: Contact | null) {
  const [editing, setEditing] = useState(false);
  const [formData, setFormData] = useState<Partial<Contact>>({});

  const handleSave = useCallback(
    async (data: Partial<Contact>) => {
      if (!contact) return;

      try {
        const result = await window.api.invoke(
          'contact:update',
          contact.id,
          data
        );
        if (result.success) {
          setEditing(false);
          // Notify success
        }
      } catch (error) {
        // Handle error
      }
    },
    [contact]
  );

  return { editing, setEditing, formData, setFormData, handleSave };
}
```

### 3. Compound Component Pattern

For components with tightly related sub-components:

```typescript
// ContactCard.tsx
interface ContactCardProps {
  contact: Contact;
  children: React.ReactNode;
}

function ContactCard({ contact, children }: ContactCardProps) {
  return (
    <div className="contact-card">
      {children}
    </div>
  );
}

function ContactCardHeader({ contact }: { contact: Contact }) {
  return (
    <div className="contact-card-header">
      <h3>{contact.first_name} {contact.last_name}</h3>
      {contact.company && <span>{contact.company}</span>}
    </div>
  );
}

function ContactCardMethods({ contact }: { contact: Contact }) {
  return (
    <div className="contact-card-methods">
      {contact.methods?.map(method => (
        <ContactMethod key={method.id} method={method} />
      ))}
    </div>
  );
}

function ContactCardActions({ contact, onEdit, onDelete }: {
  contact: Contact;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="contact-card-actions">
      <Button onClick={onEdit}>Edit</Button>
      <Button variant="destructive" onClick={onDelete}>Delete</Button>
    </div>
  );
}

// Compound exports
ContactCard.Header = ContactCardHeader;
ContactCard.Methods = ContactCardMethods;
ContactCard.Actions = ContactCardActions;

export { ContactCard };

// Usage
<ContactCard contact={contact}>
  <ContactCard.Header contact={contact} />
  <ContactCard.Methods contact={contact} />
  <ContactCard.Actions
    contact={contact}
    onEdit={handleEdit}
    onDelete={handleDelete}
  />
</ContactCard>
```

### 4. Render Props Pattern

For flexible component composition:

```typescript
// DataProvider.tsx
interface DataProviderProps<T> {
  fetchData: () => Promise<T>;
  children: (props: {
    data: T | null;
    loading: boolean;
    error: string | null;
    refetch: () => void;
  }) => React.ReactNode;
}

export function DataProvider<T>({ fetchData, children }: DataProviderProps<T>) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const result = await fetchData();
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }, [fetchData]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  return <>{children({ data, loading, error, refetch })}</>;
}

// Usage
<DataProvider fetchData={() => window.api.invoke('contact:getAll')}>
  {({ data: contacts, loading, error, refetch }) => (
    <>
      {loading && <LoadingSpinner />}
      {error && <ErrorMessage error={error} onRetry={refetch} />}
      {contacts && <ContactList contacts={contacts} />}
    </>
  )}
</DataProvider>
```

### 5. Higher-Order Component (HOC) Pattern

For cross-cutting concerns:

```typescript
// withErrorBoundary.tsx
export function withErrorBoundary<P extends object>(
  Component: React.ComponentType<P>,
  fallback?: React.ComponentType<{ error: Error; reset: () => void }>
) {
  const WrappedComponent = (props: P) => {
    return (
      <ErrorBoundary fallback={fallback}>
        <Component {...props} />
      </ErrorBoundary>
    );
  };

  WrappedComponent.displayName = `withErrorBoundary(${Component.displayName || Component.name})`;
  return WrappedComponent;
}

// withLoading.tsx
export function withLoading<P extends object>(
  Component: React.ComponentType<P>,
  LoadingComponent: React.ComponentType = LoadingSpinner
) {
  const WrappedComponent = (props: P & { loading?: boolean }) => {
    const { loading, ...componentProps } = props;

    if (loading) {
      return <LoadingComponent />;
    }

    return <Component {...(componentProps as P)} />;
  };

  WrappedComponent.displayName = `withLoading(${Component.displayName || Component.name})`;
  return WrappedComponent;
}

// Usage
const ContactDetailWithErrorBoundary = withErrorBoundary(ContactDetail);
const ContactListWithLoading = withLoading(ContactList);
```

## Layout Patterns

### 1. Page Layout Pattern

```typescript
// PageLayout.tsx
interface PageLayoutProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}

export function PageLayout({ title, subtitle, actions, children }: PageLayoutProps) {
  return (
    <div className="page-layout">
      <PageHeader>
        <PageTitle title={title} subtitle={subtitle} />
        {actions && <PageActions>{actions}</PageActions>}
      </PageHeader>
      <PageContent>{children}</PageContent>
    </div>
  );
}

// Usage
<PageLayout
  title="Contacts"
  subtitle="Manage your connections"
  actions={<Button>Add Contact</Button>}
>
  <ContactTable contacts={contacts} />
</PageLayout>
```

### 2. Card Layout Pattern

```typescript
// Card.tsx
interface CardProps {
  title?: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  variant?: 'default' | 'outlined' | 'elevated';
}

export function Card({ title, description, actions, children, variant = 'default' }: CardProps) {
  return (
    <div className={`card card--${variant}`}>
      {(title || description || actions) && (
        <CardHeader>
          {title && <CardTitle>{title}</CardTitle>}
          {description && <CardDescription>{description}</CardDescription>}
          {actions && <CardActions>{actions}</CardActions>}
        </CardHeader>
      )}
      <CardContent>{children}</CardContent>
    </div>
  );
}
```

## Form Patterns

### 1. Controlled Form Pattern

```typescript
// ContactForm.tsx
interface ContactFormProps {
  contact?: Contact;
  onSubmit: (data: ContactFormData) => void;
  onCancel: () => void;
}

export function ContactForm({ contact, onSubmit, onCancel }: ContactFormProps) {
  const { formData, errors, handleChange, handleSubmit, isValid } = useContactForm({
    initialData: contact,
    onSubmit
  });

  return (
    <form onSubmit={handleSubmit}>
      <FormField
        label="First Name"
        name="first_name"
        value={formData.first_name}
        onChange={handleChange}
        error={errors.first_name}
        required
      />
      <FormField
        label="Last Name"
        name="last_name"
        value={formData.last_name}
        onChange={handleChange}
        error={errors.last_name}
        required
      />
      <FormActions>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={!isValid}>
          Save
        </Button>
      </FormActions>
    </form>
  );
}

// useContactForm.ts
export function useContactForm({ initialData, onSubmit }: {
  initialData?: Contact;
  onSubmit: (data: ContactFormData) => void;
}) {
  // Form state is camelCase per the naming-convention boundary —
  // the transformer converts to snake_case on submit. See
  // naming-conventions.md. Reading from `initialData` (which arrives
  // from the wire as snake_case) is the seam.
  const [formData, setFormData] = useState<ContactFormData>(() => ({
    firstName: initialData?.first_name ?? '',
    lastName: initialData?.last_name ?? '',
    email: initialData?.email ?? '',
    // ... other fields
  }));

  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleChange = useCallback((name: string, value: string) => {
    setFormData(prev => ({ ...prev, [name]: value }));

    // Clear error when user starts typing
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: '' }));
    }
  }, [errors]);

  const validate = useCallback(() => {
    const newErrors: Record<string, string> = {};

    if (!formData.first_name.trim()) {
      newErrors.first_name = 'First name is required';
    }

    if (!formData.last_name.trim()) {
      newErrors.last_name = 'Last name is required';
    }

    if (formData.email && !isValidEmail(formData.email)) {
      newErrors.email = 'Invalid email format';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [formData]);

  const handleSubmit = useCallback((e: React.FormEvent) => {
    e.preventDefault();

    if (validate()) {
      onSubmit(formData);
    }
  }, [formData, validate, onSubmit]);

  const isValid = useMemo(() => {
    return formData.first_name.trim() && formData.last_name.trim() && Object.keys(errors).length === 0;
  }, [formData, errors]);

  return {
    formData,
    errors,
    handleChange,
    handleSubmit,
    isValid
  };
}
```

## Testing Patterns

### 1. Component Testing Pattern

```typescript
// ContactCard.test.tsx
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ContactCard } from './ContactCard';
// Real mock paths in this repo:
//   - tests/helpers/* for fixture factories
//   - tests/__mocks__/* for vi.mock module replacements
import { MOCK_DATA } from '../../../tests/helpers/contact-fixtures';

describe('ContactCard', () => {
  const mockOnEdit = vi.fn();
  const mockOnDelete = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders contact information correctly', () => {
    render(
      <ContactCard contact={MOCK_DATA.contact}>
        <ContactCard.Header contact={MOCK_DATA.contact} />
        <ContactCard.Methods contact={MOCK_DATA.contact} />
      </ContactCard>
    );

    expect(screen.getByText('John Doe')).toBeInTheDocument();
    expect(screen.getByText('Test Company')).toBeInTheDocument();
  });

  it('handles edit action', () => {
    render(
      <ContactCard contact={MOCK_DATA.contact}>
        <ContactCard.Actions
          contact={MOCK_DATA.contact}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
        />
      </ContactCard>
    );

    fireEvent.click(screen.getByText('Edit'));
    expect(mockOnEdit).toHaveBeenCalledTimes(1);
  });

  it('handles delete action with confirmation', () => {
    render(
      <ContactCard contact={MOCK_DATA.contact}>
        <ContactCard.Actions
          contact={MOCK_DATA.contact}
          onEdit={mockOnEdit}
          onDelete={mockOnDelete}
        />
      </ContactCard>
    );

    fireEvent.click(screen.getByText('Delete'));
    expect(mockOnDelete).toHaveBeenCalledTimes(1);
  });
});
```

### 2. Hook Testing Pattern

```typescript
// useContact.test.ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useContact } from './useContact';
import { MOCK_DATA } from '../../../tests/helpers/contact-fixtures';

// Mock API
const mockApi = {
  invoke: vi.fn(),
};
Object.defineProperty(window, 'api', { value: mockApi });

describe('useContact', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches contact successfully', async () => {
    mockApi.invoke.mockResolvedValue({
      success: true,
      data: MOCK_DATA.contact,
    });

    const { result } = renderHook(() => useContact('contact-123'));

    expect(result.current.loading).toBe(true);

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.contact).toEqual(MOCK_DATA.contact);
    expect(result.current.error).toBeNull();
    expect(mockApi.invoke).toHaveBeenCalledWith('kg:entity:get', {
      id: 'contact-123',
    });
  });

  it('handles fetch error', async () => {
    mockApi.invoke.mockResolvedValue({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Contact not found' },
    });

    const { result } = renderHook(() => useContact('invalid-id'));

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.contact).toBeNull();
    expect(result.current.error).toBe('Contact not found');
  });
});
```

## Performance Patterns

### 1. Memoization Pattern

```typescript
// ContactList.tsx
interface ContactListProps {
  contacts: Contact[];
  onContactSelect: (contact: Contact) => void;
  searchTerm: string;
}

export const ContactList = memo(function ContactList({
  contacts,
  onContactSelect,
  searchTerm
}: ContactListProps) {
  // Memoize expensive filtering
  const filteredContacts = useMemo(() => {
    if (!searchTerm) return contacts;

    return contacts.filter(contact =>
      contact.first_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      contact.last_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      contact.email?.toLowerCase().includes(searchTerm.toLowerCase())
    );
  }, [contacts, searchTerm]);

  // Memoize callback to prevent unnecessary re-renders
  const handleContactClick = useCallback((contact: Contact) => {
    onContactSelect(contact);
  }, [onContactSelect]);

  return (
    <div className="contact-list">
      {filteredContacts.map(contact => (
        <ContactListItem
          key={contact.id}
          contact={contact}
          onClick={handleContactClick}
        />
      ))}
    </div>
  );
});

// ContactListItem.tsx
interface ContactListItemProps {
  contact: Contact;
  onClick: (contact: Contact) => void;
}

export const ContactListItem = memo(function ContactListItem({
  contact,
  onClick
}: ContactListItemProps) {
  const handleClick = useCallback(() => {
    onClick(contact);
  }, [contact, onClick]);

  return (
    <div className="contact-list-item" onClick={handleClick}>
      <span className="name">{contact.first_name} {contact.last_name}</span>
      {contact.company && <span className="company">{contact.company}</span>}
    </div>
  );
});
```

### 2. Virtual Scrolling Pattern

For large lists:

```typescript
// VirtualizedContactList.tsx
import { FixedSizeList as List } from 'react-window';

interface VirtualizedContactListProps {
  contacts: Contact[];
  height: number;
  itemHeight: number;
  onContactSelect: (contact: Contact) => void;
}

export function VirtualizedContactList({
  contacts,
  height,
  itemHeight,
  onContactSelect
}: VirtualizedContactListProps) {
  const Row = useCallback(({ index, style }: { index: number; style: React.CSSProperties }) => {
    const contact = contacts[index];

    return (
      <div style={style}>
        <ContactListItem
          contact={contact}
          onClick={onContactSelect}
        />
      </div>
    );
  }, [contacts, onContactSelect]);

  return (
    <List
      height={height}
      itemCount={contacts.length}
      itemSize={itemHeight}
      width="100%"
    >
      {Row}
    </List>
  );
}
```

## Best Practices

### 1. Component Organization (current layout — illustrative)

> This tree reflects the layout as of 2026-05. It is **not enforced** by
> any automated check. Treat it as a recommended convention; deviations
> are PR-review-bound, not CI-bound.

```
src/components/
├── ui/                 # Reusable UI components
│   ├── Button/
│   ├── Input/
│   └── Card/
├── forms/             # Form-specific components
│   ├── ContactForm/
│   └── NoteForm/
├── layout/            # Layout components
│   ├── PageLayout/
│   └── Sidebar/
└── features/          # Feature-specific components
    ├── contacts/
    │   ├── ContactList/
    │   ├── ContactDetail/
    │   └── ContactCard/
    └── notes/
        ├── NotesList/
        └── NoteEditor/
```

### 2. Prop Patterns

```typescript
// ✅ Good: Well-defined prop interface
interface ContactCardProps {
  contact: Contact;
  variant?: 'compact' | 'detailed';
  showActions?: boolean;
  onEdit?: (contact: Contact) => void;
  onDelete?: (contact: Contact) => void;
  className?: string;
}

// ❌ Bad: Vague or overly broad props — caught by
//    `@typescript-eslint/no-explicit-any` (configured in eslint.config.ts).
//    Do not disable the rule per-line; either name the type or accept
//    that the prop should be lifted into a typed parent context.
interface ContactCardProps {
  data: any;            // eslint will fail this
  config: object;       // accepted but a code smell; name a real type
  handlers: { [key: string]: Function };
}
```

### 3. Error Handling

```typescript
// ContactDetail.tsx
export function ContactDetail({ contactId }: { contactId: string }) {
  const { contact, loading, error } = useContact(contactId);

  if (loading) return <ContactDetailSkeleton />;
  if (error) return <ErrorState error={error} onRetry={() => window.location.reload()} />;
  if (!contact) return <NotFound message="Contact not found" />;

  return <ContactDetailPresentation contact={contact} />;
}
```

> If you reach for a pattern not in this guide, that's a signal worth a
> 5-minute conversation before the slice ships. PR review is the
> ultimate gate; the guardrails above are the only mechanical gates.
