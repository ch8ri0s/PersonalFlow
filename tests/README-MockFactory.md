# Modern Contact Mock Factory Usage Guide

## Overview

The modern contact factory provides comprehensive mock data generation using only the modern schema with arrays for emails, phones, addresses, and other contact methods. It focuses exclusively on the modern schema approach for consistency and clarity.

## Key Features

- **Modern Schema Only**: Creates contacts using arrays for all contact methods
- **Service Integration**: Creates data in the exact format expected by ContactService
- **UI Testing**: Provides helpers for React component testing
- **Type Safety**: Full TypeScript support with proper type definitions
- **Comprehensive**: Supports all contact data types (emails, phones, addresses, meetings, companies)

## Basic Usage

### Creating Simple Contacts

```typescript
import { createModernMockContact, ContactPresets } from '../utils/modernContactFactory';

// Modern schema with arrays
const contact = createModernMockContact({
  first_name: 'John',
  last_name: 'Doe',
  includeEmails: true,
  includePhones: true,
});

// Result includes modern arrays:
// contact.emails = [{ email: 'john.doe@example.com', type: 'work', is_primary: true }]
// contact.phones = [{ phone: '+1-555-0123', type: 'mobile', is_primary: true }]

// Legacy compatibility fields are populated from arrays:
// contact.email = 'john.doe@example.com'
// contact.phone = '+1-555-0123'
```

### Using Presets

```typescript
// Quick presets for common scenarios
const basicContact = ContactPresets.basic();
const comprehensiveContact = ContactPresets.comprehensive();
const minimalContact = ContactPresets.minimal();

// Service input format (for ContactService.create())
const serviceInput = ContactPresets.forServiceInput({
  first_name: 'Service',
  last_name: 'Test',
});
```

## Advanced Usage

### Modern Schema with Multiple Contact Methods

```typescript
const contact = createModernMockContact({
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
  includeAddresses: true,
  includeCompanies: true,
});
```

### Service Integration Testing

```typescript
import { createContactServiceInput } from '../utils/modernContactFactory';

// Creates data in format expected by ContactService.create()
const serviceData = createContactServiceInput({
  first_name: 'Integration',
  last_name: 'Test',
  includeEmails: true,
  includePhones: true,
});

// Or with specific arrays
const serviceDataWithArrays = createContactServiceInput({
  first_name: 'Integration',
  last_name: 'Test',
  emails: [{ email: 'integration@test.com' }],
  phones: [{ phone: '+1-555-0123' }],
});

const result = await contactService.create(serviceData);
```

### UI Component Testing

```typescript
import ContactUITestHelper from '../helpers/ContactUITestHelper';

// For React component testing
const contact = ContactUITestHelper.createMockContact({
  first_name: 'UI',
  last_name: 'Test',
});

// Mock window.api for components
const mockApi = ContactUITestHelper.createMockWindowApi();
(window as any).api = mockApi;

// Create update payload for form testing
const updatePayload = ContactUITestHelper.createUpdatePayload(
  'email', 
  'new@email.com', 
  'contact-id'
);
```

## Integration Test Examples

### ContactService Integration

```typescript
describe('Contact Creation', () => {
  it('should create contact with modern schema', async () => {
    const contactData = createContactServiceInput({
      first_name: 'Modern',
      last_name: 'Test',
      includeEmails: true,
      includePhones: true,
    });

    const result = await contactService.create(contactData);
    expect(result.success).toBe(true);
  });

  it('should create contact with multiple emails', async () => {
    const contactData = createContactServiceInput({
      first_name: 'Multi',
      last_name: 'Email',
      emails: [
        { email: 'primary@test.com' },
        { email: 'secondary@test.com' },
      ],
    });

    const result = await contactService.create(contactData);
    expect(result.success).toBe(true);
  });
});
```

### Component Testing

```typescript
describe('ContactTable', () => {
  it('renders contacts with emails arrays', () => {
    const contacts = [
      ContactUITestHelper.createMockContact({
        first_name: 'Table',
        last_name: 'Test',
        email: 'table@test.com',
      }),
    ];

    render(<ContactTable contacts={contacts} />);
    expect(screen.getByText('table@test.com')).toBeInTheDocument();
  });
});
```

## Bulk Data Generation

```typescript
import { createBulkModernContacts, createBulkContactServiceInputs } from '../utils/modernContactFactory';

// Create multiple contacts for testing
const contacts = createBulkModernContacts(100, {
  includeMultipleEmails: true,
});

// Create service input data for bulk operations
const serviceInputs = createBulkContactServiceInputs(50, {
  organization: 'Test Company',
});
```

## Migration from Legacy Factories

### Before (Legacy)
```typescript
// Old way
import { createMockContact } from '../utils/factories';

const contact = createMockContact({
  email: 'test@example.com',
});
// Only creates legacy single-field format
```

### After (Modern)
```typescript
// New way - backward compatible
import { createModernMockContact } from '../utils/modernContactFactory';
// OR
import { createMockContact } from '../utils/factories'; // Still works, now uses modern factory

const contact = createModernMockContact({
  email: 'test@example.com',
});
// Creates both legacy fields AND modern arrays automatically
```

## Component-Specific Factories

### Individual Contact Methods

```typescript
import { 
  createMockContactEmail,
  createMockContactPhone,
  createMockContactAddress 
} from '../utils/modernContactFactory';

const email = createMockContactEmail({
  email: 'specific@test.com',
  type: 'work',
  is_primary: true,
});

const phone = createMockContactPhone({
  phone: '+1-555-9999',
  type: 'mobile',
  is_whatsapp: true,
});

const address = createMockContactAddress({
  street: '123 Test St',
  city: 'Test City',
  type: 'work',
});
```

## Best Practices

1. **Use Presets**: Start with `ContactPresets` for common scenarios
2. **Service Testing**: Use `createContactServiceInput()` for service layer tests
3. **UI Testing**: Use `ContactUITestHelper` for component tests
4. **Backward Compatibility**: Existing `createMockContact()` calls will work unchanged
5. **Type Safety**: Leverage TypeScript types for better development experience

## Factory Options Reference

```typescript
interface ContactFactoryOptions {
  // Basic info
  first_name?: string;
  last_name?: string;
  notes?: string;
  
  // Legacy compatibility
  email?: string;          // Converted to emails array
  phone?: string;          // Converted to phones array
  company?: string;        // Converted to companies array
  
  // Modern arrays
  emails?: Partial<ContactEmail>[];
  phones?: Partial<ContactPhone>[];
  addresses?: Partial<ContactAddress>[];
  
  // Auto-generation flags
  includeMultipleEmails?: boolean;
  includeMultiplePhones?: boolean;
  includeAddresses?: boolean;
  includeMeetingIds?: boolean;
  includeCompanies?: boolean;
}
```

This comprehensive factory system ensures consistent mock data across all tests while supporting both legacy and modern schemas seamlessly.