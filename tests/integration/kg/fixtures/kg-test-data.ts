/**
 * Knowledge Graph Test Data Fixtures
 * Provides realistic test data for KG integration tests
 */

import type { CreateEntityOptions } from '../../../../src/services/kg/EntityServiceFacade';
import type { CreateRelationOptions } from '../../../../src/services/kg/RelationshipService.types';

/**
 * Sample contact data
 */
export const sampleContacts: CreateEntityOptions[] = [
  {
    type: 'Contact',
    name: 'John Doe',
    data: {
      first_name: 'John',
      last_name: 'Doe',
      job_title: 'Software Engineer',
      bio: 'Experienced backend developer',
    },
  },
  {
    type: 'Contact',
    name: 'Jane Smith',
    data: {
      first_name: 'Jane',
      last_name: 'Smith',
      job_title: 'Product Manager',
      bio: 'Leading product strategy',
    },
  },
  {
    type: 'Contact',
    name: 'Bob Johnson',
    data: {
      first_name: 'Bob',
      last_name: 'Johnson',
      job_title: 'CTO',
      bio: 'Technical leadership',
    },
  },
  {
    type: 'Contact',
    name: 'Alice Williams',
    data: {
      first_name: 'Alice',
      last_name: 'Williams',
      job_title: 'Designer',
      bio: 'UX/UI specialist',
    },
  },
];

/**
 * Sample company data
 */
export const sampleCompanies: CreateEntityOptions[] = [
  {
    type: 'Company',
    name: 'TechCorp Inc.',
    data: {
      name: 'TechCorp Inc.',
      company_name: 'TechCorp Inc.',
      domain: 'techcorp.com',
      industry: 'Technology',
      sector: 'Software',
      size: '500-1000',
      founded: '2010',
    },
  },
  {
    type: 'Company',
    name: 'StartupXYZ',
    data: {
      name: 'StartupXYZ',
      company_name: 'StartupXYZ',
      domain: 'startupxyz.com',
      industry: 'Technology',
      sector: 'SaaS',
      size: '10-50',
      founded: '2020',
    },
  },
  {
    type: 'Company',
    name: 'Enterprise Solutions Ltd.',
    data: {
      name: 'Enterprise Solutions Ltd.',
      company_name: 'Enterprise Solutions Ltd.',
      domain: 'enterprise-solutions.com',
      industry: 'Consulting',
      sector: 'Business Services',
      size: '1000-5000',
      founded: '2005',
    },
  },
];

/**
 * Sample email data
 */
export const sampleEmails: CreateEntityOptions[] = [
  {
    type: 'Email',
    name: 'john.doe@techcorp.com',
    data: {
      address: 'john.doe@techcorp.com',
      type: 'work',
      is_verified: true,
    },
  },
  {
    type: 'Email',
    name: 'jane.smith@startupxyz.com',
    data: {
      address: 'jane.smith@startupxyz.com',
      type: 'work',
      is_verified: true,
    },
  },
  {
    type: 'Email',
    name: 'bob@techcorp.com',
    data: {
      address: 'bob@techcorp.com',
      type: 'work',
      is_verified: true,
    },
  },
];

/**
 * Sample phone data
 */
export const samplePhones: CreateEntityOptions[] = [
  {
    type: 'Phone',
    name: '+1-555-0100',
    data: {
      number: '+1-555-0100',
      type: 'mobile',
      country_code: '+1',
    },
  },
  {
    type: 'Phone',
    name: '+1-555-0200',
    data: {
      number: '+1-555-0200',
      type: 'work',
      country_code: '+1',
    },
  },
];

/**
 * Sample tag data
 */
export const sampleTags: CreateEntityOptions[] = [
  {
    type: 'Tag',
    name: 'VIP',
    data: {
      category: 'priority',
      color: '#FF0000',
    },
  },
  {
    type: 'Tag',
    name: 'Lead',
    data: {
      category: 'status',
      color: '#00FF00',
    },
  },
  {
    type: 'Tag',
    name: 'Customer',
    data: {
      category: 'status',
      color: '#0000FF',
    },
  },
];

/**
 * Sample meeting data
 */
