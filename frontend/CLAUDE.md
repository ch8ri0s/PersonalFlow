# Frontend Development Guide

Frontend-specific guidance for PersonalFlow React components, hooks, and UI patterns.

**Naming Convention**: Frontend uses `camelCase` for all props, state, and data.
→ See [Naming Conventions](/docs/04-specification/patterns/naming-conventions.md)

**Component Patterns**: Use shadcn/ui, IPC hooks, memoization.
→ **Skill**: `personalflow-frontend` for quick templates
→ **Agent**: `@personalflow-frontend` for complex multi-file work

## Modal Data Flow Pattern (CRITICAL)

Multi-step modals MUST follow the data collection pattern:

1. Step maintains data in local state
2. Step's `handleNext()` packages data into stepData object
3. Step calls `onNext(stepData)` to pass data to modal
4. Modal's `handleNext()` merges stepData into contactData
5. Modal calls `handleSubmit()` when on last step

**Common Bug - Footer Button Bypass**:
```typescript
// WRONG - Bypasses step data collection
<Button onClick={() => {
  if (isLastStep) handleSubmit();  // Step data never collected!
  else handleNext();
}}>

// CORRECT - Always goes through data collection flow
<Button onClick={() => {
  if (mode === 'update') handleSubmit();  // Update mode can submit directly
  else handleNext();  // handleNext() calls handleSubmit() on last step
}}>
```

**Why This Matters**: Steps maintain data in local state that must be explicitly flushed. Calling `handleSubmit()` directly skips data collection.

## Error Handling

```typescript
async function loadContact(id: string) {
  const { data, error } = await window.api.entity.get(id);

  if (error) {
    if (error.code === 'NOT_FOUND') {
      toast.error('Contact not found');
      navigate('/contacts');
    } else {
      toast.error(`Failed to load: ${error.message}`);
    }
    return;
  }
  setContact(data);
}
```

## Performance Best Practices

### Memoize Expensive Computations

```typescript
const filteredContacts = useMemo(
  () => contacts.filter(c => c.isActive).sort((a, b) =>
    a.lastName.localeCompare(b.lastName)),
  [contacts]
);
```

### Virtualize Large Lists

```typescript
import { VirtualizedDataTable } from '@/components/ui/VirtualizedDataTable';

<VirtualizedDataTable
  data={contacts}
  columns={columns}
  rowHeight={48}
  maxHeight={600}
/>
```

### Debounce Search

```typescript
const debouncedSearch = useMemo(
  () => debounce((term: string) => searchService.search(term), 300),
  []
);
```

### Clean Up Effects

```typescript
useEffect(() => {
  let isMounted = true;

  async function loadData() {
    const data = await fetchData();
    if (isMounted) setData(data);
  }

  loadData();
  return () => { isMounted = false; };
}, []);
```

### Lazy Load Heavy Components

```typescript
const ContactNetwork = lazy(() => import('./ContactNetwork'));

<Suspense fallback={<LoadingSpinner />}>
  <ContactNetwork contactId={id} />
</Suspense>
```

## Testing

### Component Tests

```typescript
import { render, screen, waitFor } from '@testing-library/react';

describe('ContactList', () => {
  it('renders contacts', async () => {
    render(<ContactList />);
    await waitFor(() => {
      expect(screen.getByText('John Doe')).toBeInTheDocument();
    });
  });
});
```

### E2E Tests (Playwright)

```typescript
test('creates contact with company', async ({ page }) => {
  await page.goto('/contacts');
  await page.click('button:has-text("New Contact")');
  await page.fill('[name="firstName"]', 'John');
  await page.click('button:has-text("Create")');
  await expect(page.locator('.toast-success')).toContainText('Contact created');
});
```

## Troubleshooting

**Undefined property errors**: Handle loading states
```typescript
if (!contact) return <LoadingSpinner />;
```

**Infinite re-render**: Memoize computed values
```typescript
const items = useMemo(() => contacts.filter(c => c.isActive), [contacts]);
```

**Hot reload not working**:
```bash
pkill -f electron && npm run dev
```

**White screen on launch**:
```bash
npm run build:electron
```

---

→ **Return to**: [Main CLAUDE.md](/CLAUDE.md)
→ **See also**: [Backend Guide](/backend/CLAUDE.md) | [Database Guide](/database/CLAUDE.md)
