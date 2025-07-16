import { v4 as uuidv4 } from 'uuid';

// Contact factory interfaces
export interface ContactFactoryData {
  id?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  organization?: string;
  job_title?: string;
  notes?: string;
  tags?: string[];
  linkedin?: string;
  twitter?: string;
  website?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  zip_code?: string;
  last_contacted?: string;
  created_at?: string;
  updated_at?: string;
  user_id?: string;
  org_id?: string;
}

export interface OrganizationFactoryData {
  id?: string;
  name?: string;
  domain?: string;
  industry?: string;
  size?: string;
  description?: string;
  website?: string;
  linkedInUrl?: string;
  address?: string;
  city?: string;
  state?: string;
  country?: string;
  zipCode?: string;
  createdAt?: string;
  updatedAt?: string;
}

// Contact factory function
export const createMockContact = (overrides: Partial<ContactFactoryData> = {}): ContactFactoryData => {
  const first_name = overrides.first_name || 'John';
  const last_name = overrides.last_name || 'Doe';
  const email = overrides.email || `${first_name.toLowerCase()}.${last_name.toLowerCase()}@example.com`;
  
  return {
    id: uuidv4(),
    first_name,
    last_name,
    email,
    phone: '+1-555-0123',
    organization: 'Test Corporation',
    job_title: 'Software Engineer',
    notes: 'Test contact for automated testing',
    tags: ['test', 'automation'],
    linkedin: `https://linkedin.com/in/${first_name.toLowerCase()}-${last_name.toLowerCase()}`,
    twitter: `@${first_name.toLowerCase()}${last_name.toLowerCase()}`,
    website: `https://${first_name.toLowerCase()}${last_name.toLowerCase()}.dev`,
    address: '123 Test Street',
    city: 'Test City',
    state: 'CA',
    country: 'USA',
    zip_code: '12345',
    last_contacted: new Date().toISOString(),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    user_id: 'test-user-id',
    org_id: 'test-org-id',
    ...overrides,
  };
};

// Organization factory function
export const createMockOrganization = (overrides: Partial<OrganizationFactoryData> = {}): OrganizationFactoryData => ({
  id: uuidv4(),
  name: 'Test Organization',
  domain: 'test.com',
  industry: 'Technology',
  size: '50-100',
  description: 'A test organization for automated testing',
  website: 'https://test.com',
  linkedInUrl: 'https://linkedin.com/company/test-org',
  address: '456 Corporate Blvd',
  city: 'Business City',
  state: 'CA',
  country: 'USA',
  zipCode: '67890',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  ...overrides,
});

// Bulk data generators
export const createBulkContacts = (count: number, baseData: Partial<ContactFactoryData> = {}): ContactFactoryData[] => {
  return Array.from({ length: count }, (_, index) => 
    createMockContact({
      first_name: `TestUser${index}`,
      last_name: `LastName${index}`,
      email: `testuser${index}@example.com`,
      ...baseData,
    })
  );
};

export const createBulkOrganizations = (count: number, baseData: Partial<OrganizationFactoryData> = {}): OrganizationFactoryData[] => {
  return Array.from({ length: count }, (_, index) =>
    createMockOrganization({
      name: `Test Organization ${index}`,
      domain: `test${index}.com`,
      ...baseData,
    })
  );
};

// Specialized factories for different test scenarios
export const createContactWithoutEmail = (overrides: Partial<ContactFactoryData> = {}) => {
  const contact = createMockContact(overrides);
  delete contact.email;
  return contact;
};

export const createContactWithMinimalData = (overrides: Partial<ContactFactoryData> = {}) => {
  return {
    id: uuidv4(),
    first_name: 'Min',
    last_name: 'Test',
    ...overrides,
  };
};

export const createContactWithAllFields = (overrides: Partial<ContactFactoryData> = {}) => {
  return createMockContact({
    notes: 'Comprehensive test contact with all fields populated',
    tags: ['comprehensive', 'test', 'full-data'],
    ...overrides,
  });
};

// User and interaction factories
export const createMockUser = (overrides = {}) => ({
  id: uuidv4(),
  username: 'testuser',
  email: 'testuser@example.com',
  first_name: 'Test',
  last_name: 'User',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  ...overrides,
});

export const createMockInteraction = (contactId?: string, overrides = {}) => ({
  id: uuidv4(),
  contactId: contactId || uuidv4(),
  type: 'email',
  subject: 'Test interaction',
  content: 'This is a test interaction',
  date: new Date().toISOString(),
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  ...overrides,
});

export const createMockNote = (contactId?: string, overrides = {}) => ({
  id: uuidv4(),
  contactId: contactId || uuidv4(),
  content: 'This is a test note',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  ...overrides,
});

// CSV and import data factories
export const createCSVContactData = (contacts: ContactFactoryData[]): string => {
  const headers = ['first_name', 'last_name', 'email', 'phone', 'organization', 'job_title'];
  const csvRows = [
    headers.join(','),
    ...contacts.map(contact => 
      headers.map(header => contact[header as keyof ContactFactoryData] || '').join(',')
    ),
  ];
  return csvRows.join('\n');
};

export const createVCardContactData = (contact: ContactFactoryData): string => {
  return `BEGIN:VCARD
VERSION:3.0
FN:${contact.first_name} ${contact.last_name}
N:${contact.last_name};${contact.first_name};;;
EMAIL:${contact.email}
TEL:${contact.phone}
ORG:${contact.organization}
TITLE:${contact.job_title}
URL:${contact.website}
ADR:;;${contact.address};${contact.city};${contact.state};${contact.zip_code};${contact.country}
NOTE:${contact.notes}
END:VCARD`;
};