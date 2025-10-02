/**
 * Test Data Factories for Contact Creation Tests
 * Provides reusable factory functions to create test data with sensible defaults
 */

/**
 * Creates a streamlined contact params object with defaults
 */
export function createStreamlinedContactParams(overrides: {
  streamlinedData?: Partial<{
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    company: string;
    title: string;
    linkedInUrl: string;
    notes: string;
    tags: string[];
  }>;
  workflowOptions?: Partial<{
    skipDuplicateCheck: boolean;
    skipCompanyExtraction: boolean;
    backgroundMode: boolean;
  }>;
} = {}) {
  return {
    streamlinedData: {
      firstName: 'John',
      lastName: 'Doe',
      email: 'john.doe@example.com',
      phone: '+1-555-123-4567',
      company: 'Acme Corporation',
      title: 'Software Engineer',
      linkedInUrl: 'https://linkedin.com/in/johndoe',
      notes: 'Test contact for unit testing',
      tags: ['test', 'developer'],
      ...overrides.streamlinedData,
    },
    workflowOptions: {
      skipDuplicateCheck: false,
      skipCompanyExtraction: false,
      backgroundMode: false,
      ...overrides.workflowOptions,
    },
  };
}

/**
 * Creates a workflow contact data object with defaults
 */
export function createWorkflowContactData(overrides: Partial<{
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  company: string;
  title: string;
  linkedin_url: string;
  notes: string;
  tags: string[];
}> = {}) {
  return {
    first_name: 'Jane',
    last_name: 'Smith',
    email: 'jane.smith@example.com',
    phone: '+1-555-987-6543',
    company: 'Tech Solutions Inc',
    title: 'Product Manager',
    linkedin_url: 'https://linkedin.com/in/janesmith',
    notes: 'Test contact for workflow testing',
    tags: ['test', 'product'],
    ...overrides,
  };
}

/**
 * Creates a mock service result
 */
export function createMockServiceResult<T>(data: T, success = true, error?: string) {
  if (!success && error) {
    return {
      success: false,
      error,
    };
  }

  return {
    success: true,
    data,
  };
}

/**
 * Creates a mock contact entity
 */
export function createMockContact(overrides: Partial<{
  id: string;
  type: string;
  name: string;
  properties: Record<string, any>;
  created_at: string;
  updated_at: string;
}> = {}) {
  const now = new Date().toISOString();

  return {
    id: `contact-${crypto.randomUUID()}`,
    type: 'Contact',
    name: 'John Doe',
    properties: {
      first_name: 'John',
      last_name: 'Doe',
      email: 'john.doe@example.com',
      phone: '+1-555-123-4567',
    },
    created_at: now,
    updated_at: now,
    ...overrides,
  };
}

/**
 * Creates a mock relation entity
 */
export function createMockRelation(overrides: Partial<{
  id: string;
  from_entity_id: string;
  to_entity_id: string;
  relation_type: string;
  properties: Record<string, any>;
  created_at: string;
}> = {}) {
  return {
    id: `relation-${crypto.randomUUID()}`,
    from_entity_id: `contact-${crypto.randomUUID()}`,
    to_entity_id: `email-${crypto.randomUUID()}`,
    relation_type: 'has_email',
    properties: { is_primary: true },
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

/**
 * Creates mock services object
 */
export function createMockServices(overrides: {
  kgWorkflowService?: any;
  kgEntityService?: any;
  kgRelationshipService?: any;
} = {}) {
  return {
    kgWorkflowService: {
      createContact: vi.fn().mockResolvedValue({
        success: true,
        data: {
          contact: createMockContact(),
          relations: [],
          duplicates: [],
        },
      }),
      ...overrides.kgWorkflowService,
    },
    kgEntityService: {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: createMockContact(),
      }),
      ...overrides.kgEntityService,
    },
    kgRelationshipService: {
      createRelation: vi.fn().mockResolvedValue({
        success: true,
        data: createMockRelation(),
      }),
      ...overrides.kgRelationshipService,
    },
  };
}

/**
 * Security test data generators
 */
export const securityTestData = {
  xss: {
    script: '<script>alert("XSS")</script>',
    img: '<img src=x onerror=alert(1)>',
    svg: '<svg/onload=alert(1)>',
  },
  sqlInjection: {
    dropTable: "'; DROP TABLE entities; --",
    union: "' UNION SELECT * FROM entities--",
    comment: "admin'--",
  },
  pathTraversal: {
    unix: '../../../etc/passwd',
    windows: '..\\..\\..\\windows\\system32\\config\\sam',
    encoded: '%2e%2e%2f%2e%2e%2f%2e%2e%2fetc%2fpasswd',
  },
  unicode: {
    chinese: '李明',
    arabic: 'محمد',
    emoji: '😀👍🎉',
    mixed: 'José García 李明',
  },
  edgeCases: {
    veryLongString: 'A'.repeat(10000),
    specialChars: '!@#$%^&*()_+-=[]{}|;:,.<>?',
    nullByte: 'test\x00null',
    controlChars: 'test\r\n\t\b',
  },
};

// Re-export vi from vitest for convenience
export { vi } from 'vitest';