export const sampleMeetings: CreateEntityOptions[] = [
  {
    type: 'Meeting',
    name: 'Q4 Planning',
    data: {
      title: 'Q4 Planning',
      start_time: '2024-01-15T14:00:00Z',
      end_time: '2024-01-15T15:00:00Z',
      platform: 'zoom',
      meeting_id: '123-456-7890',
      notes: 'Quarterly planning session',
    },
  },
  {
    type: 'Meeting',
    name: 'Product Review',
    data: {
      title: 'Product Review',
      start_time: '2024-01-16T10:00:00Z',
      end_time: '2024-01-16T11:00:00Z',
      platform: 'teams',
      meeting_id: 'abc-def-ghi',
      notes: 'Review new features',
    },
  },
];

/**
 * Sample note data
 */
export const sampleNotes: CreateEntityOptions[] = [
  {
    type: 'Note',
    name: 'Follow-up required',
    data: {
      content: 'Need to follow up on the project proposal',
      category: 'action_item',
      priority: 'high',
    },
  },
  {
    type: 'Note',
    name: 'Great conversation',
    data: {
      content: 'Had a productive discussion about the roadmap',
      category: 'general',
      priority: 'medium',
    },
  },
];

/**
 * Generate bulk contact data
 */
export function generateBulkContacts(count: number): CreateEntityOptions[] {
  return Array.from({ length: count }, (_, i) => ({
    type: 'Contact' as const,
    name: `Contact ${i}`,
    data: {
      first_name: `First${i}`,
      last_name: `Last${i}`,
      email: `contact${i}@example.com`,
      job_title:
        i % 3 === 0 ? 'Engineer' : i % 3 === 1 ? 'Manager' : 'Designer',
      index: i,
    },
  }));
}

/**
 * Generate bulk company data
 */
export function generateBulkCompanies(count: number): CreateEntityOptions[] {
  return Array.from({ length: count }, (_, i) => ({
    type: 'Company' as const,
    name: `Company ${i}`,
    data: {
      domain: `company${i}.com`,
      industry: i % 2 === 0 ? 'Technology' : 'Consulting',
      size: '100-500',
      index: i,
    },
  }));
}

/**
 * Complex contact with all relations
 */
export interface CompleteContactData {
  contact: CreateEntityOptions;
  emails: CreateEntityOptions[];
  phones: CreateEntityOptions[];
  company: CreateEntityOptions;
  tags: CreateEntityOptions[];
  notes: CreateEntityOptions[];
}

export const completeContactExample: CompleteContactData = {
  contact: {
    type: 'Contact',
    name: 'Sarah Connor',
    data: {
      first_name: 'Sarah',
      last_name: 'Connor',
      job_title: 'CEO',
      bio: 'Experienced leader in tech industry',
    },
  },
  emails: [
    {
      type: 'Email',
      name: 'sarah@skynet.com',
      data: { address: 'sarah@skynet.com', type: 'work', is_primary: true },
    },
    {
      type: 'Email',
      name: 'sarah.connor@personal.com',
      data: { address: 'sarah.connor@personal.com', type: 'personal' },
    },
  ],
  phones: [
    {
      type: 'Phone',
      name: '+1-555-9999',
      data: { number: '+1-555-9999', type: 'mobile', is_primary: true },
    },
    {
      type: 'Phone',
      name: '+1-555-8888',
      data: { number: '+1-555-8888', type: 'work' },
    },
  ],
  company: {
    type: 'Company',
    name: 'Skynet Technologies',
    data: {
      name: 'Skynet Technologies',
      company_name: 'Skynet Technologies',
      domain: 'skynet.com',
      industry: 'AI',
      sector: 'Technology',
    },
  },
  tags: [
    {
      type: 'Tag',
      name: 'Executive',
      data: { category: 'role', color: '#FFD700' },
    },
    {
      type: 'Tag',
      name: 'Key Account',
      data: { category: 'priority', color: '#FF4500' },
    },
  ],
  notes: [
    {
      type: 'Note',
      name: 'Initial contact',
      data: { content: 'Met at industry conference', priority: 'medium' },
    },
  ],
};

/**
 * Duplicate contact scenarios for deduplication testing
 */
