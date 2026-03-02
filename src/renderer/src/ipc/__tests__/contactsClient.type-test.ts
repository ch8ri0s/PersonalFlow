// SPDX-License-Identifier: EUPL-1.2
/**
 * TypeScript Compilation Test for contactsClient Type Safety
 *
 * This file demonstrates the type safety issues with contactsClient.
 * It should be checked with `tsc --noEmit` to verify types.
 *
 * Current Issue: All methods return ServiceResult<any>
 * Expected: Methods should return properly typed ServiceResult<Contact>
 *
 * THIS FILE SHOULD FAIL TypeScript compilation checks until Issue #1 is fixed.
 */

import { contactsClient } from '../contactsClient';
import type { Contact } from '../../types/contacts';

// This test file intentionally contains type errors that SHOULD be caught
// by TypeScript but won't be due to the 'any' return types.

async function demonstrateTypeSafetyIssue() {
  // Test 1: create() should return ServiceResult<Contact>
  const createResult = await contactsClient.create({
    firstName: 'John',
    lastName: 'Doe',
    emails: [],
    phones: [],
    addresses: [],
    meetingIds: [],
    tags: [],
  });

  if (createResult.success) {
    // ✅ FIXED: These now correctly cause TypeScript errors
    // @ts-expect-error - accessing non-existent property correctly fails
    const _nonExistent = createResult.data.nonExistentProperty;

    // @ts-expect-error - calling non-existent method correctly fails
    createResult.data.nonExistentMethod();

    // ✅ FIXED: TypeScript now provides autocomplete for Contact properties
    const _firstName = createResult.data.firstName; // Should autocomplete
  }

  // Test 2: getById() should return ServiceResult<Contact>
  const getResult = await contactsClient.getById({
    id: '123e4567-e89b-12d3-a456-426614174000',
  });

  if (getResult.success) {
    // ❌ BUG: Should be able to access Contact properties with type safety
    // @ts-expect-error - This assignment should fail: wrong type
    const invalidAssignment: number = getResult.data; // data is any, so this works!
  }

  // Test 3: getAll() should return ServiceResult<Contact[]>
  const getAllResult = await contactsClient.getAll();

  if (getAllResult.success) {
    // This should fail: forEach expects Contact, not any
    getAllResult.data.forEach((contact: Contact) => {
      // ✅ FIXED: Type checking now works on contact properties
      // @ts-expect-error - accessing non-existent property correctly fails
      console.log(contact.nonExistentField);
    });
  }

  // Test 4: Demonstrate loss of autocomplete
  const result = await contactsClient.getById({
    id: '123e4567-e89b-12d3-a456-426614174000',
  });

  if (result.success) {
    // ✅ FIXED: IDE now suggests Contact properties with autocomplete
    const data = result.data;

    // ✅ FIXED: This now correctly errors (data is Contact, not any)
    // @ts-expect-error - accessing invalid property chain correctly fails
    data.completely.invalid.property.chain;

    // ✅ GOOD - Type safety working: catches calling Contact as function
    // @ts-expect-error - Type safety working: Contact is not callable
    data();

    // ✅ GOOD - Type safety working: this now correctly errors!
    // @ts-expect-error - Type safety working: catches wrong type assignment
    const _num: number = data.firstName;
  }
}

// Test 5: Type narrowing doesn't work with 'any'
async function testTypeNarrowing() {
  const result = await contactsClient.create({
    firstName: 'Test',
    lastName: 'User',
    emails: [],
    phones: [],
    addresses: [],
    meetingIds: [],
    tags: [],
  });

  if (result.success) {
    // ✅ GOOD - Type safety working! TypeScript now correctly catches this
    // @ts-expect-error - Type safety working: catches assigning Contact to string[]
    const wrong: string[] = result.data; // Assigning Contact to string[]
  }
}

// Test 6: Generic helpers - testing type inference
function processContact<T>(result: { success: boolean; data: T }) {
  if (result.success) {
    return result.data;
  }
  return null;
}

async function testGenericHelpers() {
  const result = await contactsClient.getById({
    id: '123e4567-e89b-12d3-a456-426614174000',
  });

  // ✅ GOOD - Type safety working! This now errors correctly
  // @ts-expect-error - Type safety working: result type doesn't match function signature
  const contact = processContact(result);
  // @ts-expect-error - Type safety working: Contact | null not assignable to number
  const invalid: number = contact;
}

export { demonstrateTypeSafetyIssue, testTypeNarrowing, testGenericHelpers };
