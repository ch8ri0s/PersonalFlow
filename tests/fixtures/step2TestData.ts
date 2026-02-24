/**
 * Test Data Fixtures for Step 2: Merge Decision + Company Extraction
 *
 * Provides realistic test data for:
 * - Contacts with overlapping data (merge candidates)
 * - Company name variations and normalization
 * - LinkedIn URLs with different formats
 * - Job titles with company mentions
 * - Edge cases (missing fields, special characters)
 */

import type { Entity } from '../../src/services/kg/EntityServiceFacade';

// ============================================================================
// Merge Test Data - Contacts with overlapping information
// ============================================================================

export const MERGE_TEST_CONTACTS = {
  // Exact duplicate (all fields match)
  EXACT_DUPLICATE: {
    primary: {
      id: 'contact-exact-1',
      type: 'Contact' as const,
      name: 'John Doe',
      properties: {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com',
        phone: '+1-555-0123',
        company: 'Acme Corp',
      },
      confidence: 1.0,
      created_at: new Date('2024-01-01'),
    },
    duplicate: {
      id: 'contact-exact-2',
      type: 'Contact' as const,
      name: 'John Doe',
      properties: {
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com',
        phone: '+1-555-0123',
        company: 'Acme Corp',
      },
      confidence: 1.0,
      created_at: new Date('2024-01-02'),
    },
  },

  // Partial overlap (some fields differ)
  PARTIAL_OVERLAP: {
    primary: {
      id: 'contact-partial-1',
      type: 'Contact' as const,
      name: 'Jane Smith',
      properties: {
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'jane@example.com',
        phone: '', // Empty
        company: 'Tech Solutions',
        job_title: '', // Empty
      },
      confidence: 0.8,
      created_at: new Date('2024-01-01'),
    },
    duplicate: {
      id: 'contact-partial-2',
      type: 'Contact' as const,
      name: 'Jane Smith',
      properties: {
        first_name: 'Jane',
        last_name: 'Smith',
        email: 'j.smith@techsolutions.com', // Different email
        phone: '+1-555-0456', // Has phone
        company: 'Tech Solutions Inc', // Slight variation
        job_title: 'Senior Engineer', // Has title
      },
      confidence: 0.9,
      created_at: new Date('2024-02-01'),
    },
  },

  // Conflicting data (same person, different info)
  CONFLICTING_DATA: {
    primary: {
      id: 'contact-conflict-1',
      type: 'Contact' as const,
      name: 'Robert Johnson',
      properties: {
        first_name: 'Robert',
        last_name: 'Johnson',
        email: 'rob@oldcompany.com',
        phone: '+1-555-1111',
        company: 'Old Company Inc',
        job_title: 'Engineer',
      },
      confidence: 0.7,
      created_at: new Date('2023-06-01'),
    },
    duplicate: {
      id: 'contact-conflict-2',
      type: 'Contact' as const,
      name: 'Robert Johnson',
      properties: {
        first_name: 'Robert',
        last_name: 'Johnson',
        email: 'robert.johnson@newcompany.com',
        phone: '+1-555-2222',
        company: 'New Company LLC',
        job_title: 'Senior Engineer',
      },
      confidence: 0.95,
      created_at: new Date('2024-01-15'),
    },
  },

  // Multiple duplicates
  MULTIPLE_DUPLICATES: {
    primary: {
      id: 'contact-multi-1',
      type: 'Contact' as const,
      name: 'Alice Williams',
      properties: {
        first_name: 'Alice',
        last_name: 'Williams',
        email: 'alice@example.com',
      },
      confidence: 1.0,
      created_at: new Date('2024-01-01'),
    },
    duplicates: [
      {
        id: 'contact-multi-2',
        type: 'Contact' as const,
        name: 'Alice Williams',
        properties: {
          first_name: 'Alice',
          last_name: 'Williams',
          phone: '+1-555-3333',
        },
        confidence: 0.8,
        created_at: new Date('2024-01-05'),
      },
      {
        id: 'contact-multi-3',
        type: 'Contact' as const,
        name: 'Alice Williams',
        properties: {
          first_name: 'Alice',
          last_name: 'Williams',
          company: 'Global Industries',
          job_title: 'Product Manager',
        },
        confidence: 0.9,
        created_at: new Date('2024-01-10'),
      },
    ],
  },

  // Name variation (nicknames, middle names)
  NAME_VARIATIONS: {
    primary: {
      id: 'contact-name-1',
      type: 'Contact' as const,
      name: 'Michael Chen',
      properties: {
        first_name: 'Michael',
        last_name: 'Chen',
        email: 'michael.chen@example.com',
      },
      confidence: 1.0,
      created_at: new Date('2024-01-01'),
    },
    duplicate: {
      id: 'contact-name-2',
      type: 'Contact' as const,
      name: 'Mike Chen',
      properties: {
        first_name: 'Mike',
        last_name: 'Chen',
        email: 'michael.chen@example.com', // Same email confirms match
      },
      confidence: 0.85,
      created_at: new Date('2024-02-01'),
    },
  },
};

