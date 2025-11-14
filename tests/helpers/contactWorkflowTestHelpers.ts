/**
 * Test Helpers for Contact Workflow Validation
 *
 * Specialized helpers for testing the critical contact creation issues
 * and ensuring proper data flow through the streamlined workflow.
 */

import { vi } from 'vitest';
import { StreamlinedContactData, WorkflowOptions } from '../../src/services/contact/StreamlinedContactWorkflow';

/**
 * Create valid test contact data with proper structure
 */
export function createTestContactData(overrides: Partial<StreamlinedContactData> = {}): StreamlinedContactData {
  return {
    firstName: 'John',
    lastName: 'Doe',
    jobTitle: 'Software Engineer',
    company: 'Tech Corp',
    notes: 'Test contact notes',
    emails: [
      { value: 'john.doe@techcorp.com', isPrimary: true },
      { value: 'john@personal.com', isPrimary: false }
    ],
    phones: [
      { value: '+1-555-123-4567', isPrimary: true, type: 'work' },
      { value: '+1-555-987-6543', isPrimary: false, type: 'mobile' }
    ],
    linkedinUrl: 'https://linkedin.com/in/johndoe',
    meetingIds: [
      { meetingId: '123-456-789', platform: 'zoom', isPrimary: true }
    ],
    ...overrides
  };
}

/**
 * Create test workflow options with specific scenarios
 */
export function createTestWorkflowOptions(scenario: 'default' | 'no-dedup' | 'background' | 'aggressive-merge' = 'default'): WorkflowOptions {
  const baseOptions: WorkflowOptions = {
    skipDuplicateCheck: false,
    skipCompanyExtraction: false,
    backgroundMode: false,
    createMissingCompanies: true,
    showConfirmation: true,
    duplicateThreshold: 85,
    autoMergeThreshold: 98
  };

  switch (scenario) {
    case 'no-dedup':
      return { ...baseOptions, skipDuplicateCheck: true };

    case 'background':
      return { ...baseOptions, backgroundMode: true, showConfirmation: false };

    case 'aggressive-merge':
      return { ...baseOptions, duplicateThreshold: 70, autoMergeThreshold: 80 };

    default:
      return baseOptions;
  }
}

/**
 * Create mock services with realistic behavior
 */
export function createMockServices() {
  const mockContactService = {
    createContact: vi.fn().mockResolvedValue({ id: 'contact-123' }),
    getAll: vi.fn().mockResolvedValue({ success: true, data: [] }),
    findById: vi.fn(),
    update: vi.fn(),
    delete: vi.fn()
  };

  const mockCompanyService = {
    findByName: vi.fn().mockResolvedValue(null),
    create: vi.fn().mockResolvedValue({ id: 'company-456', name: 'Tech Corp' }),
    getAll: vi.fn()
  };

  const mockKnowledgeGraph = {
    createNode: vi.fn().mockResolvedValue({ id: 'node-789' }),
    createRelationship: vi.fn().mockResolvedValue({ id: 'rel-012' }),
    query: vi.fn()
  };

  const mockDeduplicationService = {
    checkForDuplicates: vi.fn().mockResolvedValue({
      hasDuplicates: false,
      confidence: 0,
      possibleDuplicates: [],
      reasoning: 'No duplicates found'
    }),
    initialize: vi.fn()
  };

  return {
    mockContactService,
    mockCompanyService,
    mockKnowledgeGraph,
    mockDeduplicationService
  };
}

/**
 * Create test scenarios for duplicate detection
 */
export function createDuplicateScenarios() {
  return {
    noDuplicates: {
      hasDuplicates: false,
      confidence: 0,
      possibleDuplicates: [],
      reasoning: 'No similar contacts found'
    },

    lowConfidenceDuplicate: {
      hasDuplicates: true,
      confidence: 75,
      possibleDuplicates: [
        {
          id: 'existing-1',
          name: 'John Smith',
          email: 'john.smith@different.com',
          confidence: 75,
          matchingFields: ['firstName']
        }
      ],
      reasoning: 'Similar first name but different last name and email'
    },

    mediumConfidenceDuplicate: {
      hasDuplicates: true,
      confidence: 90,
      possibleDuplicates: [
        {
          id: 'existing-2',
          name: 'John Doe',
          email: 'john.doe@different.com',
          confidence: 90,
          matchingFields: ['firstName', 'lastName']
        }
      ],
      reasoning: 'Exact name match but different email domain'
    },

    highConfidenceDuplicate: {
      hasDuplicates: true,
      confidence: 95,
      possibleDuplicates: [
        {
          id: 'existing-3',
          name: 'John Doe',
          email: 'john.doe@techcorp.com',
          confidence: 95,
          matchingFields: ['firstName', 'lastName', 'email']
        }
      ],
      reasoning: 'Exact name and email match'
    },

    veryHighConfidenceDuplicate: {
      hasDuplicates: true,
      confidence: 99,
      possibleDuplicates: [
        {
          id: 'existing-4',
          name: 'John Doe',
          email: 'john.doe@techcorp.com',
          phone: '+1-555-123-4567',
          confidence: 99,
          matchingFields: ['firstName', 'lastName', 'email', 'phone']
        }
      ],
      reasoning: 'Exact match on name, email, and phone'
    }
  };
}

