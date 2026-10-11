# Contact CRUD Verification Flow

## Connect to App

Use Chrome DevTools MCP (see skill.md). Confirm `window.kg` is available before proceeding.

## Create Contact (via IPC — fastest)

```javascript
const res = await window.kg.entity.create({
  type: 'Contact',
  data: { first_name: 'Test', last_name: 'Verification', job_title: 'QA' },
});
console.log('Created:', res.data?.id, res.success);
```

**Assert**: `res.success === true` and `res.data.id` is a valid UUID/hex ID.

## Create Contact (via UI)

1. Click "New Contact" button (or keyboard shortcut)
2. Fill: First Name = "Test", Last Name = "Verification"
3. Add email: "test@verify.com"
4. Submit the form
5. **Assert**: Contact appears in contact list with correct name
6. **Assert**: No console errors (`mcp__chrome-devtools__list_console_messages`)

## Read Contact

```javascript
const id = '<id from create>';
const res = await window.kg.entity.get({ id });
console.log(res.data?.properties);
```

**Assert**: `first_name === 'Test'`, `last_name === 'Verification'`

Or via UI: click the contact row — detail view should show correct fields.

## Update Contact

```javascript
const res = await window.kg.entity.update({
  id: '<id>',
  data: { last_name: 'Updated' },
});
console.log('Updated:', res.success);
```

**Assert**: `res.success === true`

Or via UI: click Edit → change Last Name → Save → assert list shows "Test Updated".

## Delete Contact (soft delete)

```javascript
const res = await window.kg.entity.delete({ id: '<id>' });
console.log('Deleted:', res.success);

// Verify soft-deleted (is_current=0, still exists)
const check = await window.kg.entity.get({ id: '<id>' });
console.log('Still accessible:', check.success); // should be false after soft delete
```

**Assert via UI**: Contact removed from list. Undo toast appears briefly.

## Cleanup

Soft-deleted entities have `is_current = 0` — they won't appear in normal list queries.
If an undo toast is visible, let it expire (typically 10–30s window).
