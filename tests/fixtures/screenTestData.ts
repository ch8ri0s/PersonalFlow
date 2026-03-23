/**
 * Screen Validation Test Data Fixtures
 * Provides consistent test data for validating data display across all screens
 */

// Backend format (snake_case) - as returned from SQLite/IPC
export const mockContactBackend = {
  id: 'contact-test-1',
  type: 'Contact',
  name: 'John Doe',
  properties: {
    first_name: 'John',
    last_name: 'Doe',
    email: 'john.doe@example.com',
    phone: '+1-555-0100',
    job_title: 'Software Engineer',
    company: 'Acme Corp',
    company_id: 'company-1',
    linkedin: 'https://linkedin.com/in/johndoe',
    twitter: 'https://twitter.com/johndoe',
    website: 'https://johndoe.com',
    notes: 'Test contact notes',
    avatar_url: 'https://example.com/avatar.jpg',
  },
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-15T10:30:00Z',
  is_current: 1,
};

// Frontend format (camelCase) - as used in React components
export const mockContactUI = {
  id: 'contact-test-1',
  firstName: 'John',
  lastName: 'Doe',
  email: 'john.doe@example.com',
  phone: '+1-555-0100',
  jobTitle: 'Software Engineer',
  company: 'Acme Corp',
  companyId: 'company-1',
  linkedin: 'https://linkedin.com/in/johndoe',
  twitter: 'https://twitter.com/johndoe',
  website: 'https://johndoe.com',
  notes: 'Test contact notes',
  avatarUrl: 'https://example.com/avatar.jpg',
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-15T10:30:00Z',
  tags: [],
  emails: [],
  phones: [],
  meetingIds: [],
  addresses: [],
};

// Contact with emails and phones (nested arrays)
export const mockContactWithMethodsBackend = {
  id: 'contact-test-2',
  type: 'Contact',
  name: 'Jane Smith',
  properties: {
    first_name: 'Jane',
    last_name: 'Smith',
    job_title: 'Product Manager',
    company: 'Tech Innovations Inc',
  },
  created_at: '2024-02-01T00:00:00Z',
  updated_at: '2024-02-15T14:20:00Z',
  is_current: 1,
  // These would be joined relations in real backend
  emails: [
    {
      id: 'email-1',
      contact_id: 'contact-test-2',
      email: 'jane@techinnovations.com',
      type: 'work',
      is_primary: true,
      created_at: '2024-02-01T00:00:00Z',
    },
    {
      id: 'email-2',
      contact_id: 'contact-test-2',
      email: 'jane.personal@gmail.com',
      type: 'personal',
      is_primary: false,
      created_at: '2024-02-01T00:00:00Z',
    },
  ],
  phones: [
    {
      id: 'phone-1',
      contact_id: 'contact-test-2',
      phone: '+1-555-0200',
      type: 'mobile',
      is_whatsapp: true,
      is_primary: true,
      created_at: '2024-02-01T00:00:00Z',
    },
  ],
};

export const mockContactWithMethodsUI = {
  id: 'contact-test-2',
  firstName: 'Jane',
  lastName: 'Smith',
  jobTitle: 'Product Manager',
  company: 'Tech Innovations Inc',
  createdAt: '2024-02-01T00:00:00Z',
  updatedAt: '2024-02-15T14:20:00Z',
  tags: [],
  emails: [
    {
      id: 'email-1',
      contactId: 'contact-test-2',
      email: 'jane@techinnovations.com',
      type: 'work',
      isPrimary: true,
      createdAt: '2024-02-01T00:00:00Z',
    },
    {
      id: 'email-2',
      contactId: 'contact-test-2',
      email: 'jane.personal@gmail.com',
      type: 'personal',
      isPrimary: false,
      createdAt: '2024-02-01T00:00:00Z',
    },
  ],
  phones: [
    {
      id: 'phone-1',
      contactId: 'contact-test-2',
      phone: '+1-555-0200',
      type: 'mobile',
      isWhatsapp: true,
      isPrimary: true,
      createdAt: '2024-02-01T00:00:00Z',
    },
  ],
  meetingIds: [],
  addresses: [],
};

// Contact with minimal data (testing optional fields)
export const mockContactMinimalBackend = {
  id: 'contact-test-3',
  type: 'Contact',
  name: 'Bob Johnson',
  properties: {
    first_name: 'Bob',
    last_name: 'Johnson',
  },
  created_at: '2024-03-01T00:00:00Z',
  updated_at: '2024-03-01T00:00:00Z',
  is_current: 1,
};

