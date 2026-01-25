/**
 * Unified Contact Factory - Consolidated test data creation for PersonalFlow
 *
 * This module provides a unified interface for creating contact test data across
 * the PersonalFlow test suite. It consolidates patterns from:
 * - tests/helpers/contactFactory.ts (legacy)
 * - tests/utils/modernContactFactory.ts (modern schema)
 * - tests/helpers/contactTestFactories.ts (workflow testing)
 *
 * PRIMARY PATTERN: Use ContactBuilder for comprehensive, fluent test data creation
 * QUICK FACTORIES: Use factory functions for common one-off test scenarios
 *
 * @example
 * // Use the builder for complex contacts
 * import { ContactBuilder } from './factories';
 * const contact = new ContactBuilder()
 *   .withName('John', 'Doe')
 *   .withEmail('john@example.com')
 *   .withCompany(companyId, 'Engineer')
 *   .build();
 *
 * @example
 * // Use quick factories for simple cases
 * import { createBasicContact, createContactWithEmail } from './factories';
 * const contact = createBasicContact({ first_name: 'Jane' });
 */

import { v4 as uuidv4 } from 'uuid';
import type {
  Contact,
  ContactEmail,
  ContactPhone,
  ContactAddress,
  ContactMeetingId,
  ContactCompany,
} from '../../src/types/database';
import type { CreateEntityOptions } from '../../src/types/kg/entity.types';

// ============================================================================
// RE-EXPORT CONTACTBUILDER (PRIMARY PATTERN)
// ============================================================================

export { ContactBuilder, createTestContact } from '../builders/ContactBuilder';

// ============================================================================
// TYPE DEFINITIONS
// ============================================================================

/**
 * Options for creating contact test data
 */
export interface ContactFactoryOptions {
  // Basic contact info
  id?: string;
  first_name?: string;
  last_name?: string;
  notes?: string;
  last_contacted?: string;

  // Modern schema arrays
  emails?: Partial<ContactEmail>[];
  phones?: Partial<ContactPhone>[];
  addresses?: Partial<ContactAddress>[];
  meetingIds?: Partial<ContactMeetingId>[];
  companies?: Partial<ContactCompany>[];

  // Control flags for auto-generating data
  includeEmails?: boolean;
  includeMultipleEmails?: boolean;
  includePhones?: boolean;
  includeMultiplePhones?: boolean;
  includeAddresses?: boolean;
  includeMeetingIds?: boolean;
  includeCompanies?: boolean;

  // Metadata
  user_id?: string;
  org_id?: string;
  created_at?: string;
  updated_at?: string;
}

/**
 * Frontend/workflow contact input format
 */
export interface ContactInput {
  firstName: string;
  lastName: string;
  emails: Array<{ value: string; isPrimary: boolean; label?: string }>;
  phones: Array<{ value: string; isPrimary: boolean; label?: string }>;
  company?: string;
  jobTitle?: string;
  notes?: string;
}

/**
 * Duplicate contact for deduplication testing
 */
export interface DuplicateContact {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  company?: string;
  jobTitle?: string;
  confidence: number;
  matchReason: string;
  analysisMethod: 'vector' | 'fuzzy' | 'llm' | 'exact';
}

// ============================================================================
// QUICK FACTORY FUNCTIONS - COMMON SCENARIOS
// ============================================================================

/**
 * Create a basic contact with name only (minimal)
 * Uses modern Contact schema
 */
export const createBasicContact = (
  overrides: Partial<Contact> = {}
): Contact => {
  const now = new Date().toISOString();
  return {
    id: uuidv4(),
    first_name: 'John',
    last_name: 'Doe',
    notes: null,
    last_contacted: null,
    created_at: now,
    updated_at: now,
    ...overrides,
  };
};

/**
 * Create a contact with a single email
 * Auto-generates email from name if not provided
 */
export const createContactWithEmail = (
  overrides: Partial<Contact> = {}
): Contact => {
  const contact = createBasicContact(overrides);
  const emailValue =
    overrides.email ||
    `${contact.first_name.toLowerCase()}.${contact.last_name.toLowerCase()}@example.com`;

  return {
    ...contact,
    email: emailValue,
    emails: [
      createContactEmail({
        contact_id: contact.id,
        email: emailValue,
        type: 'work',
        is_primary: true,
      }),
    ],
  };
};

/**
 * Create a contact with a single phone number
 */