// ============================================================================
// Company Extraction Test Data
// ============================================================================

export const COMPANY_EXTRACTION_TEST_DATA = {
  // LinkedIn URL extraction
  LINKEDIN_URLS: [
    {
      contact: {
        first_name: 'Sarah',
        last_name: 'Connor',
        linkedin_url: 'https://www.linkedin.com/in/sarah-connor',
      },
      expectedCompany: null, // No company in URL alone
    },
    {
      contact: {
        first_name: 'John',
        last_name: 'Smith',
        linkedin_url: 'https://www.linkedin.com/in/john-smith',
        bio: 'Software Engineer at Google',
      },
      expectedCompany: 'Google',
    },
  ],

  // Job title extraction
  JOB_TITLE_EXTRACTION: [
    {
      job_title: 'Software Engineer at Microsoft',
      expectedCompany: 'Microsoft',
    },
    {
      job_title: 'Product Manager @ Apple',
      expectedCompany: 'Apple',
    },
    {
      job_title: 'CEO, Tesla Inc',
      expectedCompany: 'Tesla Inc',
    },
    {
      job_title: 'Senior Developer - Amazon',
      expectedCompany: 'Amazon',
    },
    {
      job_title: 'Consultant for Acme Corporation',
      expectedCompany: 'Acme Corporation',
    },
    {
      job_title: 'Just a title', // No company
      expectedCompany: null,
    },
  ],

  // Bio/notes extraction
  BIO_EXTRACTION: [
    {
      bio: 'I work at Facebook as a software engineer',
      expectedCompanies: ['Facebook'],
    },
    {
      bio: 'Former Google employee, now at Netflix',
      expectedCompanies: ['Google', 'Netflix'],
    },
    {
      bio: 'Founder of Startup Inc. Previously worked at IBM and Oracle.',
      expectedCompanies: ['Startup Inc', 'IBM', 'Oracle'],
    },
    {
      bio: 'Just a regular person with no company mentions',
      expectedCompanies: [],
    },
  ],

  // Company name normalization
  COMPANY_NORMALIZATIONS: [
    { input: 'Google Inc.', normalized: 'Google' },
    { input: 'Google, Inc', normalized: 'Google' },
    { input: 'Google LLC', normalized: 'Google' },
    { input: 'Microsoft Corporation', normalized: 'Microsoft' },
    { input: 'Apple Inc', normalized: 'Apple' },
    { input: 'Amazon.com, Inc.', normalized: 'Amazon.com' },
    { input: 'Meta Platforms, Inc.', normalized: 'Meta Platforms' },
    { input: 'Tesla, Inc.', normalized: 'Tesla' },
    { input: 'Alphabet Inc.', normalized: 'Alphabet' },
    { input: 'JP Morgan Chase & Co.', normalized: 'JP Morgan Chase' },
  ],

  // Multiple company mentions
  MULTIPLE_COMPANIES: {
    contact: {
      first_name: 'Emily',
      last_name: 'Davis',
      job_title: 'Consultant at Deloitte',
      bio: 'Previously worked at McKinsey and BCG. Currently consulting for various Fortune 500 companies.',
      notes: 'Client of Acme Corp, also works with Tech Solutions Inc.',
    },
    expectedCompanies: ['Deloitte', 'McKinsey', 'BCG', 'Acme Corp', 'Tech Solutions Inc'],
  },
};

// ============================================================================
// Company Similarity Test Data
// ============================================================================

