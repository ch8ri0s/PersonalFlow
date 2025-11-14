import { vi } from 'vitest';
import type { StreamlinedContactData, WorkflowOptions } from '../../src/services/contact/StreamlinedContactWorkflow';
import type { Services } from '../../src/types/services';

/**
 * Test helpers for Streamlined Contact Workflow testing
 */

// Sample test data
export const sampleContactData: StreamlinedContactData = {
  firstName: 'Roger',
  lastName: 'Fedrer',
  emails: [{ value: 'roger.fedrer@example.com', isPrimary: true }],
  jobTitle: 'Tennis Player',
  company: 'ATP'
};

export const rogerFedererData: StreamlinedContactData = {
  firstName: 'Roger',
  lastName: 'Federer', // Correct spelling
  emails: [{ value: 'roger.federer@atp.com', isPrimary: true }],
  jobTitle: 'Tennis Player',
  company: 'ATP'
};

export const defaultWorkflowOptions: WorkflowOptions = {
  backgroundMode: false,
  skipDuplicateCheck: false,
  skipCompanyExtraction: false,
  createMissingCompanies: true
};

// Mock factory functions
export function createMockContactService() {
  return {
    create: vi.fn(),
    createContact: vi.fn(),
    getAll: vi.fn(),
    getById: vi.fn(),
    update: vi.fn(),
    delete: vi.fn()
  };
}

export function createMockCompanyService() {
  return {
    create: vi.fn(),
    getAll: vi.fn(),
    getById: vi.fn(),
    findByName: vi.fn(),
    update: vi.fn(),
    delete: vi.fn()
  };
}

export function createMockKnowledgeGraphService() {
  return {
    createEntity: vi.fn(),
    createRelation: vi.fn(),
    updateEntity: vi.fn(),
    deleteEntity: vi.fn(),
    query: vi.fn()
  };
}

export function createMockDeduplicationService() {
  return {
    checkForDuplicates: vi.fn(),
    findSimilarContacts: vi.fn(),
    generateEmbedding: vi.fn()
  };
}

export function createMockServices(): Services {
  return {
    contactService: createMockContactService(),
    companyService: createMockCompanyService(),
    knowledgeGraphService: createMockKnowledgeGraphService(),
    contactDeduplicationService: createMockDeduplicationService(),
    settingsService: {} as any,
    db: {} as any
  } as any;
}

// Common test scenarios
export const testScenarios = {
  // Successful creation without duplicates
  successfulCreation: {
    mockDeduplicationResult: {
      hasDuplicates: false,
      confidence: 0,
      possibleDuplicates: []
    },
    mockContactResult: {
      id: 'contact-success-123',
      first_name: 'Roger',
      last_name: 'Fedrer'
    }
  },

  // Roger Fedrer vs Roger Federer duplicate
  rogerFedrerDuplicate: {
    mockDeduplicationResult: {
      hasDuplicates: true,
      confidence: 97,
      possibleDuplicates: [{
        id: 'roger-federer-existing',
        first_name: 'Roger',
        last_name: 'Federer',
        email: 'roger.federer@atp.com',
        confidence: 97
      }]
    }
  },

  // High confidence auto-merge
  autoMergeScenario: {
    mockDeduplicationResult: {
      hasDuplicates: true,
      confidence: 99,
      possibleDuplicates: [{
        id: 'exact-match',
        confidence: 99
      }]
    }
  },

  // Service unavailable
  serviceUnavailable: {
    error: new Error('Required services not available for streamlined contact workflow')
  },

  // Database error
  databaseError: {
    error: new Error('Database connection failed')
  },

  // Validation error
  validationError: {
    error: new Error('Validation failed: firstName and lastName are required')
  }
};

// Helper to setup common mocks
export function setupSuccessfulWorkflowMocks(services: any) {
  services.contactDeduplicationService.checkForDuplicates.mockResolvedValue(
    testScenarios.successfulCreation.mockDeduplicationResult
  );

  services.contactService.createContact.mockResolvedValue(
    testScenarios.successfulCreation.mockContactResult
  );

  services.companyService.findByName.mockResolvedValue([]);
  services.knowledgeGraphService.createRelation.mockResolvedValue({ id: 'rel-123' });
}