export const createContactWithPhone = (
  overrides: Partial<Contact> = {}
): Contact => {
  const contact = createBasicContact(overrides);
  const phoneValue = overrides.phone || '+1-555-0123';

  return {
    ...contact,
    phone: phoneValue,
    phones: [
      createContactPhone({
        contact_id: contact.id,
        phone: phoneValue,
        type: 'mobile',
        is_primary: true,
      }),
    ],
  };
};

/**
 * Create a contact with company association
 */
export const createContactWithCompany = (
  companyId: string,
  companyName: string = 'Test Company',
  jobTitle: string = 'Software Engineer',
  overrides: Partial<Contact> = {}
): Contact => {
  const contact = createBasicContact(overrides);

  return {
    ...contact,
    company: companyName,
    organization: companyName,
    job_title: jobTitle,
    companies: [
      createContactCompany({
        contact_id: contact.id,
        company_id: companyId,
        role: jobTitle,
        is_primary: true,
        company_name: companyName,
      }),
    ],
  };
};

/**
 * Create a fully populated contact with all data types
 */
export const createFullContact = (
  overrides: Partial<Contact> = {}
): Contact => {
  const contact = createBasicContact(overrides);
  const emailValue = `${contact.first_name.toLowerCase()}.${contact.last_name.toLowerCase()}@example.com`;
  const phoneValue = '+1-555-0123';
  const companyId = uuidv4();

  return {
    ...contact,
    email: emailValue,
    phone: phoneValue,
    company: 'Test Company',
    organization: 'Test Company',
    job_title: 'Software Engineer',
    notes: 'Comprehensive test contact with all fields',
    emails: [
      createContactEmail({
        contact_id: contact.id,
        email: emailValue,
        type: 'work',
        is_primary: true,
      }),
      createContactEmail({
        contact_id: contact.id,
        email: `${contact.first_name.toLowerCase()}@personal.com`,
        type: 'personal',
        is_primary: false,
      }),
    ],
    phones: [
      createContactPhone({
        contact_id: contact.id,
        phone: phoneValue,
        type: 'mobile',
        is_primary: true,
      }),
      createContactPhone({
        contact_id: contact.id,
        phone: '+1-555-0124',
        type: 'work',
        is_primary: false,
      }),
    ],
    companies: [
      createContactCompany({
        contact_id: contact.id,
        company_id: companyId,
        role: 'Software Engineer',
        is_primary: true,
        company_name: 'Test Company',
      }),
    ],
    addresses: [
      createContactAddress({
        contact_id: contact.id,
        street: '123 Test Street',
        city: 'Test City',
        state: 'CA',
        postal_code: '12345',
        country: 'USA',
        type: 'work',
        is_primary: true,
      }),
    ],
  };
};

/**
 * Create multiple contacts in bulk
 */
export const createBulkContacts = (
  count: number,
  baseOptions: Partial<Contact> = {}
): Contact[] => {
  return Array.from({ length: count }, (_, index) =>
    createBasicContact({
      first_name: `Contact${index}`,
      last_name: `User${index}`,
      ...baseOptions,
    })
  );
};

// ============================================================================
// SPECIALIZED CONTACT METHODS
// ============================================================================

/**
 * Create a contact email record
 */
export const createContactEmail = (
  options: Partial<ContactEmail> = {}
): ContactEmail => {
  const now = new Date().toISOString();
  return {
    id: uuidv4(),
    contact_id: uuidv4(),
    email: 'test@example.com',
    type: 'work',
    is_primary: true,
    created_at: now,
    ...options,
  };
};

/**
 * Create a contact phone record
 */
export const createContactPhone = (
  options: Partial<ContactPhone> = {}
): ContactPhone => {
  const now = new Date().toISOString();
  return {
    id: uuidv4(),
    contact_id: uuidv4(),
    phone: '+1-555-0123',
    type: 'mobile',
    is_whatsapp: false,
    is_primary: true,
    created_at: now,
    ...options,
  };
};

/**
 * Create a contact address record
 */
export const createContactAddress = (
  options: Partial<ContactAddress> = {}
): ContactAddress => {
  const now = new Date().toISOString();
  return {
    id: uuidv4(),
    contact_id: uuidv4(),
    street: '123 Test Street',
    city: 'Test City',
    state: 'CA',
    postal_code: '12345',
    country: 'USA',
    type: 'work',
    is_primary: true,
    created_at: now,
    ...options,
  };
};

/**
 * Create a contact meeting ID record
 */
