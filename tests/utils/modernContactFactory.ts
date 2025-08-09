import { v4 as uuidv4 } from 'uuid';
import type {
  Contact,
  ContactEmail,
  ContactPhone,
  ContactAddress,
  ContactMethod,
  ContactMeetingId,
  ContactCompany,
} from '../../src/types/database';

/**
 * Modern Contact Factory - Mock data factory for modern schema only
 * 
 * This factory generates contacts using only the modern schema with 
 * separate arrays for emails, phones, addresses, etc.
 */

// Factory options for controlling what data is generated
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

// Contact method factory options for creating standalone contact methods
export interface ContactMethodFactoryOptions {
  id?: string;
  contact_id?: string;
  method_type?: 'email' | 'phone' | 'meeting' | 'address' | 'social';
  subtype?: string;
  value?: string;
  is_primary?: boolean;
  metadata?: any;
  created_at?: string;
  updated_at?: string;
}

/**
 * Create a mock contact with modern schema only
 */
export const createModernMockContact = (options: ContactFactoryOptions = {}): Contact => {
  const now = new Date().toISOString();
  const id = options.id || uuidv4();
  
  // Base contact data - only core fields
  const contact: Contact = {
    id,
    first_name: options.first_name || 'John',
    last_name: options.last_name || 'Doe',
    notes: options.notes || null,
    last_contacted: options.last_contacted || null,
    created_at: options.created_at || now,
    updated_at: options.updated_at || now,
  };

  // Handle emails
  if (options.emails && options.emails.length > 0) {
    contact.emails = options.emails.map((emailData, index) => createMockContactEmail({
      contact_id: id,
      email: emailData.email || `test${index}@example.com`,
      type: emailData.type || 'work',
      is_primary: emailData.is_primary ?? index === 0,
      ...emailData,
    }));
  } else if (options.includeEmails || options.includeMultipleEmails) {
    if (options.includeMultipleEmails) {
      // Generate multiple emails
      contact.emails = [
        createMockContactEmail({
          contact_id: id,
          email: `${contact.first_name.toLowerCase()}.${contact.last_name.toLowerCase()}@work.com`,
          type: 'work',
          is_primary: true,
        }),
        createMockContactEmail({
          contact_id: id,
          email: `${contact.first_name.toLowerCase()}${contact.last_name.toLowerCase()}@personal.com`,
          type: 'personal',
          is_primary: false,
        }),
      ];
    } else {
      // Generate single email
      contact.emails = [
        createMockContactEmail({
          contact_id: id,
          email: `${contact.first_name.toLowerCase()}.${contact.last_name.toLowerCase()}@example.com`,
          type: 'work',
          is_primary: true,
        }),
      ];
    }
  }

  // Handle phones
  if (options.phones && options.phones.length > 0) {
    contact.phones = options.phones.map((phoneData, index) => createMockContactPhone({
      contact_id: id,
      phone: phoneData.phone || `+1-555-000${index}`,
      type: phoneData.type || 'mobile',
      is_primary: phoneData.is_primary ?? index === 0,
      ...phoneData,
    }));
  } else if (options.includePhones || options.includeMultiplePhones) {
    if (options.includeMultiplePhones) {
      // Generate multiple phones
      contact.phones = [
        createMockContactPhone({
          contact_id: id,
          phone: '+1-555-0001',
          type: 'mobile',
          is_primary: true,
        }),
        createMockContactPhone({
          contact_id: id,
          phone: '+1-555-0002',
          type: 'work',
          is_primary: false,
        }),
      ];
    } else {
      // Generate single phone
      contact.phones = [
        createMockContactPhone({
          contact_id: id,
          phone: '+1-555-0123',
          type: 'mobile',
          is_primary: true,
        }),
      ];
    }
  }

  // Handle addresses
  if (options.addresses && options.addresses.length > 0) {
    contact.addresses = options.addresses.map((addressData, index) => createMockContactAddress({
      contact_id: id,
      is_primary: addressData.is_primary ?? index === 0,
      ...addressData,
    }));
  } else if (options.includeAddresses) {
    contact.addresses = [createMockContactAddress({ contact_id: id })];
  }

  // Handle meeting IDs
  if (options.meetingIds && options.meetingIds.length > 0) {
    contact.meetingIds = options.meetingIds.map((meetingData, index) => createMockContactMeetingId({
      contact_id: id,
      is_primary: meetingData.is_primary ?? index === 0,
      ...meetingData,
    }));
  } else if (options.includeMeetingIds) {
    contact.meetingIds = [
      createMockContactMeetingId({
        contact_id: id,
        platform: 'google_meet',
        meeting_id: `${contact.first_name.toLowerCase()}.${contact.last_name.toLowerCase()}@company.com`,
      })
    ];
  }

  // Handle companies
  if (options.companies && options.companies.length > 0) {
    contact.companies = options.companies.map((companyData, index) => createMockContactCompany({
      contact_id: id,
      is_primary: companyData.is_primary ?? index === 0,
      ...companyData,
    }));
  } else if (options.includeCompanies) {
    contact.companies = [createMockContactCompany({
      contact_id: id,
      company_name: 'Test Company',
      role: 'Software Engineer',
    })];
  }

  // Legacy compatibility fields are populated from modern arrays when they exist
  if (contact.emails && contact.emails.length > 0) {
    contact.email = contact.emails.find(e => e.is_primary)?.email || contact.emails[0].email;
  }
  if (contact.phones && contact.phones.length > 0) {
    contact.phone = contact.phones.find(p => p.is_primary)?.phone || contact.phones[0].phone;
  }
  if (contact.companies && contact.companies.length > 0) {
    const primaryCompany = contact.companies.find(c => c.is_primary) || contact.companies[0];
    contact.company = primaryCompany.company_name;
    contact.organization = primaryCompany.company_name;
    contact.job_title = primaryCompany.role;
  }

  return contact;
};

