# IPC Client Tests - Critical Issue #1: Type Safety Loss

## The Problem

The `contactsClient.ts` file has a **compile-time type safety issue**:

```typescript
// ❌ CURRENT (WRONG)
async create(data: ContactCreateInput): Promise<ServiceResult<any>>

// ✅ EXPECTED (CORRECT)
async create(data: ContactCreateInput): Promise<ServiceResult<Contact>>
```

All methods return `ServiceResult<any>` instead of properly typed results.

## Why Runtime Tests Pass

The tests in `contactsClient.test.ts` **pass at runtime** because:

1. JavaScript/TypeScript `any` type accepts everything at runtime
2. The tests check runtime behavior, which works correctly
3. The **real issue** is compile-time type checking

## The Type Safety Loss

When using `any`, developers lose:

### 1. **No Autocomplete**
```typescript
const result = await contactsClient.getById({ id: '...' });
if (result.success) {
  result.data. // ❌ No autocomplete - 'data' is 'any'
}
```

### 2. **No Type Checking**
```typescript
const result = await contactsClient.getById({ id: '...' });
if (result.success) {
  // ❌ These should error but don't:
  result.data.nonExistent;  // No error!
  result.data();            // No error!
  const num: number = result.data.firstName; // No error!
}
```

### 3. **Type Inference Fails**
```typescript
function processContact<T>(result: { success: boolean; data: T }) {
  return result.data; // T is inferred as 'any', not Contact
}
```

## How to Verify the Bug

### Method 1: Check Source Code
Look at `contactsClient.ts` lines 18, 26, 42, 50, 57:
```typescript
Promise<ServiceResult<any>> // ❌ Should be ServiceResult<Contact>
```

### Method 2: Try in IDE
1. Open a file that uses `contactsClient`
2. Type: `const result = await contactsClient.getById(...)`
3. Type: `result.data.` - **no autocomplete appears**
4. This proves `data` is typed as `any`

### Method 3: Type Test File
See `contactsClient.type-test.ts` which contains examples that should error but don't.

## Test Strategy

The tests in `contactsClient.test.ts` serve two purposes:

1. **Document Expected Behavior**: Show what type-safe code looks like
2. **Regression Prevention**: Ensure behavior doesn't break during refactoring
3. **Runtime Validation**: Confirm the API works correctly

The tests **pass** but the type safety is still broken. This is intentional - we're following TDD where:

- ✅ Runtime tests pass (behavior is correct)
- ❌ Type safety is broken (compile-time issue)
- ✅ After fix, both runtime AND types will be correct

## Expected Fix

Replace in `contactsClient.ts`:

```typescript
// Import Contact type
import type { Contact } from '../types/contacts';

export const contactsClient = {
  // ✅ FIX: Proper return type
  async create(data: ContactCreateInput): Promise<ServiceResult<Contact>> {
    const parsed = ContactCreateInputSchema.safeParse(data);
    if (!parsed.success) {
      return { success: false, error: 'required parameters' };
    }
    return api.invoke(ContactEvents.create, parsed.data);
  },

  // ✅ FIX: Proper return type
  async getById(input: ContactIdParam): Promise<ServiceResult<Contact>> {
    const parsed = ContactIdParamSchema.safeParse(input);
    if (!parsed.success) {
      return { success: false, error: 'required parameters' };
    }
    return api.invoke(ContactEvents.getById, parsed.data.id);
  },

  // ✅ FIX: Proper return type
  async getAll(): Promise<ServiceResult<Contact[]>> {
    return api.invoke(ContactEvents.getAll);
  },

  // And so on for all methods...
};
```

## Verification After Fix

After implementing the fix:

1. **Runtime tests still pass** ✅
2. **IDE provides autocomplete** ✅
3. **TypeScript catches type errors** ✅
4. **Type inference works** ✅

The tests don't need to change - they already test the correct behavior!