export const createContactMeetingId = (
  options: Partial<ContactMeetingId> = {}
): ContactMeetingId => {
  const now = new Date().toISOString();
  return {
    id: uuidv4(),
    contact_id: uuidv4(),
    platform: 'google_meet',
    meeting_id: 'test.meeting@example.com',
    is_primary: true,
    created_at: now,
    ...options,
  };
};

/**
 * Create a contact-company relationship record
 */
export const createContactCompany = (
  options: Partial<ContactCompany> = {}
): ContactCompany => {
  const now = new Date().toISOString();
  return {
    id: uuidv4(),
    contact_id: uuidv4(),
    company_id: uuidv4(),
    role: 'Software Engineer',
    start_date: null,
    end_date: null,
    is_primary: true,
    created_at: now,
    company_name: 'Test Company',
    company_website: 'https://testcompany.com',
    ...options,
  };
};

// ============================================================================
// FRONTEND/WORKFLOW FACTORIES
// ============================================================================

/**
 * Create contact input for frontend workflows
 * Uses camelCase as per frontend conventions
 */
export const createContactInput = (
  overrides?: Partial<ContactInput>
): ContactInput => ({
  firstName: 'John',
  lastName: 'Doe',
  emails: [{ value: 'john.doe@example.com', isPrimary: true, label: 'work' }],
  phones: [{ value: '+15551234567', isPrimary: true, label: 'mobile' }],
  company: 'Acme Corp',
  jobTitle: 'Engineer',
  notes: '',
  ...overrides,
});

/**
 * Create a duplicate contact for deduplication testing
 */
export const createDuplicateContact = (
  confidence: number,
  overrides?: Partial<DuplicateContact>
): DuplicateContact => ({
  id: uuidv4(),
  firstName: 'John',
  lastName: 'Doe',
  email: 'john.doe@example.com',
  phone: '+15551234567',
  company: 'Acme Corp',
  jobTitle: 'Engineer',
  confidence,
  matchReason:
    confidence >= 95
      ? 'exact_match'
      : confidence >= 70
        ? 'email_match'
        : 'name_similarity',
  analysisMethod:
    confidence >= 95 ? 'exact' : confidence >= 70 ? 'vector' : 'fuzzy',
  ...overrides,
});

// ============================================================================
// EDGE CASE AND TESTING SCENARIOS
// ============================================================================

/**
 * Create contacts with special name variations
 */
export const SpecialNameContacts = {
  unicode: {
    spanish: (): ContactInput =>
      createContactInput({
        firstName: 'José',
        lastName: 'García',
        emails: [{ value: 'jose@example.com', isPrimary: true }],
      }),
    chinese: (): ContactInput =>
      createContactInput({
        firstName: '李',
        lastName: '明',
        emails: [{ value: 'liming@example.com', isPrimary: true }],
      }),
    arabic: (): ContactInput =>
      createContactInput({
        firstName: 'محمد',
        lastName: 'أحمد',
        emails: [{ value: 'mohamed@example.com', isPrimary: true }],
      }),
    mixed: (): ContactInput =>
      createContactInput({
        firstName: 'José',
        lastName: '李明-García',
        emails: [{ value: 'jose.li@example.com', isPrimary: true }],
      }),
  },

  special: {
    apostrophe: (): ContactInput =>
      createContactInput({
        firstName: "O'Brien",
        lastName: "D'Angelo",
      }),
    hyphen: (): ContactInput =>
      createContactInput({
        firstName: 'Mary-Jane',
        lastName: 'Smith-Jones',
      }),
    space: (): ContactInput =>
      createContactInput({
        firstName: 'Jean Claude',
        lastName: 'Van Damme',
      }),
  },
};

/**
 * Create contacts with email variations
 */
export const EmailVariationContacts = {
  withDots: (): ContactInput =>
    createContactInput({
      emails: [{ value: 'john.doe@example.com', isPrimary: true }],
    }),
  withPlus: (): ContactInput =>
    createContactInput({
      emails: [{ value: 'john.doe+work@example.com', isPrimary: true }],
    }),
  withSubdomain: (): ContactInput =>
    createContactInput({
      emails: [{ value: 'john.doe@mail.example.com', isPrimary: true }],
    }),
  multiple: (): ContactInput =>
    createContactInput({
      emails: [
        { value: 'john.doe@work.com', isPrimary: true, label: 'work' },
        { value: 'john.doe@personal.com', isPrimary: false, label: 'personal' },
        { value: 'jdoe@example.com', isPrimary: false, label: 'other' },
      ],
    }),
};

