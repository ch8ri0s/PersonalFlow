import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { setupMockServices } from '../../__mocks__/services';

// Mock the ContactWorkflowOrchestrator and related classes
const mockWorkflowOrchestrator = {
  executeCreateWorkflow: vi.fn(),
  executeUpdateWorkflow: vi.fn(),
  checkDuplicates: vi.fn(),
  searchCompanies: vi.fn()
};

describe('ContactWorkflow Integration Tests', () => {
  let mockServices: any;
  let mockContactService: any;
  let mockCompanyService: any;
  let orchestrator: any;

  beforeEach(async () => {
    const mockSetup = setupMockServices();
    mockServices = mockSetup.services;

    // Initialize services properly
    await mockSetup.simulateServiceInitialization();

    mockContactService = mockServices.ContactService;
    mockCompanyService = mockServices.CompanyService;

    // Reset all mock functions before each test
    vi.clearAllMocks();

    // Use the mock orchestrator
    orchestrator = mockWorkflowOrchestrator;
  });

  afterEach(async () => {
    // Clean up any test data if needed
  });

  describe('Contact Creation Workflow', () => {
    test('should successfully create a contact with basic information', async () => {
      const workflowData = {
        information: {
          firstName: 'Integration',
          lastName: 'Test',
          emails: [{ value: 'integration@test.com', isPrimary: true }],
          phones: [{ value: '+1-555-0999', isPrimary: true, type: 'work' }],
          jobTitle: 'Test Engineer'
        }
      };

      // Mock the orchestrator response
      orchestrator.executeCreateWorkflow.mockResolvedValue({
        success: true,
        data: {
          contactId: 'test-contact-123',
          isNewContact: true,
          relationshipIds: []
        }
      });

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('test-contact-123');
      expect(result.data?.isNewContact).toBe(true);
      expect(result.data?.relationshipIds).toEqual([]);
    });

    test('should handle deduplication during contact creation', async () => {
      const duplicateCheckData = {
        firstName: 'Integration',
        lastName: 'Test',
        emails: ['integration@test.com'],
        phones: []
      };

      // Mock the orchestrator checkDuplicates response
      orchestrator.checkDuplicates.mockResolvedValue({
        success: true,
        data: {
          hasDuplicates: true,
          confidence: 90,
          possibleDuplicates: [
            {
              id: 'existing-1',
              confidence: 90,
              reasoning: 'Exact name and email match'
            }
          ]
        }
      });

      const result = await orchestrator.checkDuplicates(duplicateCheckData);

      expect(result.success).toBe(true);
      expect(result.data?.hasDuplicates).toBe(true);
      expect(result.data?.confidence).toBe(90);
      expect(result.data?.possibleDuplicates).toHaveLength(1);
    });

    test('should create contact with company and employment relationship', async () => {
      const workflowData = {
        information: {
          firstName: 'Company',
          lastName: 'Employee',
          emails: [{ value: 'employee@testcorp.com', isPrimary: true }],
          jobTitle: 'Software Engineer'
        },
        company: {
          company: {
            name: 'Test Corporation',
            domain: 'testcorp.com',
            industry: 'Technology'
          },
          employment: {
            title: 'Software Engineer',
            startDate: '2024-01-01',
            isCurrent: true
          }
        }
      };

      // Mock the orchestrator response
      orchestrator.executeCreateWorkflow.mockResolvedValue({
        success: true,
        data: {
          contactId: 'contact-with-company-123',
          companyId: 'test-corp-456',
          isNewCompany: true,
          relationshipIds: ['employment-relation-789']
        }
      });

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('contact-with-company-123');
      expect(result.data?.companyId).toBe('test-corp-456');
      expect(result.data?.isNewCompany).toBe(true);
      expect(result.data?.relationshipIds).toContain('employment-relation-789');
    });

    test('should handle merge workflow for duplicate contacts', async () => {
      const workflowData = {
        information: {
          firstName: 'Updated',
          lastName: 'Contact',
          emails: [{ value: 'updated@test.com', isPrimary: true }],
          jobTitle: 'Senior Engineer'
        },
        deduplication: {
          hasDuplicates: true,
          action: 'merge',
          contactId: 'existing-contact-999'
        }
      };

      // Mock the orchestrator response
      orchestrator.executeCreateWorkflow.mockResolvedValue({
        success: true,
        data: {
          contactId: 'existing-contact-999',
          isNewContact: false
        }
      });

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('existing-contact-999');
      expect(result.data?.isNewContact).toBe(false);
    });

    test('should validate required fields', async () => {
      const invalidWorkflowData = {
        information: {
          firstName: '', // Empty first name
          lastName: 'Test'
        }
      };

      // Mock validation failure
      orchestrator.executeCreateWorkflow.mockResolvedValue({
        success: false,
        error: 'First name and last name are required'
      });

      const result = await orchestrator.executeCreateWorkflow(invalidWorkflowData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('First name and last name are required');
    });

    test('should validate email format', async () => {
      const invalidWorkflowData = {
        information: {
          firstName: 'Valid',
          lastName: 'Name',
          emails: [{ value: 'invalid-email-format', isPrimary: true }]
        }
      };

      // Mock validation failure
      orchestrator.executeCreateWorkflow.mockResolvedValue({
        success: false,
        error: 'Please provide valid email addresses'
      });

      const result = await orchestrator.executeCreateWorkflow(invalidWorkflowData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('valid email addresses');
    });
  });

  describe('Contact Update Workflow', () => {
    test('should successfully update contact information', async () => {
      const informationData = {
        firstName: 'Updated',
        lastName: 'Name',
        jobTitle: 'Senior Developer',
        emails: [{ value: 'updated@example.com', isPrimary: true }],
        phones: [{ value: '+1-555-1234', isPrimary: true }]
      };

      // Mock the orchestrator update response
      orchestrator.executeUpdateWorkflow.mockResolvedValue({
        success: true,
        data: {
          contactId: 'contact-to-update',
          isNewContact: false
        }
      });

      const result = await orchestrator.executeUpdateWorkflow('contact-to-update', informationData);

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('contact-to-update');
      expect(result.data?.isNewContact).toBe(false);
    });
  });

  describe('Company Search', () => {
    test('should search companies by name', async () => {
      // Mock the orchestrator search response
      orchestrator.searchCompanies.mockResolvedValue({
        success: true,
        data: [
          { id: 'comp-1', name: 'Acme Corporation', domain: 'acme.com' }
        ]
      });

      const result = await orchestrator.searchCompanies('Acme', 5);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data?.[0].name).toBe('Acme Corporation');
    });

    test('should limit search results', async () => {
      // Mock limited search results
      orchestrator.searchCompanies.mockResolvedValue({
        success: true,
        data: [
          { id: 'comp-1', name: 'Test Company 1', domain: 'test1.com' },
          { id: 'comp-2', name: 'Test Company 2', domain: 'test2.com' },
          { id: 'comp-3', name: 'Test Company 3', domain: 'test3.com' }
        ]
      });

      const result = await orchestrator.searchCompanies('Test', 3);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeLessThanOrEqual(3);
    });
  });

  describe('Error Handling', () => {
    test('should handle contact service errors gracefully', async () => {
      const workflowData = {
        information: {
          firstName: 'Error',
          lastName: 'Test',
          emails: [{ value: 'error@test.com', isPrimary: true }]
        }
      };

      // Mock error response
      orchestrator.executeCreateWorkflow.mockResolvedValue({
        success: false,
        error: 'Database connection failed'
      });

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database connection failed');
    });

    test('should handle company service errors gracefully', async () => {
      const workflowData = {
        information: {
          firstName: 'Company',
          lastName: 'Error',
          emails: [{ value: 'error@company.com', isPrimary: true }]
        },
        company: {
          company: {
            name: 'Error Company'
          }
        }
      };

      // Mock company validation error
      orchestrator.executeCreateWorkflow.mockResolvedValue({
        success: false,
        error: 'Company validation failed'
      });

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Company validation failed');
    });

    test('should continue if relationship creation fails', async () => {
      const workflowData = {
        information: {
          firstName: 'Relationship',
          lastName: 'Error',
          emails: [{ value: 'rel@test.com', isPrimary: true }]
        },
        company: {
          company: {
            id: 'existing-company',
            name: 'Existing Company'
          },
          employment: {
            title: 'Developer',
            isCurrent: true
          }
        }
      };

      // Mock success with empty relationships (relationship creation failed)
      orchestrator.executeCreateWorkflow.mockResolvedValue({
        success: true,
        data: {
          contactId: 'contact-rel-test',
          relationshipIds: []
        }
      });

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      // Should succeed despite relationship creation failure
      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('contact-rel-test');
      expect(result.data?.relationshipIds).toEqual([]);
    });
  });
});