/**
 * Validate contact data structure integrity
 */
export function validateContactDataStructure(contactData: any): { isValid: boolean; errors: string[] } {
  const errors: string[] = [];

  // Required fields
  if (!contactData.firstName?.trim()) {
    errors.push('firstName is required');
  }
  if (!contactData.lastName?.trim()) {
    errors.push('lastName is required');
  }

  // Email array validation
  if (contactData.emails && Array.isArray(contactData.emails)) {
    contactData.emails.forEach((email: any, index: number) => {
      if (!email?.value?.trim()) {
        errors.push(`emails[${index}].value is required`);
      }
      if (email?.value && !isValidEmail(email.value)) {
        errors.push(`emails[${index}].value is not a valid email format`);
      }
      if (typeof email?.isPrimary !== 'boolean') {
        errors.push(`emails[${index}].isPrimary must be boolean`);
      }
    });

    // Check for multiple primary emails
    const primaryEmails = contactData.emails.filter((e: any) => e?.isPrimary === true);
    if (primaryEmails.length > 1) {
      errors.push('Only one email can be marked as primary');
    }
  }

  // Phone array validation
  if (contactData.phones && Array.isArray(contactData.phones)) {
    contactData.phones.forEach((phone: any, index: number) => {
      if (!phone?.value?.trim()) {
        errors.push(`phones[${index}].value is required`);
      }
      if (typeof phone?.isPrimary !== 'boolean') {
        errors.push(`phones[${index}].isPrimary must be boolean`);
      }
    });

    // Check for multiple primary phones
    const primaryPhones = contactData.phones.filter((p: any) => p?.isPrimary === true);
    if (primaryPhones.length > 1) {
      errors.push('Only one phone can be marked as primary');
    }
  }

  return {
    isValid: errors.length === 0,
    errors
  };
}

/**
 * Mock the contact creation workflow result for specific scenarios
 */
export function createWorkflowResult(
  scenario: 'success' | 'duplicate-confirmation' | 'error',
  contactId: string = 'contact-123'
) {
  switch (scenario) {
    case 'success':
      return {
        success: true,
        data: {
          success: true,
          contactId,
          isNewContact: true,
          companyId: 'company-456',
          isNewCompany: false,
          duplicateAction: 'none',
          companyAction: 'linked'
        }
      };

    case 'duplicate-confirmation':
      return {
        success: true,
        data: {
          success: true,
          contactId: '',
          isNewContact: false,
          requiresConfirmation: true,
          confirmationData: {
            duplicates: [
              {
                id: 'existing-1',
                name: 'John Doe',
                confidence: 92,
                email: 'john.doe@company.com'
              }
            ]
          }
        }
      };

    case 'error':
      return {
        success: false,
        error: 'Failed to create contact'
      };

    default:
      throw new Error(`Unknown scenario: ${scenario}`);
  }
}

/**
 * Debug helper to trace workflow execution
 */
export function createWorkflowDebugTracer() {
  const calls: Array<{ method: string; args: any[]; timestamp: number }> = [];

  const tracer = {
    trace(method: string, ...args: any[]) {
      calls.push({
        method,
        args,
        timestamp: Date.now()
      });
    },

    getCalls() {
      return [...calls];
    },

    getCallsForMethod(method: string) {
      return calls.filter(call => call.method === method);
    },

    clear() {
      calls.length = 0;
    },

    getExecutionSummary() {
      const summary = calls.reduce((acc, call) => {
        acc[call.method] = (acc[call.method] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);

      return {
        totalCalls: calls.length,
        methodCounts: summary,
        duration: calls.length > 0 ? calls[calls.length - 1].timestamp - calls[0].timestamp : 0
      };
    }
  };

  return tracer;
}

/**
 * Simple email validation helper
 */
function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Test data generators for edge cases
 */
export const edgeCaseGenerators = {
  emptyContact: () => createTestContactData({
    firstName: '',
    lastName: '',
    emails: [],
    phones: []
  }),

  contactWithInvalidEmails: () => createTestContactData({
    emails: [
      { value: 'not-an-email', isPrimary: true },
      { value: 'also@invalid', isPrimary: false }
    ]
  }),

  contactWithManyMethods: () => createTestContactData({
    emails: Array.from({ length: 10 }, (_, i) => ({
      value: `email${i}@example.com`,
      isPrimary: i === 0
    })),
    phones: Array.from({ length: 5 }, (_, i) => ({
      value: `+1-555-${i.toString().padStart(3, '0')}-0000`,
      isPrimary: i === 0,
      type: i % 2 === 0 ? 'work' : 'mobile'
    }))
  }),

  contactWithSpecialCharacters: () => createTestContactData({
    firstName: 'François',
    lastName: 'O\'Brien-Smith',
    company: 'Müller & Associates',
    notes: 'Notes with émojis 🎉 and special chars: &<>"\''
  }),

  contactWithLongData: () => createTestContactData({
    firstName: 'A'.repeat(100),
    lastName: 'B'.repeat(100),
    notes: 'X'.repeat(1000),
    company: 'Very Long Company Name That Exceeds Normal Limits'.repeat(5)
  })
};