export const mockContactMinimalUI = {
  id: 'contact-test-3',
  firstName: 'Bob',
  lastName: 'Johnson',
  createdAt: '2024-03-01T00:00:00Z',
  updatedAt: '2024-03-01T00:00:00Z',
  tags: [],
  emails: [],
  phones: [],
  meetingIds: [],
  addresses: [],
};

// Company backend format
export const mockCompanyBackend = {
  id: 'company-test-1',
  type: 'Company',
  name: 'Acme Corp',
  properties: {
    domain: 'acme.com',
    industry: 'Technology',
    sector: 'Software',
    ceo: 'Jane Smith',
    revenue: '$10M',
    country: 'USA',
    stock_symbol: 'ACME',
    employees: 50,
    founded: 2010,
    description: 'Leading software company',
    confidence: 0.95,
  },
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-15T10:30:00Z',
  is_current: 1,
};

// Company UI format
export const mockCompanyUI = {
  id: 'company-test-1',
  name: 'Acme Corp',
  domain: 'acme.com',
  industry: 'Technology',
  sector: 'Software',
  ceo: 'Jane Smith',
  revenue: '$10M',
  country: 'USA',
  stockSymbol: 'ACME',
  employees: 50,
  founded: 2010,
  description: 'Leading software company',
  confidence: 0.95,
  createdAt: '2024-01-01T00:00:00Z',
  updatedAt: '2024-01-15T10:30:00Z',
};

// Array of contacts for list testing
export const mockContactsBackendList = [
  mockContactBackend,
  mockContactWithMethodsBackend,
  mockContactMinimalBackend,
];

export const mockContactsUIList = [
  mockContactUI,
  mockContactWithMethodsUI,
  mockContactMinimalUI,
];

// IPC response formats
export const mockIPCContactResponse = {
  success: true,
  data: mockContactBackend,
};

export const mockIPCContactsListResponse = {
  success: true,
  data: mockContactsBackendList,
};

export const mockIPCCompanyResponse = {
  success: true,
  data: mockCompanyBackend,
};

export const mockIPCErrorResponse = {
  success: false,
  error: 'Failed to fetch data',
};

// Dashboard metrics
export const mockDashboardMetrics = {
  totalContacts: 125,
  totalCompanies: 45,
  recentContacts: mockContactsBackendList.slice(0, 5),
};

// Search results
export const mockSearchResults = {
  success: true,
  data: {
    contacts: [mockContactBackend, mockContactWithMethodsBackend],
    companies: [mockCompanyBackend],
    total: 3,
  },
};

// Edge cases
export const mockContactWithLongNamesBackend = {
  id: 'contact-long-name',
  type: 'Contact',
  name: 'Christopher Alexander Maximilian von Hohenzollern-Sigmaringen III',
  properties: {
    first_name: 'Christopher Alexander Maximilian',
    last_name: 'von Hohenzollern-Sigmaringen III',
    email: 'christopher.maximilian@verylongdomainname.co.uk',
    job_title:
      'Senior Vice President of Global Strategic Initiatives and Corporate Development',
    company: 'International Consolidated Holdings and Investment Corporation LLC',
  },
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
  is_current: 1,
};

export const mockContactWithSpecialCharsBackend = {
  id: 'contact-special-chars',
  type: 'Contact',
  name: "O'Brien-Müller",
  properties: {
    first_name: "O'Brien",
    last_name: 'Müller',
    email: 'obrien.müller@café.com',
    company: 'Société Générale & Co.',
    notes: 'Special chars: áéíóú ñ ç ™ © ® – …',
  },
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
  is_current: 1,
};

// Helper functions for test data generation
export function createMockContact(overrides: any = {}) {
  return {
    ...mockContactUI,
    id: `contact-${Date.now()}-${Math.random()}`,
    ...overrides,
  };
}

export function createMockContactBackend(overrides: any = {}) {
  return {
    ...mockContactBackend,
    id: `contact-${Date.now()}-${Math.random()}`,
    properties: {
      ...mockContactBackend.properties,
      ...overrides,
    },
  };
}

export function createMockCompany(overrides: any = {}) {
  return {
    ...mockCompanyUI,
    id: `company-${Date.now()}-${Math.random()}`,
    ...overrides,
  };
}