/**
 * Create contacts with international phone formats
 */
export const InternationalPhoneContacts = {
  us: (): ContactInput =>
    createContactInput({
      phones: [{ value: '+15551234567', isPrimary: true }],
    }),
  uk: (): ContactInput =>
    createContactInput({
      phones: [{ value: '+442012345678', isPrimary: true }],
    }),
  japan: (): ContactInput =>
    createContactInput({
      phones: [{ value: '+81312345678', isPrimary: true }],
    }),
  brazil: (): ContactInput =>
    createContactInput({
      phones: [{ value: '+5511987654321', isPrimary: true }],
    }),
};

/**
 * Security testing payloads
 */
export const SecurityTestContacts = {
  xss: {
    script: (): Partial<ContactInput> => ({
      firstName: '<script>alert("XSS")</script>',
      lastName: '<img src=x onerror=alert(1)>',
      notes: '<svg/onload=alert(1)>',
    }),
  },

  sql: {
    dropTable: (): Partial<ContactInput> => ({
      firstName: "'; DROP TABLE entities; --",
      lastName: "' UNION SELECT * FROM entities--",
      company: "admin'--",
    }),
  },

  pathTraversal: {
    unix: (): Partial<ContactInput> => ({
      firstName: '../../../etc/passwd',
      lastName: '..\\..\\..\\windows\\system32\\config\\sam',
    }),
  },

  boundary: {
    veryLong: (): ContactInput =>
      createContactInput({
        firstName: 'A'.repeat(255),
        lastName: 'B'.repeat(255),
        notes: 'C'.repeat(10000),
        company: 'D'.repeat(500),
      }),
  },
};

// ============================================================================
// PRESET FACTORY COLLECTIONS
// ============================================================================

/**
 * Common preset contact scenarios
 */
export const ContactPresets = {
  /** Minimal contact - name only */
  minimal: (overrides?: Partial<Contact>) => createBasicContact(overrides),

  /** Basic contact with single email */
  basic: (overrides?: Partial<Contact>) => createContactWithEmail(overrides),

  /** Contact with email and phone */
  withPhone: (overrides?: Partial<Contact>) => {
    const contact = createContactWithEmail(overrides);
    const phone = createContactPhone({ contact_id: contact.id });
    return {
      ...contact,
      phone: phone.phone,
      phones: [phone],
    };
  },

  /** Full contact with all data types */
  comprehensive: (overrides?: Partial<Contact>) => createFullContact(overrides),

  /** Contact with multiple emails and phones */
  multiContact: (overrides?: Partial<Contact>) => {
    const contact = createBasicContact(overrides);
    return {
      ...contact,
      emails: [
        createContactEmail({
          contact_id: contact.id,
          email: 'work@example.com',
          type: 'work',
          is_primary: true,
        }),
        createContactEmail({
          contact_id: contact.id,
          email: 'personal@example.com',
          type: 'personal',
          is_primary: false,
        }),
      ],
      phones: [
        createContactPhone({
          contact_id: contact.id,
          phone: '+1-555-0001',
          type: 'mobile',
          is_primary: true,
        }),
        createContactPhone({
          contact_id: contact.id,
          phone: '+1-555-0002',
          type: 'work',
          is_primary: false,
        }),
      ],
    };
  },
};

// ============================================================================
// DEDUPLICATION TEST DATA
// ============================================================================

/**
 * Create a batch of contacts for deduplication testing
 */
export const createContactBatch = (count: number): ContactInput[] => {
  return Array.from({ length: count }, (_, i) =>
    createContactInput({
      firstName: `User${i}`,
      lastName: `Test${i}`,
      emails: [{ value: `user${i}@example.com`, isPrimary: true }],
    })
  );
};

/**
 * Create a deduplication result object
 */
export const createDeduplicationResult = (
  hasDuplicates: boolean,
  confidence: number,
  duplicates: DuplicateContact[] = []
) => ({
  hasDuplicates,
  confidence,
  possibleDuplicates: duplicates,
  reasoning: hasDuplicates
    ? 'Potential duplicate detected based on email match'
    : 'No duplicates found',
  analysisDetails: {
    emailMatches: duplicates.length,
    nameMatches: duplicates.filter((d) => d.confidence >= 70).length,
    phoneMatches: duplicates.filter((d) => d.phone).length,
    overallScore: confidence,
  },
});

