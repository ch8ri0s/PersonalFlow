# PersonalFlow Frontend Gotchas

Pitfalls that fail silently when building React components, hooks, and UI in PersonalFlow.

## React Keys: Stable IDs, Not Array Index

Index keys are a common source of subtle UI bugs. Use stable identifiers:

```typescript
// CORRECT
{contacts.map(contact => <ContactCard key={contact.id} />)}
{tags.map(tag => <Badge key={tag} />)}
{fields.map(field => <Input key={field.field} />)}
{errors.map(err => <Alert key={err.message} />)}

// WRONG - causes re-render bugs, lost focus, animation glitches
{items.map((item, index) => <Item key={index} />)}
```

For dynamic lists without natural IDs (like ContactMethod), use the `key` field:

```typescript
const newMethod: ContactMethod = {
  key: globalThis.crypto.randomUUID(),
  type: 'email',
  value: '',
};
```

## globalThis.crypto, NOT crypto

In the Electron renderer, use `globalThis.crypto.randomUUID()` — NOT `crypto.randomUUID()`. The bare `crypto` triggers an ESLint `no-undef` error because it's not in the renderer's global scope.

## i18n: User-Facing Strings Use Translation Keys

No hardcoded text; use `useTranslation()`:

```typescript
const { t } = useTranslation();
// CORRECT
<Button>{t('contacts.save')}</Button>
// WRONG
<Button>Save Contact</Button>
```

When adding new keys:

1. Update **both** `en.json` AND `fr.json` under `src/renderer/src/i18n/locales/`
2. Run `npm run validate:i18n` to catch any missing keys before committing
3. Watch for duplicate top-level keys in the JSON files

The validate script scans source for `tSettings(...)`, `tCommon(...)`, `t(...)` etc. and reports keys that are used but not defined. Run it any time you add i18n keys or new components.

## Modal Data Flow: Go Through handleNext()

Multi-step modals follow this flow:

1. Step local state → `handleNext()` packages stepData
2. `onNext(stepData)` → modal merges into contactData
3. `handleSubmit()` on the last step only

Calling `handleSubmit()` directly from a step bypasses data collection and sends stale or empty data.

## Accessibility: DialogDescription Is Required

Every Dialog includes a `DialogDescription`. If there's no visible description, use `sr-only`:

```typescript
<Dialog>
  <DialogContent>
    <DialogHeader>
      <DialogTitle>Edit Contact</DialogTitle>
      <DialogDescription className="sr-only">
        Form to edit contact details
      </DialogDescription>
    </DialogHeader>
    ...
  </DialogContent>
</Dialog>
```

Icon-only buttons need an `aria-label`:

```typescript
<Button variant="ghost" size="icon" aria-label={t('common.close')}>
  <X className="h-4 w-4" />
</Button>
```

## useUnifiedData: Never Put `data` in Fetch Dependencies

When using `useUnifiedData` or similar data-fetching hooks, NEVER include the fetched `data` in the dependency array of the fetch effect. Stabilize query objects with `useMemo`. Putting `data` in deps creates infinite re-render loops.

## Custom Tabs Component Doesn't Forward data-testid

`src/renderer/src/ui/Tabs.tsx` does NOT forward `data-testid`. In tests, use role-based queries:

```typescript
screen.getByRole('tab', { name: 'Details' });
```

## Branding: PersonalFLOW (capital FLOW)

All user-facing text must use "PersonalFLOW" (capital FLOW). Code identifiers like `PersonalFlowField` stay as-is. Translation keys should contain the correct branding.
