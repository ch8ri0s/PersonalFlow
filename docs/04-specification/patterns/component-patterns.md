# Component Composition Patterns

This guide establishes reusable component patterns for PersonalFlow to ensure consistent, maintainable, and scalable component architecture.

## Design Principles

### Single Responsibility Principle (SRP)
<<<<<<< HEAD
Each component should have one clear purpose:
=======

Each component should have one clear purpose:

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Container Components**: Handle data fetching and state management
- **Presentation Components**: Focus on UI rendering and user interaction
- **Hook Components**: Encapsulate reusable logic
- **Layout Components**: Define structure and positioning

### Component Size Guidelines
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
- **Maximum 500 lines** per component file
- **Maximum 100 lines** per function
- **Maximum 10 props** per component
- **Maximum 6 levels** of JSX nesting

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
<<<<<<< HEAD
  
  if (loading) return <ContactDetailSkeleton />;
  if (error) return <ErrorBoundary error={error} />;
  if (!contact) return <NotFound />;
  
=======

  if (loading) return <ContactDetailSkeleton />;
  if (error) return <ErrorBoundary error={error} />;
  if (!contact) return <NotFound />;

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
  return (
    <ContactDetailPresentation
      contact={contact}
      editing={editing}
      onEdit={setEditing}
      onSave={handleSave}
    />
  );
}

<<<<<<< HEAD
// ContactDetailPresentation.tsx  
=======
// ContactDetailPresentation.tsx
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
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
        const result = await window.api.invoke('contact:getById', contactId);
        if (result.success) {
          setContact(result.data);
        } else {
          setError(result.error);
        }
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

<<<<<<< HEAD
  const handleSave = useCallback(async (data: Partial<Contact>) => {
    if (!contact) return;
    
    try {
      const result = await window.api.invoke('contact:update', contact.id, data);
      if (result.success) {
        setEditing(false);
        // Notify success
      }
    } catch (error) {
      // Handle error
    }
  }, [contact]);
=======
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
>>>>>>> 3b22066 (feat: Add documentation structure and stories)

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
<<<<<<< HEAD
  <ContactCard.Actions 
    contact={contact} 
    onEdit={handleEdit} 
    onDelete={handleDelete} 
=======
  <ContactCard.Actions
    contact={contact}
    onEdit={handleEdit}
    onDelete={handleDelete}
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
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
<<<<<<< HEAD
    
    if (loading) {
      return <LoadingComponent />;
    }
    
=======

    if (loading) {
      return <LoadingComponent />;
    }

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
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
<<<<<<< HEAD
<PageLayout 
  title="Contacts" 
=======
<PageLayout
  title="Contacts"
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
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
  const [formData, setFormData] = useState<ContactFormData>(() => ({
    first_name: initialData?.first_name || '',
    last_name: initialData?.last_name || '',
    email: initialData?.email || '',
    // ... other fields
  }));

  const [errors, setErrors] = useState<Record<string, string>>({});

  const handleChange = useCallback((name: string, value: string) => {
    setFormData(prev => ({ ...prev, [name]: value }));
<<<<<<< HEAD
    
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
    // Clear error when user starts typing
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: '' }));
    }
  }, [errors]);

  const validate = useCallback(() => {
    const newErrors: Record<string, string> = {};
<<<<<<< HEAD
    
    if (!formData.first_name.trim()) {
      newErrors.first_name = 'First name is required';
    }
    
    if (!formData.last_name.trim()) {
      newErrors.last_name = 'Last name is required';
    }
    
=======

    if (!formData.first_name.trim()) {
      newErrors.first_name = 'First name is required';
    }

    if (!formData.last_name.trim()) {
      newErrors.last_name = 'Last name is required';
    }

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
    if (formData.email && !isValidEmail(formData.email)) {
      newErrors.email = 'Invalid email format';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [formData]);

  const handleSubmit = useCallback((e: React.FormEvent) => {
    e.preventDefault();
<<<<<<< HEAD
    
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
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
import { render, screen, fireEvent } from '@testing-library/react';
import { ContactCard } from './ContactCard';
import { MOCK_DATA } from '../../utils/test-mocks';

describe('ContactCard', () => {
  const mockOnEdit = jest.fn();
  const mockOnDelete = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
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
<<<<<<< HEAD
        <ContactCard.Actions 
=======
        <ContactCard.Actions
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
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
<<<<<<< HEAD
        <ContactCard.Actions 
=======
        <ContactCard.Actions
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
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
import { renderHook, waitFor } from '@testing-library/react';
import { useContact } from './useContact';
import { MOCK_DATA } from '../../utils/test-mocks';

// Mock API
const mockApi = {
<<<<<<< HEAD
  invoke: jest.fn()
=======
  invoke: jest.fn(),
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
};
Object.defineProperty(window, 'api', { value: mockApi });

describe('useContact', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('fetches contact successfully', async () => {
    mockApi.invoke.mockResolvedValue({
      success: true,
<<<<<<< HEAD
      data: MOCK_DATA.contact
=======
      data: MOCK_DATA.contact,
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
    });

    const { result } = renderHook(() => useContact('contact-123'));

    expect(result.current.loading).toBe(true);

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });

    expect(result.current.contact).toEqual(MOCK_DATA.contact);
    expect(result.current.error).toBeNull();
<<<<<<< HEAD
    expect(mockApi.invoke).toHaveBeenCalledWith('contact:getById', 'contact-123');
=======
    expect(mockApi.invoke).toHaveBeenCalledWith(
      'contact:getById',
      'contact-123'
    );
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
  });

  it('handles fetch error', async () => {
    mockApi.invoke.mockResolvedValue({
      success: false,
<<<<<<< HEAD
      error: 'Contact not found'
=======
      error: 'Contact not found',
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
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
<<<<<<< HEAD
    
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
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
<<<<<<< HEAD
    
    return (
      <div style={style}>
        <ContactListItem 
          contact={contact} 
=======

    return (
      <div style={style}>
        <ContactListItem
          contact={contact}
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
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

### 1. Component Organization
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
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
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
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

// ❌ Bad: Vague or overly broad props
interface ContactCardProps {
  data: any;
  config: object;
  handlers: { [key: string]: Function };
}
```

### 3. Error Handling
<<<<<<< HEAD
=======

>>>>>>> 3b22066 (feat: Add documentation structure and stories)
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

<<<<<<< HEAD
This pattern library ensures consistent, maintainable component development across PersonalFlow while promoting code reusability and testability.
=======
This pattern library ensures consistent, maintainable component development across PersonalFlow while promoting code reusability and testability.
>>>>>>> 3b22066 (feat: Add documentation structure and stories)
