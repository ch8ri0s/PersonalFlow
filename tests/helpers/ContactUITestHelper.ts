import { v4 as uuidv4 } from 'uuid';
import { vi } from 'vitest';
import type { Contact } from '../../src/types/database';
import {
  createModernMockContact,
  createContactServiceInput,
  ContactPresets,
  type ContactFactoryOptions,
} from '../utils/modernContactFactory';

/**
 * Contact UI Test Helper - Provides easy-to-use functions for UI testing
 *
 * This helper bridges the gap between the comprehensive modern factory
 * and the specific needs of UI component tests.
 */

export class ContactUITestHelper {
  /**
   * Create a mock contact for UI display testing
   * Automatically handles conversion from legacy format to modern schema
   */
  static createMockContact(options: ContactFactoryOptions = {}): Contact {
    return createModernMockContact(options);
  }

  /**
   * Create contact data for service/API testing
   * Returns format expected by ContactService.create()
   */
  static createServiceInput(options: ContactFactoryOptions = {}) {
    return createContactServiceInput(options);
  }

  /**
   * Create a mock window.api for UI tests
   * Provides all the IPC methods that UI components expect
   */
  static createMockWindowApi() {
    return {
      // Legacy API methods (direct)
      createContact: vi
        .fn()
        .mockResolvedValue({ success: true, data: { id: uuidv4() } }),
      updateContact: vi.fn().mockResolvedValue({ success: true, data: {} }),
      deleteContact: vi.fn().mockResolvedValue({ success: true }),
      getContacts: vi.fn().mockResolvedValue([]),
      getContact: vi.fn().mockResolvedValue(null),
      searchContacts: vi.fn().mockResolvedValue([]),

      contacts: {
        create: vi
          .fn()
          .mockResolvedValue({ success: true, data: { id: uuidv4() } }),
        update: vi.fn().mockResolvedValue({ success: true, data: {} }),
        delete: vi.fn().mockResolvedValue({ success: true }),
        getAll: vi.fn().mockResolvedValue([]),
        getById: vi.fn().mockResolvedValue(null),
        search: vi.fn().mockResolvedValue([]),
        addTag: vi.fn().mockResolvedValue({ success: true }),
        removeTag: vi.fn().mockResolvedValue({ success: true }),
        getTags: vi.fn().mockResolvedValue([]),
        updateLastContacted: vi.fn().mockResolvedValue({ success: true }),
        import: vi
          .fn()
          .mockResolvedValue({ success: true, data: { imported: 0 } }),
        export: vi.fn().mockResolvedValue({ success: true }),

        // Contact methods
        addContactMethod: vi
          .fn()
          .mockResolvedValue({ success: true, data: uuidv4() }),
        getContactMethods: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
        updateContactMethod: vi.fn().mockResolvedValue({ success: true }),
        removeContactMethod: vi.fn().mockResolvedValue({ success: true }),

        // Contact addresses
        addContactAddress: vi.fn().mockResolvedValue({ success: true }),
        updateContactAddress: vi.fn().mockResolvedValue({ success: true }),
        removeContactAddress: vi.fn().mockResolvedValue({ success: true }),
        getContactAddresses: vi.fn().mockResolvedValue([]),

        // Intelligence operations
        findDuplicates: vi.fn().mockResolvedValue([]),
        getMergePreview: vi.fn().mockResolvedValue({}),
        mergeDuplicate: vi.fn().mockResolvedValue({ success: true }),
      },

      // Other API sections as needed
      analytics: {
        track: vi.fn(),
        identify: vi.fn(),
      },

      settings: {
        get: vi.fn().mockResolvedValue({}),
        set: vi.fn().mockResolvedValue(true),
      },

      // Common invoke method used by many tests
      invoke: vi.fn().mockImplementation((method: string, ...args: any[]) => {
        // Handle common IPC methods
        switch (method) {
          case 'contact:create':
          case 'contact:add':
            return Promise.resolve({ success: true, data: { id: uuidv4() } });
          case 'contact:update':
            return Promise.resolve({ success: true, data: {} });
          case 'contact:delete':
            return Promise.resolve({ success: true });
          case 'contact:getAll':
          case 'contact:search':
            return Promise.resolve([]);
          case 'contact:getById':
            return Promise.resolve(null);
          case 'gmail:getContactDetail':
            return Promise.resolve({ success: true, data: {} });
          case 'gmail:rejectSuggestion':
            return Promise.resolve({ success: true });
          default:
            return Promise.resolve({ success: true, data: null });
        }
      }),
    };
  }

  /**
   * Create contact data with emails array in the format expected by UI components
   */
  static createContactWithEmails(
    emailAddresses: string[],
    options: ContactFactoryOptions = {}
  ): Contact {
    return createModernMockContact({
      ...options,
      emails: emailAddresses.map((email, index) => ({
        email,
        type: 'work' as const,
        is_primary: index === 0,
      })),
    });
  }

  /**
   * Create contact data with phones array in the format expected by UI components
   */
  static createContactWithPhones(
    phoneNumbers: string[],
    options: ContactFactoryOptions = {}
  ): Contact {
    return createModernMockContact({
      ...options,
      phones: phoneNumbers.map((phone, index) => ({
        phone,
        type: 'mobile' as const,
        is_primary: index === 0,
      })),
    });
  }

  /**
   * Create a contact update payload in the format expected by UI update handlers
   */
  static createUpdatePayload(field: string, value: any, contactId: string) {
    const baseUpdate = {
      updated_at: new Date().toISOString(),
    };

    // Handle different field types
    if (field === 'email') {
      return {
        ...baseUpdate,
        emails: [
          {
            email: value,
            type: 'work',
            is_primary: true,
          },
        ],
      };
    }

    if (field === 'phone') {
      return {
        ...baseUpdate,
        phones: [
          {
            phone: value,
            type: 'mobile',
            is_primary: true,
          },
        ],
      };
    }

    // For other fields, just return the field directly
    return {
      ...baseUpdate,
      [field]: value,
    };
  }

  // Preset contacts for common UI testing scenarios
  static Presets = {
    // Contact with single email for table testing
    tableRow: (overrides: ContactFactoryOptions = {}) =>
      ContactPresets.basic({
        first_name: 'John',
        last_name: 'Doe',
        ...overrides,
      }),

    // Contact with multiple methods for detail view testing
    detailed: (overrides: ContactFactoryOptions = {}) =>
      ContactPresets.comprehensive({
        first_name: 'Jane',
        last_name: 'Smith',
        ...overrides,
      }),

    // Contact with minimal data for error state testing
    minimal: (overrides: ContactFactoryOptions = {}) =>
      ContactPresets.minimal({
        first_name: 'Min',
        last_name: 'User',
        ...overrides,
      }),

    // Contact for form testing (service input format)
    formInput: (overrides: ContactFactoryOptions = {}) =>
      ContactUITestHelper.createServiceInput({
        first_name: 'Form',
        last_name: 'Test',
        includeEmails: true,
        includePhones: true,
        ...overrides,
      }),
  };
}

export default ContactUITestHelper;