export const COMPANY_SIMILARITY_TESTS = [
  {
    name1: 'Google',
    name2: 'Google Inc.',
    expectedSimilarity: 0.95, // High similarity
  },
  {
    name1: 'Microsoft',
    name2: 'Microsoft Corporation',
    expectedSimilarity: 0.90,
  },
  {
    name1: 'Apple',
    name2: 'Apple Inc',
    expectedSimilarity: 0.95,
  },
  {
    name1: 'Acme Corporation',
    name2: 'Acme Corp',
    expectedSimilarity: 0.85,
  },
  {
    name1: 'Tech Solutions',
    name2: 'Tech Solutions Inc',
    expectedSimilarity: 0.80,
  },
  {
    name1: 'Amazon',
    name2: 'Amazon Web Services',
    expectedSimilarity: 0.60, // Related but different
  },
  {
    name1: 'Google',
    name2: 'Microsoft',
    expectedSimilarity: 0.0, // Completely different
  },
];

// ============================================================================
// Edge Cases for Company Extraction
// ============================================================================

export const COMPANY_EDGE_CASES = {
  // Special characters in company names
  SPECIAL_CHARACTERS: [
    "O'Reilly Media",
    'AT&T',
    '3M Company',
    'Procter & Gamble',
    'Barnes & Noble',
    'Dun & Bradstreet',
  ],

  // International company names
  INTERNATIONAL: [
    'Société Générale',
    'Nestlé S.A.',
    'Zürich Insurance',
    'Björk Industries',
    'Škoda Auto',
  ],

  // Acronyms and abbreviations
  ACRONYMS: [
    'IBM',
    'HP Inc.',
    'SAP SE',
    'BMW AG',
    'HSBC Holdings',
    'PwC',
    'EY',
    'KPMG',
  ],

  // Very long company names
  LONG_NAMES: [
    'International Business Machines Corporation',
    'The Procter & Gamble Company',
    'Johnson & Johnson Consumer Companies, Inc.',
    'General Electric Company',
  ],

  // Ambiguous patterns (could be company or location)
  AMBIGUOUS: [
    'New York Times', // Company
    'New York', // Location
    'Bank of America', // Company
    'United States', // Country
    'China Mobile', // Company
    'Paris', // Location
  ],
};

// ============================================================================
// Merge Conflict Resolution Test Data
// ============================================================================

export const MERGE_CONFLICT_SCENARIOS = {
  // Timestamp-based resolution (prefer newer)
  TIMESTAMP_CONFLICT: {
    field: 'email',
    primary: {
      value: 'old@example.com',
      timestamp: new Date('2023-01-01'),
      confidence: 0.8,
    },
    duplicate: {
      value: 'new@example.com',
      timestamp: new Date('2024-01-01'),
      confidence: 0.8,
    },
    expectedResolution: 'new@example.com',
    strategy: 'latest',
  },

  // Confidence-based resolution (prefer higher confidence)
  CONFIDENCE_CONFLICT: {
    field: 'phone',
    primary: {
      value: '+1-555-1111',
      timestamp: new Date('2024-01-01'),
      confidence: 0.6,
    },
    duplicate: {
      value: '+1-555-2222',
      timestamp: new Date('2024-01-01'),
      confidence: 0.95,
    },
    expectedResolution: '+1-555-2222',
    strategy: 'confidence',
  },

  // Non-empty value preference
  NON_EMPTY_PREFERENCE: {
    field: 'job_title',
    primary: {
      value: '',
      timestamp: new Date('2024-01-01'),
      confidence: 1.0,
    },
    duplicate: {
      value: 'Senior Engineer',
      timestamp: new Date('2024-01-01'),
      confidence: 0.8,
    },
    expectedResolution: 'Senior Engineer',
    strategy: 'properties',
  },

  // Array merging (combine without duplicates)
  ARRAY_MERGE: {
    field: 'tags',
    primary: {
      value: ['customer', 'vip'],
      timestamp: new Date('2024-01-01'),
      confidence: 1.0,
    },
    duplicate: {
      value: ['vip', 'lead', 'partner'],
      timestamp: new Date('2024-01-01'),
      confidence: 1.0,
    },
    expectedResolution: ['customer', 'vip', 'lead', 'partner'],
    strategy: 'merge_arrays',
  },

  // Object merging (combine properties)
  OBJECT_MERGE: {
    field: 'location',
    primary: {
      value: { city: 'San Francisco', state: 'CA' },
      timestamp: new Date('2024-01-01'),
      confidence: 0.8,
    },
    duplicate: {
      value: { state: 'CA', country: 'USA', zip: '94102' },
      timestamp: new Date('2024-01-01'),
      confidence: 0.9,
    },
    expectedResolution: {
      city: 'San Francisco',
      state: 'CA',
      country: 'USA',
      zip: '94102',
    },
    strategy: 'merge_objects',
  },
};

