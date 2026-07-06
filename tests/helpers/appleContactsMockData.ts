/**
 * Apple Contacts Test Data Generators
 *
 * Provides realistic mock data for testing Apple Contacts integration
 * including edge cases and performance test scenarios
 */

import { MacContactRecord } from '../../src/plugins/apple-contacts/native/MacContactsBridge';
import { Contact } from '../../src/types';

export interface MockAppleContactsOptions {
  count?: number;
  includeEmptyFields?: boolean;
  includeDuplicates?: boolean;
  includeInvalidData?: boolean;
  groupId?: string;
}

/**
 * Generate realistic Apple Contact test data
 */
export class AppleContactsMockData {
  private static readonly FIRST_NAMES = [
    'John',
    'Jane',
    'Michael',
    'Sarah',
    'David',
    'Emily',
    'Robert',
    'Lisa',
    'James',
    'Mary',
    'William',
    'Patricia',
    'Richard',
    'Jennifer',
    'Thomas',
    'Elizabeth',
    'Charles',
    'Linda',
    'Christopher',
    'Barbara',
  ];

  private static readonly LAST_NAMES = [
    'Smith',
    'Johnson',
    'Williams',
    'Brown',
    'Jones',
    'Garcia',
    'Miller',
    'Davis',
    'Rodriguez',
    'Martinez',
    'Hernandez',
    'Lopez',
    'Gonzalez',
    'Wilson',
    'Anderson',
    'Thomas',
    'Taylor',
    'Moore',
    'Jackson',
    'Martin',
  ];

  private static readonly COMPANIES = [
    'Apple Inc.',
    'Google LLC',
    'Microsoft Corporation',
    'Amazon.com Inc.',
    'Meta Platforms Inc.',
    'Tesla Inc.',
    'Netflix Inc.',
    'Uber Technologies',
    'Airbnb Inc.',
    'Zoom Video Communications',
    'Slack Technologies',
    'Shopify Inc.',
    'Square Inc.',
    'Stripe Inc.',
    'Palantir Technologies',
  ];

  private static readonly JOB_TITLES = [
    'Software Engineer',
    'Product Manager',
    'Designer',
    'Data Scientist',
    'Marketing Manager',
    'Sales Representative',
    'CEO',
    'CTO',
    'VP Engineering',
    'Senior Developer',
    'UX Designer',
    'DevOps Engineer',
    'Business Analyst',
  ];

  private static readonly DOMAINS = [
    'gmail.com',
    'apple.com',
    'google.com',
    'microsoft.com',
    'amazon.com',
    'meta.com',
    'tesla.com',
    'netflix.com',
    'uber.com',
    'airbnb.com',
  ];