// ============================================================================
// BACKWARD COMPATIBILITY WRAPPERS (for legacy test code)
// ============================================================================

/**
 * Create contact with Unicode name (backward compatible wrapper)
 * @deprecated Use SpecialNameContacts.unicode[type]() instead
 */
export const createUnicodeContact = (
  nameType: 'spanish' | 'chinese' | 'arabic' | 'mixed'
): ContactInput => {
  return SpecialNameContacts.unicode[nameType]();
};

/**
 * Create contact with special characters (backward compatible wrapper)
 * @deprecated Use SpecialNameContacts.special[variation]() instead
 */
export const createSpecialCharContact = (
  variation: 'apostrophe' | 'hyphen' | 'space'
): ContactInput => {
  return SpecialNameContacts.special[variation]();
};

/**
 * Create contact with email variations (backward compatible wrapper)
 * @deprecated Use EmailVariationContacts[variation]() instead
 */
export const createEmailVariationContact = (
  variation: 'dots' | 'plus' | 'subdomain'
): ContactInput => {
  const mapping = {
    dots: EmailVariationContacts.withDots,
    plus: EmailVariationContacts.withPlus,
    subdomain: EmailVariationContacts.withSubdomain,
  };
  return mapping[variation]();
};

/**
 * Create contact with multiple contact methods (backward compatible wrapper)
 * @deprecated Use EmailVariationContacts.multiple() instead
 */
export const createMultiContactMethodContact = (): ContactInput => {
  return EmailVariationContacts.multiple();
};

/**
 * Create minimal contact (backward compatible wrapper)
 * @deprecated Use ContactPresets.minimal() or createBasicContact() instead
 */
export const createMinimalContact = (): ContactInput => ({
  firstName: 'Jane',
  lastName: 'Smith',
  emails: [],
  phones: [],
});

/**
 * Create invalid contact for error testing
 */
export const createInvalidContact = (
  errorType: 'empty-name' | 'invalid-email' | 'invalid-phone'
): Partial<ContactInput> => {
  switch (errorType) {
    case 'empty-name':
      return { firstName: '', lastName: '', emails: [], phones: [] };
    case 'invalid-email':
      return createContactInput({
        emails: [{ value: 'not-an-email', isPrimary: true }],
      });
    case 'invalid-phone':
      return createContactInput({
        phones: [{ value: 'abc123', isPrimary: true }],
      });
    default:
      return {};
  }
};

/**
 * Create contact with international phone (backward compatible wrapper)
 * @deprecated Use InternationalPhoneContacts[country]() instead
 */
export const createInternationalPhoneContact = (
  country: 'us' | 'uk' | 'japan' | 'brazil'
): ContactInput => {
  return InternationalPhoneContacts[country]();
};

/**
 * Create contact with name variations (for nickname testing)
 */
export const createNameVariationContact = (
  variation: 'bob-robert' | 'liz-elizabeth' | 'jim-james'
): ContactInput => {
  const names = {
    'bob-robert': { firstName: 'Bob', lastName: 'Johnson' },
    'liz-elizabeth': { firstName: 'Liz', lastName: 'Taylor' },
    'jim-james': { firstName: 'Jim', lastName: 'Morrison' },
  };
  return createContactInput(names[variation]);
};

/**
 * Create contact with company name variations
 */
export const createCompanyVariationContact = (
  variation: 'acronym' | 'full' | 'informal'
): ContactInput => {
  const companies = {
    acronym: 'IBM',
    full: 'International Business Machines',
    informal: 'IBM Corp',
  };
  return createContactInput({ company: companies[variation] });
};

/**
 * Create malicious contact for security testing (backward compatible wrapper)
 * @deprecated Use SecurityTestContacts[attackType][subType]() instead
 */
export const createMaliciousContact = (
  attackType: 'xss' | 'sql' | 'path-traversal'
): Partial<ContactInput> => {
  switch (attackType) {
    case 'xss':
      return SecurityTestContacts.xss.script();
    case 'sql':
      return SecurityTestContacts.sql.dropTable();
    case 'path-traversal':
      return SecurityTestContacts.pathTraversal.unix();
    default:
      return {};
  }
};

/**
 * Create contact with very long fields (backward compatible wrapper)
 * @deprecated Use SecurityTestContacts.boundary.veryLong() instead
 */
export const createLongContact = (): ContactInput => {
  return SecurityTestContacts.boundary.veryLong();
};