export function setupDuplicateDetectionMocks(services: any, scenario: 'roger-fedrer' | 'auto-merge' | 'low-confidence') {
  let mockResult;

  switch (scenario) {
    case 'roger-fedrer':
      mockResult = testScenarios.rogerFedrerDuplicate.mockDeduplicationResult;
      break;
    case 'auto-merge':
      mockResult = testScenarios.autoMergeScenario.mockDeduplicationResult;
      break;
    case 'low-confidence':
      mockResult = {
        hasDuplicates: true,
        confidence: 80,
        possibleDuplicates: [{ id: 'low-conf', confidence: 80 }]
      };
      break;
  }

  services.contactDeduplicationService.checkForDuplicates.mockResolvedValue(mockResult);
}

export function setupErrorScenario(services: any, errorType: 'service' | 'database' | 'validation') {
  const scenario = testScenarios[`${errorType}Error`] || testScenarios.serviceUnavailable;

  services.contactDeduplicationService.checkForDuplicates.mockResolvedValue({
    hasDuplicates: false,
    confidence: 0,
    possibleDuplicates: []
  });

  if (errorType === 'database') {
    services.contactService.createContact.mockRejectedValue(scenario.error);
  } else {
    services.contactService.createContact.mockResolvedValue(null);
  }
}

// Assertion helpers
export function expectSuccessfulResult(result: any, contactId: string) {
  expect(result.success).toBe(true);
  expect(result.data.contactId).toBe(contactId);
  expect(result.data.isNewContact).toBe(true);
}

export function expectDuplicateConfirmationResult(result: any) {
  expect(result.success).toBe(true);
  expect(result.data.requiresConfirmation).toBe(true);
  expect(result.data.confirmationData).toBeDefined();
  expect(result.data.confirmationData.duplicates).toBeDefined();
}

export function expectErrorResult(result: any, errorMessage?: string) {
  expect(result.success).toBe(false);
  if (errorMessage) {
    expect(result.error).toContain(errorMessage);
  }
}

// Test data generators
export function generateRandomContactData(): StreamlinedContactData {
  const id = Math.random().toString(36).substr(2, 9);
  return {
    firstName: `TestFirst${id}`,
    lastName: `TestLast${id}`,
    emails: [{ value: `test${id}@example.com`, isPrimary: true }],
    jobTitle: `Test Job ${id}`,
    company: `Test Company ${id}`
  };
}

export function generateInternationalContactData(): StreamlinedContactData {
  const variants = [
    {
      firstName: 'José María',
      lastName: 'García-Rodríguez',
      emails: [{ value: 'jose.garcia@empresa.es', isPrimary: true }],
      company: 'Empresa Española S.L.'
    },
    {
      firstName: '王小明',
      lastName: 'Wang',
      emails: [{ value: 'xiaoming.wang@company.cn', isPrimary: true }],
      company: '北京科技有限公司'
    },
    {
      firstName: 'Müller',
      lastName: 'Schmidt-Hoffmann',
      emails: [{ value: 'mueller@deutsche-firma.de', isPrimary: true }],
      company: 'Deutsche Technologie GmbH'
    }
  ];

  return variants[Math.floor(Math.random() * variants.length)];
}

export function generateMaliciousContactData(): StreamlinedContactData {
  return {
    firstName: '<script>alert("xss")</script>',
    lastName: 'DROP TABLE contacts; --',
    emails: [{ value: 'evil@<script>alert(1)</script>.com', isPrimary: true }],
    company: '${process.env.SECRET_KEY}',
    jobTitle: 'eval("malicious code")',
    notes: 'javascript:void(0)'
  };
}

// Timing helpers for async operations
export function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function waitForCondition(
  condition: () => boolean | Promise<boolean>,
  timeout: number = 5000,
  interval: number = 100
): Promise<void> {
  const start = Date.now();

  while (Date.now() - start < timeout) {
    if (await condition()) {
      return;
    }
    await delay(interval);
  }

  throw new Error(`Condition not met within ${timeout}ms`);
}

// Mock data for specific test cases
export const mockDuplicateData = {
  rogerFederer: {
    id: 'roger-federer-existing',
    first_name: 'Roger',
    last_name: 'Federer',
    email: 'roger.federer@atp.com',
    job_title: 'Tennis Player',
    company: 'ATP',
    confidence: 97
  },

  exactMatch: {
    id: 'exact-match-123',
    first_name: 'Roger',
    last_name: 'Fedrer',
    email: 'roger.fedrer@example.com',
    confidence: 100
  },

  weakMatch: {
    id: 'weak-match-123',
    first_name: 'Roger',
    last_name: 'Smith',
    confidence: 75
  }
};

export const mockValidationErrors = {
  emptyFields: {
    firstName: 'First name is required',
    lastName: 'Last name is required'
  },

  invalidEmail: {
    'email-0': 'Invalid email format'
  },

  invalidPhone: {
    'phone-0': 'Phone number too short'
  }
};