  /**
   * Generate a single realistic Apple Contact
   */
  static generateAppleContact(
    options: {
      id?: string;
      includeEmptyFields?: boolean;
      includeAllMethods?: boolean;
    } = {}
  ): MacContactRecord {
    const firstName = this.randomChoice(this.FIRST_NAMES);
    const lastName = this.randomChoice(this.LAST_NAMES);
    const company = options.includeEmptyFields
      ? Math.random() > 0.3
        ? this.randomChoice(this.COMPANIES)
        : undefined
      : this.randomChoice(this.COMPANIES);

    const contact: MacContactRecord = {
      id:
        options.id ||
        `apple_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      first_name: firstName,
      last_name: lastName,
      organization: company,
      job_title: options.includeEmptyFields
        ? Math.random() > 0.4
          ? this.randomChoice(this.JOB_TITLES)
          : undefined
        : this.randomChoice(this.JOB_TITLES),
      methods: [],
    };

    // Generate contact methods
    const methods = [];

    // Primary email (always included unless empty fields test)
    if (!options.includeEmptyFields || Math.random() > 0.1) {
      methods.push({
        method_type: 'email' as const,
        value: `${firstName.toLowerCase()}.${lastName.toLowerCase()}@${this.randomChoice(this.DOMAINS)}`,
        is_primary: true,
      });
    }

    // Secondary email (sometimes)
    if (options.includeAllMethods || Math.random() > 0.7) {
      methods.push({
        method_type: 'email' as const,
        value: `${firstName.toLowerCase()}${Math.floor(Math.random() * 100)}@${this.randomChoice(this.DOMAINS)}`,
        is_primary: false,
      });
    }

    // Primary phone (usually included)
    if (!options.includeEmptyFields || Math.random() > 0.2) {
      methods.push({
        method_type: 'phone' as const,
        subtype: 'mobile',
        value: this.generatePhoneNumber(),
        is_primary: true,
      });
    }

    // Work phone (sometimes)
    if (options.includeAllMethods || Math.random() > 0.6) {
      methods.push({
        method_type: 'phone' as const,
        subtype: 'work',
        value: this.generatePhoneNumber(),
        is_primary: false,
      });
    }

    // Address (sometimes)
    if (options.includeAllMethods || Math.random() > 0.5) {
      methods.push({
        method_type: 'address' as const,
        subtype: 'home',
        value: this.generateAddress(),
        is_primary: true,
      });
    }

    contact.methods = methods;
    return contact;
  }

  /**
   * Generate a batch of Apple Contacts for bulk testing
   */
  static generateAppleContactsBatch(
    options: MockAppleContactsOptions = {}
  ): MacContactRecord[] {
    const count = options.count || 10;
    const contacts: MacContactRecord[] = [];

    for (let i = 0; i < count; i++) {
      const contact = this.generateAppleContact({
        includeEmptyFields: options.includeEmptyFields,
        includeAllMethods: i < 3, // First few contacts have all methods for testing
      });

      contacts.push(contact);
    }

    // Add duplicates if requested
    if (options.includeDuplicates && contacts.length > 0) {
      const duplicate = { ...contacts[0] };
      duplicate.id = `apple_duplicate_${Date.now()}`;
      // Slight variation to test deduplication
      duplicate.first_name = duplicate.first_name?.toUpperCase();
      contacts.push(duplicate);
    }

    // Add invalid data if requested
    if (options.includeInvalidData) {
      contacts.push({
        id: 'invalid_contact',
        first_name: '',
        last_name: '',
        methods: [],
      });
    }

    return contacts;
  }

  /**
   * Generate large dataset for performance testing
   */
  static generateLargeContactsDataset(size: number = 100): MacContactRecord[] {
    const contacts: MacContactRecord[] = [];

    for (let i = 0; i < size; i++) {
      contacts.push(
        this.generateAppleContact({
          id: `performance_test_${i}`,
          includeEmptyFields: i % 10 === 0, // 10% have empty fields
          includeAllMethods: i % 5 === 0, // 20% have all methods
        })
      );
    }

    return contacts;
  }

  /**
   * Generate contacts that match PersonalFlow contacts for sync testing
   */
  static generateMatchingContacts(
    personalFlowContacts: Contact[]
  ): MacContactRecord[] {
    return personalFlowContacts.map((contact) => ({
      id: `apple_${contact.id}`,
      first_name: contact.first_name,
      last_name: contact.last_name,
      organization: contact.company,
      job_title: contact.job_title,
      methods: [
        ...(contact.email
          ? [
              {
                method_type: 'email' as const,
                value: contact.email,
                is_primary: true,
              },
            ]
          : []),
        ...(contact.phone
          ? [
              {
                method_type: 'phone' as const,
                value: contact.phone,
                is_primary: true,
              },
            ]
          : []),
      ],
    }));
  }

  /**
   * Generate sync conflict scenarios
   */
  static generateConflictScenarios(): {
    personalFlowContact: Partial<Contact>;
    appleContact: MacContactRecord;
    conflictType: string;
  }[] {
    return [
      {
        personalFlowContact: {
          id: 1,
          first_name: 'John',
          last_name: 'Smith',
          email: 'john.smith@company.com',
          company: 'Tech Corp',
          job_title: 'Senior Engineer',
        },
        appleContact: {
          id: 'apple_conflict_1',
          first_name: 'John',
          last_name: 'Smith',
          organization: 'Tech Corp Inc.', // Different company name
          job_title: 'Lead Engineer', // Different title
          methods: [
            {
              method_type: 'email',
              value: 'john.smith@techcorp.com', // Different email
              is_primary: true,
            },
          ],
        },
        conflictType: 'field_mismatch',
      },
      {
        personalFlowContact: {
          id: 2,
          first_name: 'Jane',
          last_name: 'Doe',
          email: 'jane.doe@company.com',
          updated_at: new Date('2024-01-15'),
        },
        appleContact: {
          id: 'apple_conflict_2',
          first_name: 'Jane',
          last_name: 'Doe',
          methods: [
            {
              method_type: 'email',
              value: 'jane.doe@newcompany.com',
              is_primary: true,
            },
          ],
        },
        conflictType: 'newer_remote',
      },
    ];
  }

  /**
   * Mock Apple Contacts Bridge responses
   */
  static mockBridgeResponses() {
    return {
      status: {
        platform: 'darwin' as NodeJS.Platform,
        supported: true,
        authorized: true,
        connected: true,
      },
      statusUnauthorized: {
        platform: 'darwin' as NodeJS.Platform,
        supported: true,
        authorized: false,
        connected: false,
      },
      bulkImportResponse: (contacts: MacContactRecord[]) => ({
        contacts,
        total: contacts.length,
        hasMore: false,
      }),
      bulkExportResponse: (count: number) => ({
        success: true,
        exported: count,
        failed: 0,
        errors: [],
      }),
      groups: [
        { id: 'group_1', name: 'Work', count: 25 },
        { id: 'group_2', name: 'Personal', count: 50 },
        { id: 'group_3', name: 'Family', count: 15 },
      ],
      changes: {
        contacts: [],
        deletes: [],
        nextToken: 'next_token_123',
      },
    };
  }

  /**
   * Helper methods
   */
  private static randomChoice<T>(array: T[]): T {
    return array[Math.floor(Math.random() * array.length)];
  }

  private static generatePhoneNumber(): string {
    const areaCode = Math.floor(Math.random() * 900) + 100;
    const exchange = Math.floor(Math.random() * 900) + 100;
    const number = Math.floor(Math.random() * 9000) + 1000;
    return `+1-${areaCode}-${exchange}-${number}`;
  }

  private static generateAddress(): string {
    const streets = [
      'Main St',
      'Oak Ave',
      'First St',
      'Second Ave',
      'Park Blvd',
    ];
    const cities = [
      'San Francisco',
      'New York',
      'Los Angeles',
      'Chicago',
      'Boston',
    ];
    const states = ['CA', 'NY', 'IL', 'MA', 'TX'];

    const streetNum = Math.floor(Math.random() * 9999) + 1;
    const street = this.randomChoice(streets);
    const city = this.randomChoice(cities);
    const state = this.randomChoice(states);
    const zip = Math.floor(Math.random() * 90000) + 10000;

    return `${streetNum} ${street}, ${city}, ${state} ${zip}`;
  }
}

/**
 * Test data presets for common scenarios
 */
export const AppleContactsTestPresets = {
  // Permission testing
  validUser: () =>
    AppleContactsMockData.generateAppleContact({ id: 'test_valid_user' }),

  // Deduplication testing
  duplicateContacts: () => {
    const base = AppleContactsMockData.generateAppleContact({
      id: 'base_contact',
    });
    const duplicate = { ...base, id: 'duplicate_contact' };
    duplicate.first_name = duplicate.first_name?.toLowerCase(); // Case variation
    return [base, duplicate];
  },

  // Performance testing
  largeDataset: (size: number = 100) =>
    AppleContactsMockData.generateLargeContactsDataset(size),

  // Error testing
  invalidContacts: () => [
    { id: 'empty_contact', methods: [] } as MacContactRecord,
    { id: 'malformed_contact', first_name: null, methods: undefined } as any,
  ],

  // Sync testing
  conflictScenarios: () => AppleContactsMockData.generateConflictScenarios(),
};