export const duplicateContactScenarios = {
  // Exact duplicate
  exactDuplicate: [
    {
      type: 'Contact' as const,
      name: 'Michael Scott',
      data: {
        first_name: 'Michael',
        last_name: 'Scott',
        email: 'michael.scott@dundermifflin.com',
      },
    },
    {
      type: 'Contact' as const,
      name: 'Michael Scott',
      data: {
        first_name: 'Michael',
        last_name: 'Scott',
        email: 'michael.scott@dundermifflin.com',
      },
    },
  ],

  // Same name, different email
  sameNameDifferentEmail: [
    {
      type: 'Contact' as const,
      name: 'Jim Halpert',
      data: {
        first_name: 'Jim',
        last_name: 'Halpert',
        email: 'jim@dundermifflin.com',
      },
    },
    {
      type: 'Contact' as const,
      name: 'Jim Halpert',
      data: {
        first_name: 'Jim',
        last_name: 'Halpert',
        email: 'jim.halpert@personal.com',
      },
    },
  ],

  // Different name, same email
  differentNameSameEmail: [
    {
      type: 'Contact' as const,
      name: 'Pam Beesly',
      data: {
        first_name: 'Pam',
        last_name: 'Beesly',
        email: 'pam@dundermifflin.com',
      },
    },
    {
      type: 'Contact' as const,
      name: 'Pam Halpert',
      data: {
        first_name: 'Pam',
        last_name: 'Halpert',
        email: 'pam@dundermifflin.com',
      },
    },
  ],

  // Similar names (typo)
  similarNames: [
    {
      type: 'Contact' as const,
      name: 'Dwight Schrute',
      data: {
        first_name: 'Dwight',
        last_name: 'Schrute',
      },
    },
    {
      type: 'Contact' as const,
      name: 'Dwight Shrute', // Typo in last name
      data: {
        first_name: 'Dwight',
        last_name: 'Shrute',
      },
    },
  ],
};

/**
 * Network graph test data (complex relationships)
 */
export interface NetworkGraphScenario {
  entities: CreateEntityOptions[];
  relations: Array<{
    fromIndex: number;
    toIndex: number;
    type: string;
    properties?: Record<string, any>;
  }>;
}

export const complexNetworkScenario: NetworkGraphScenario = {
  entities: [
    // Central contact
    {
      type: 'Contact',
      name: 'Alice Manager',
      data: { first_name: 'Alice', last_name: 'Manager', job_title: 'Manager' },
    },
    // Direct reports
    {
      type: 'Contact',
      name: 'Bob Engineer',
      data: { first_name: 'Bob', last_name: 'Engineer', job_title: 'Engineer' },
    },
    {
      type: 'Contact',
      name: 'Carol Engineer',
      data: {
        first_name: 'Carol',
        last_name: 'Engineer',
        job_title: 'Engineer',
      },
    },
    // Company
    {
      type: 'Company',
      name: 'BigCorp',
      data: { name: 'BigCorp', company_name: 'BigCorp', domain: 'bigcorp.com' },
    },
    // Email for Alice
    {
      type: 'Email',
      name: 'alice@bigcorp.com',
      data: { address: 'alice@bigcorp.com' },
    },
    // Meeting
    {
      type: 'Meeting',
      name: 'Team Sync',
      data: {
        title: 'Team Sync',
        platform: 'zoom',
        start_time: '2024-01-15T14:00:00Z',
      },
    },
  ],
  relations: [
    { fromIndex: 0, toIndex: 1, type: 'manages' }, // Alice manages Bob
    { fromIndex: 0, toIndex: 2, type: 'manages' }, // Alice manages Carol
    { fromIndex: 0, toIndex: 3, type: 'works_at' }, // Alice works at BigCorp
    { fromIndex: 1, toIndex: 3, type: 'works_at' }, // Bob works at BigCorp
    { fromIndex: 2, toIndex: 3, type: 'works_at' }, // Carol works at BigCorp
    { fromIndex: 0, toIndex: 4, type: 'has_email' }, // Alice has email
    { fromIndex: 0, toIndex: 5, type: 'participated_in' }, // Alice participated in meeting
    { fromIndex: 1, toIndex: 5, type: 'participated_in' }, // Bob participated in meeting
    { fromIndex: 2, toIndex: 5, type: 'participated_in' }, // Carol participated in meeting
  ],
};
