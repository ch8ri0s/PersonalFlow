/**
 * Modern Contact Factory Usage Examples
 * 
 * This file demonstrates how to use the modern contact factory
 * for different testing scenarios.
 */

import { 
  createModernMockContact, 
  createContactServiceInput,
  ContactPresets 
} from '../utils/modernContactFactory';
import ContactUITestHelper from '../helpers/ContactUITestHelper';

// ==========================================
// Example 1: Basic Contact Creation
// ==========================================

// Create a contact with single email and phone
const basicContact = createModernMockContact({
  first_name: 'John',
  last_name: 'Doe',
  includeEmails: true,
  includePhones: true,
});

console.log('Basic contact:', {
  name: `${basicContact.first_name} ${basicContact.last_name}`,
  emails: basicContact.emails?.length,
  phones: basicContact.phones?.length,
  primaryEmail: basicContact.email, // Legacy compatibility field
  primaryPhone: basicContact.phone, // Legacy compatibility field
});

// ==========================================
// Example 2: Multi-Contact Methods
// ==========================================

// Create contact with multiple emails and phones
const multiContact = createModernMockContact({
  first_name: 'Jane',
  last_name: 'Smith',
  emails: [
    { email: 'jane.smith@work.com', type: 'work', is_primary: true },
    { email: 'jane@personal.com', type: 'personal', is_primary: false },
  ],
  phones: [
    { phone: '+1-555-1111', type: 'mobile', is_primary: true },
    { phone: '+1-555-2222', type: 'work', is_primary: false },
  ],
});

console.log('Multi-contact:', {
  name: `${multiContact.first_name} ${multiContact.last_name}`,
  emailCount: multiContact.emails?.length,
  phoneCount: multiContact.phones?.length,
  primaryEmail: multiContact.email,
  primaryPhone: multiContact.phone,
});

// ==========================================
// Example 3: Service Input Creation
// ==========================================

// Create data for ContactService.create()
const serviceInput = createContactServiceInput({
  first_name: 'Service',
  last_name: 'Test',
  includeEmails: true,
  includePhones: true,
  includeCompanies: true,
});

console.log('Service input format:', {
  name: `${serviceInput.first_name} ${serviceInput.last_name}`,
  hasEmails: !!serviceInput.emails,
  emailFormat: serviceInput.emails?.[0], // { value: '...', label: 'work', isPrimary: true }
  hasPhones: !!serviceInput.phones,
  phoneFormat: serviceInput.phones?.[0], // { value: '...', label: 'mobile', isPrimary: true }
});

// ==========================================
// Example 4: Using Presets
// ==========================================

// Quick presets for common scenarios
const presetBasic = ContactPresets.basic();
const presetComprehensive = ContactPresets.comprehensive();
const presetMinimal = ContactPresets.minimal();

console.log('Presets:', {
  basic: {
    hasEmails: !!presetBasic.emails?.length,
    hasPhones: !!presetBasic.phones?.length,
  },
  comprehensive: {
    hasEmails: !!presetComprehensive.emails?.length,
    hasPhones: !!presetComprehensive.phones?.length,
    hasAddresses: !!presetComprehensive.addresses?.length,
    hasCompanies: !!presetComprehensive.companies?.length,
  },
  minimal: {
    hasEmails: !!presetMinimal.emails?.length,
    hasPhones: !!presetMinimal.phones?.length,
    nameOnly: !presetMinimal.emails && !presetMinimal.phones,
  },
});

// ==========================================
// Example 5: UI Testing Helper
// ==========================================

// For UI component testing
const uiContact = ContactUITestHelper.createMockContact({
  first_name: 'UI',
  last_name: 'Component',
  includeEmails: true,
  includePhones: true,
});

// Create multiple emails for UI testing
const uiMultiEmail = ContactUITestHelper.createContactWithEmails([
  'primary@example.com',
  'secondary@example.com',
  'tertiary@example.com',
]);

console.log('UI Testing:', {
  singleContact: {
    name: `${uiContact.first_name} ${uiContact.last_name}`,
    primaryEmail: uiContact.email,
  },
  multiEmail: {
    emailCount: uiMultiEmail.emails?.length,
    emails: uiMultiEmail.emails?.map(e => e.email),
  },
});

// ==========================================
// Example 6: Integration Test Pattern
// ==========================================

// Typical integration test setup
export const createTestContact = (overrides = {}) => {
  return createContactServiceInput({
    first_name: 'Test',
    last_name: 'Contact',
    includeEmails: true,
    includePhones: true,
    user_id: 'test-user-123',
    ...overrides,
  });
};

// Component test setup
export const createUITestContact = (overrides = {}) => {
  return ContactUITestHelper.Presets.tableRow({
    first_name: 'Table',
    last_name: 'Test',
    ...overrides,
  });
};

// Bulk test data
export const createBulkTestData = (count: number) => {
  return Array.from({ length: count }, (_, index) => 
    createContactServiceInput({
      first_name: `Contact${index}`,
      last_name: 'Bulk',
      includeEmails: true,
      includePhones: true,
    })
  );
};

// ==========================================
// Example 7: Migration from Legacy
// ==========================================

// OLD WAY (legacy factory):
// const contact = createMockContact({
//   email: 'test@example.com',
//   phone: '+1-555-0123',
// });

// NEW WAY (modern factory):
const modernContact = createModernMockContact({
  includeEmails: true,
  includePhones: true,
});

// The new way creates modern arrays AND legacy compatibility fields automatically
console.log('Migration example:', {
  hasModernArrays: !!(modernContact.emails?.length && modernContact.phones?.length),
  hasLegacyFields: !!(modernContact.email && modernContact.phone),
  legacyFieldsPopulatedFromArrays: 
    modernContact.email === modernContact.emails?.[0]?.email &&
    modernContact.phone === modernContact.phones?.[0]?.phone,
});

export {
  basicContact,
  multiContact,
  serviceInput,
  presetBasic,
  presetComprehensive,
  presetMinimal,
  uiContact,
  uiMultiEmail,
};