/**
 * Create a mock contact email
 */
export const createMockContactEmail = (options: Partial<ContactEmail> = {}): ContactEmail => {
  const now = new Date().toISOString();
  return {
    id: options.id || uuidv4(),
    contact_id: options.contact_id || uuidv4(),
    email: options.email || 'test@example.com',
    type: options.type || 'work',
    is_primary: options.is_primary ?? true,
    created_at: options.created_at || now,
  };
};

/**
 * Create a mock contact phone
 */
export const createMockContactPhone = (options: Partial<ContactPhone> = {}): ContactPhone => {
  const now = new Date().toISOString();
  return {
    id: options.id || uuidv4(),
    contact_id: options.contact_id || uuidv4(),
    phone: options.phone || '+1-555-0123',
    type: options.type || 'mobile',
    is_whatsapp: options.is_whatsapp ?? false,
    is_primary: options.is_primary ?? true,
    created_at: options.created_at || now,
  };
};

/**
 * Create a mock contact address
 */
export const createMockContactAddress = (options: Partial<ContactAddress> = {}): ContactAddress => {
  const now = new Date().toISOString();
  return {
    id: options.id || uuidv4(),
    contact_id: options.contact_id || uuidv4(),
    street: options.street || '123 Test Street',
    city: options.city || 'Test City',
    state: options.state || 'CA',
    postal_code: options.postal_code || '12345',
    country: options.country || 'USA',
    type: options.type || 'work',
    is_primary: options.is_primary ?? true,
    created_at: options.created_at || now,
  };
};

/**
 * Create a mock contact meeting ID
 */
export const createMockContactMeetingId = (options: Partial<ContactMeetingId> = {}): ContactMeetingId => {
  const now = new Date().toISOString();
  return {
    id: options.id || uuidv4(),
    contact_id: options.contact_id || uuidv4(),
    platform: options.platform || 'google_meet',
    meeting_id: options.meeting_id || 'test.meeting@example.com',
    is_primary: options.is_primary ?? true,
    created_at: options.created_at || now,
  };
};

/**
 * Create a mock contact company relationship
 */
export const createMockContactCompany = (options: Partial<ContactCompany> = {}): ContactCompany => {
  const now = new Date().toISOString();
  return {
    id: options.id || uuidv4(),
    contact_id: options.contact_id || uuidv4(),
    company_id: options.company_id || uuidv4(),
    role: options.role || 'Software Engineer',
    start_date: options.start_date || null,
    end_date: options.end_date || null,
    is_primary: options.is_primary ?? true,
    created_at: options.created_at || now,
    // Populated fields
    company_name: options.company_name || 'Test Company',
    company_website: options.company_website || 'https://testcompany.com',
  };
};

/**
 * Create a mock contact method (generic)
 */
export const createMockContactMethod = (options: ContactMethodFactoryOptions = {}): ContactMethod => {
  const now = new Date().toISOString();
  return {
    id: options.id || uuidv4(),
    contact_id: options.contact_id || uuidv4(),
    method_type: options.method_type || 'email',
    subtype: options.subtype || 'work',
    value: options.value || 'test@example.com',
    is_primary: options.is_primary ?? true,
    metadata: options.metadata || null,
    created_at: options.created_at || now,
    updated_at: options.updated_at || now,
  };
};

/**
 * Create input data for ContactService.create() - modern format with arrays
 */