// ============================================================================
// LLM Test Data for Merge Decisions
// ============================================================================

export const LLM_MERGE_TEST_DATA = {
  // Clear duplicate (LLM should agree)
  CLEAR_DUPLICATE: {
    entity1: {
      name: 'John Doe',
      email: 'john@example.com',
      phone: '+1-555-0123',
      company: 'Acme Corp',
    },
    entity2: {
      name: 'John Doe',
      email: 'john@example.com',
      phone: '+1-555-0123',
      company: 'Acme Corporation',
    },
    expectedLLMResponse: {
      isDuplicate: true,
      confidence: 0.95,
      reasoning: 'Same name, email, phone. Company names are variations of same entity.',
    },
  },

  // Ambiguous case (LLM must analyze)
  AMBIGUOUS_CASE: {
    entity1: {
      name: 'Mike Chen',
      email: 'mike@company1.com',
      company: 'Tech Startup',
    },
    entity2: {
      name: 'Michael Chen',
      email: 'michael@company2.com',
      company: 'Different Company',
    },
    expectedLLMResponse: {
      isDuplicate: false,
      confidence: 0.60,
      reasoning: 'Similar names (Mike/Michael) but different emails and companies. Insufficient evidence.',
    },
  },

  // Job change scenario
  JOB_CHANGE: {
    entity1: {
      name: 'Sarah Johnson',
      email: 'sarah.j@oldcompany.com',
      company: 'Old Company',
      job_title: 'Engineer',
      timestamp: '2023-01-01',
    },
    entity2: {
      name: 'Sarah Johnson',
      email: 'sarah.johnson@newcompany.com',
      company: 'New Company',
      job_title: 'Senior Engineer',
      timestamp: '2024-01-01',
    },
    expectedLLMResponse: {
      isDuplicate: true,
      confidence: 0.85,
      reasoning: 'Same person who changed jobs. Use newer record with career progression.',
      suggestedMerge: 'Keep newer record, archive old employment in history',
    },
  },
};

// ============================================================================
// Performance Test Data
// ============================================================================

export function generateMergeCandidates(count: number): Array<{ primary: any; duplicates: any[] }> {
  const candidates = [];

  for (let i = 0; i < count; i++) {
    candidates.push({
      primary: {
        id: `contact-${i}-primary`,
        type: 'Contact',
        name: `Person ${i}`,
        properties: {
          first_name: `Person${i}`,
          last_name: `LastName${i}`,
          email: `person${i}@example.com`,
        },
        confidence: 1.0,
        created_at: new Date(),
      },
      duplicates: Array.from({ length: 2 }, (_, j) => ({
        id: `contact-${i}-dup-${j}`,
        type: 'Contact',
        name: `Person ${i}`,
        properties: {
          first_name: `Person${i}`,
          last_name: `LastName${i}`,
          email: `person${i}.${j}@example.com`,
        },
        confidence: 0.8 - j * 0.1,
        created_at: new Date(Date.now() - j * 86400000),
      })),
    });
  }

  return candidates;
}

// ============================================================================
// Company Extraction Factory Functions
// ============================================================================

export function createContactWithCompanyMention(
  companyName: string,
  mentionType: 'job_title' | 'bio' | 'linkedin'
): any {
  const baseContact = {
    first_name: 'Test',
    last_name: 'User',
    email: 'test@example.com',
  };

  switch (mentionType) {
    case 'job_title':
      return { ...baseContact, job_title: `Engineer at ${companyName}` };
    case 'bio':
      return { ...baseContact, bio: `I work at ${companyName} as a developer` };
    case 'linkedin':
      return {
        ...baseContact,
        linkedin_url: 'https://linkedin.com/in/testuser',
        bio: `${companyName} employee`,
      };
    default:
      return baseContact;
  }
}

export function createCompanyEntity(name: string, overrides: any = {}): Entity {
  return {
    id: `company-${name.toLowerCase().replace(/\s+/g, '-')}`,
    type: 'Company',
    name,
    properties: {
      company_name: name,
      ...overrides,
    },
    confidence: 1.0,
    is_current: true,
    created_at: new Date(),
    updated_at: new Date(),
  } as Entity;
}