export const createContactServiceInput = (options: ContactFactoryOptions = {}) => {
  const baseInput = {
    first_name: options.first_name || 'John',
    last_name: options.last_name || 'Doe',
    notes: options.notes,
    user_id: options.user_id || 'test-user-123',
  };

  // Always use modern format with arrays
  const result: any = { ...baseInput };

  // Handle emails - ContactService expects 'value' field
  if (options.emails && options.emails.length > 0) {
    result.emails = options.emails.map(e => ({
      value: e.email,
      label: e.type || 'work',
      isPrimary: e.is_primary ?? true,
    }));
  } else if (options.includeEmails || options.includeMultipleEmails) {
    if (options.includeMultipleEmails) {
      result.emails = [
        {
          value: `${baseInput.first_name.toLowerCase()}.${baseInput.last_name.toLowerCase()}@work.com`,
          label: 'work',
          isPrimary: true,
        },
        {
          value: `${baseInput.first_name.toLowerCase()}${baseInput.last_name.toLowerCase()}@personal.com`,
          label: 'personal',
          isPrimary: false,
        },
      ];
    } else {
      result.emails = [
        {
          value: `${baseInput.first_name.toLowerCase()}.${baseInput.last_name.toLowerCase()}@example.com`,
          label: 'work',
          isPrimary: true,
        },
      ];
    }
  }

  // Handle phones - ContactService expects 'value' field
  if (options.phones && options.phones.length > 0) {
    result.phones = options.phones.map(p => ({
      value: p.phone,
      label: p.type || 'mobile',
      isPrimary: p.is_primary ?? true,
    }));
  } else if (options.includePhones || options.includeMultiplePhones) {
    if (options.includeMultiplePhones) {
      result.phones = [
        {
          value: '+1-555-0001',
          label: 'mobile',
          isPrimary: true,
        },
        {
          value: '+1-555-0002',
          label: 'work',
          isPrimary: false,
        },
      ];
    } else {
      result.phones = [
        {
          value: '+1-555-0123',
          label: 'mobile',
          isPrimary: true,
        },
      ];
    }
  }

  return result;
};

/**
 * Create bulk contacts for testing
 */
export const createBulkModernContacts = (
  count: number, 
  baseOptions: ContactFactoryOptions = {}
): Contact[] => {
  return Array.from({ length: count }, (_, index) => 
    createModernMockContact({
      first_name: `Contact${index}`,
      last_name: `User${index}`,
      email: `contact${index}@example.com`,
      ...baseOptions,
    })
  );
};

/**
 * Create bulk ContactService input data
 */
export const createBulkContactServiceInputs = (
  count: number,
  baseOptions: ContactFactoryOptions = {}
) => {
  return Array.from({ length: count }, (_, index) =>
    createContactServiceInput({
      first_name: `Contact${index}`,
      last_name: `User${index}`,
      email: `contact${index}@example.com`,
      ...baseOptions,
    })
  );
};

/**
 * Preset factory functions for common test scenarios
 */
export const ContactPresets = {
  // Basic contact with single email/phone
  basic: (overrides: ContactFactoryOptions = {}) =>
    createModernMockContact({
      includeEmails: true,
      includePhones: true,
      ...overrides,
    }),

  // Contact with multiple emails and phones
  multiContact: (overrides: ContactFactoryOptions = {}) =>
    createModernMockContact({
      includeMultipleEmails: true,
      includeMultiplePhones: true,
      ...overrides,
    }),

  // Full contact with all data types
  comprehensive: (overrides: ContactFactoryOptions = {}) =>
    createModernMockContact({
      includeMultipleEmails: true,
      includeMultiplePhones: true,
      includeAddresses: true,
      includeMeetingIds: true,
      includeCompanies: true,
      ...overrides,
    }),

  // Minimal contact (name only)
  minimal: (overrides: ContactFactoryOptions = {}) =>
    createModernMockContact({
      first_name: overrides.first_name || 'Min',
      last_name: overrides.last_name || 'Test',
      // No arrays - just basic info
      ...overrides,
    }),

  // Contact for service input (modern format with arrays)
  forServiceInput: (overrides: ContactFactoryOptions = {}) =>
    createContactServiceInput({
      includeEmails: true,
      includePhones: true,
      ...overrides,
    }),
};

export default {
  createModernMockContact,
  createMockContactEmail,
  createMockContactPhone,
  createMockContactAddress,
  createMockContactMeetingId,
  createMockContactCompany,
  createMockContactMethod,
  createContactServiceInput,
  createBulkModernContacts,
  createBulkContactServiceInputs,
  ContactPresets,
};