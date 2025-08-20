import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { ContactWorkflowOrchestrator, WorkflowStepData } from '../../../src/services/contact/ContactWorkflowOrchestrator';
import { ContactService } from '../../../src/services/ContactService';
import { CompanyService } from '../../../src/services/company/CompanyService';
import KnowledgeGraphService from '../../../src/services/KnowledgeGraphService';
import { ContactDeduplicationService } from '../../../src/services/contact/ContactDeduplicationService';
import { PromptManager } from '../../../src/services/PromptManager';
import AIService from '../../../src/services/AIService';
import { logger } from '../../../src/utils/logger';

describe('ContactWorkflow Integration Tests', () => {
  let orchestrator: ContactWorkflowOrchestrator;
  let contactService: ContactService;
  let companyService: CompanyService;
  let knowledgeGraphService: KnowledgeGraphService;
  let deduplicationService: ContactDeduplicationService;

  beforeEach(async () => {
    // Mock logger to reduce noise in tests
    (logger as any).info = () => {};
    (logger as any).debug = () => {};
    (logger as any).warn = () => {};
    (logger as any).error = () => {};

    // Create real service instances for integration testing
    contactService = new ContactService({} as any, {} as any, {} as any);
    companyService = new CompanyService({} as any);
    knowledgeGraphService = new KnowledgeGraphService({} as any);

    // Create deduplication service with proper mocks
    const mockPromptManager = {
      isInitialized: () => true,
      initialize: async () => {},
      getPrompt: async () => 'CONFIDENCE_THRESHOLD: 85\nTest prompt...'
    } as any;

    const mockAIService = {
      generateResponse: async () => ({
        success: true,
        data: {
          response: JSON.stringify({
            duplicates: [],
            confidence: 0,
            reasoning: 'No duplicates found'
          })
        }
      })
    } as any;

    deduplicationService = new ContactDeduplicationService(
      mockPromptManager,
      mockAIService,
      contactService
    );

    orchestrator = new ContactWorkflowOrchestrator(
      contactService,
      companyService,
      knowledgeGraphService,
      deduplicationService
    );
  });

  afterEach(async () => {
    // Clean up any test data if needed
  });

  describe('Contact Creation Workflow', () => {
    test('should successfully create a contact with basic information', async () => {
      const workflowData: WorkflowStepData = {
        information: {
          firstName: 'Integration',
          lastName: 'Test',
          emails: [{ value: 'integration@test.com', isPrimary: true }],
          phones: [{ value: '+1-555-0999', isPrimary: true, type: 'work' }],
          jobTitle: 'Test Engineer'
        }
      };

      // Mock the contactService.createContact method
      const mockContact = {
        id: 'test-contact-123',
        first_name: 'Integration',
        last_name: 'Test',
        emails: [],
        phones: []
      };
      contactService.createContact = async () => mockContact;

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('test-contact-123');
      expect(result.data?.isNewContact).toBe(true);
      expect(result.data?.relationshipIds).toEqual([]);
    });

    test('should handle deduplication during contact creation', async () => {
      // Setup existing contacts for deduplication test
      contactService.getAll = async () => [
        {
          id: 'existing-1',
          first_name: 'Integration',
          last_name: 'Test',
          email: 'integration@test.com',
          created_at: Date.now()
        }
      ];

      // Mock deduplication to find a duplicate
      const mockDeduplicationService = {
        checkForDuplicates: async () => ({
          hasDuplicates: true,
          confidence: 90,
          duplicateContacts: [
            {
              id: 'existing-1',
              confidence: 90,
              reasoning: 'Exact name and email match'
            }
          ],
          reasoning: 'High confidence duplicate found'
        })
      } as any;

      const orchestratorWithDedup = new ContactWorkflowOrchestrator(
        contactService,
        companyService,
        knowledgeGraphService,
        mockDeduplicationService
      );

      const duplicateCheckData = {
        firstName: 'Integration',
        lastName: 'Test',
        emails: ['integration@test.com'],
        phones: []
      };

      const result = await orchestratorWithDedup.checkDuplicates(duplicateCheckData);

      expect(result.success).toBe(true);
      expect(result.data?.hasDuplicates).toBe(true);
      expect(result.data?.confidence).toBe(90);
      expect(result.data?.possibleDuplicates).toHaveLength(1);
    });

    test('should create contact with company and employment relationship', async () => {
      const workflowData: WorkflowStepData = {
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

      // Mock services
      contactService.createContact = async () => ({
        id: 'contact-with-company-123',
        first_name: 'Company',
        last_name: 'Employee',
        emails: [],
        phones: []
      });

      companyService.create = async () => ({
        success: true,
        data: { id: 'test-corp-456', name: 'Test Corporation' }
      });

      knowledgeGraphService.createRelation = async () => ({
        success: true,
        data: { id: 'employment-relation-789' }
      });

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('contact-with-company-123');
      expect(result.data?.companyId).toBe('test-corp-456');
      expect(result.data?.isNewCompany).toBe(true);
      expect(result.data?.relationshipIds).toContain('employment-relation-789');
    });

    test('should handle merge workflow for duplicate contacts', async () => {
      const workflowData: WorkflowStepData = {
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

      // Mock update method
      contactService.updateContact = async () => ({
        success: true,
        data: { id: 'existing-contact-999' }
      });

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('existing-contact-999');
      expect(result.data?.isNewContact).toBe(false);
    });

    test('should validate required fields', async () => {
      const invalidWorkflowData: WorkflowStepData = {
        information: {
          firstName: '', // Empty first name
          lastName: 'Test'
        }
      };

      const result = await orchestrator.executeCreateWorkflow(invalidWorkflowData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('First name and last name are required');
    });

    test('should validate email format', async () => {
      const invalidWorkflowData: WorkflowStepData = {
        information: {
          firstName: 'Valid',
          lastName: 'Name',
          emails: [{ value: 'invalid-email-format', isPrimary: true }]
        }
      };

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

      // Mock update method
      contactService.updateContact = async () => ({
        success: true,
        data: { id: 'contact-to-update' }
      });

      const result = await orchestrator.executeUpdateWorkflow('contact-to-update', informationData);

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('contact-to-update');
      expect(result.data?.isNewContact).toBe(false);
    });
  });

  describe('Company Search', () => {
    test('should search companies by name', async () => {
      // Mock company data
      companyService.getAll = async () => ({
        success: true,
        data: [
          { id: 'comp-1', name: 'Acme Corporation', domain: 'acme.com' },
          { id: 'comp-2', name: 'Test Company', domain: 'test.com' },
          { id: 'comp-3', name: 'Another Corp', domain: 'another.com' }
        ]
      });

      const result = await orchestrator.searchCompanies('Acme', 5);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(1);
      expect(result.data?.[0].name).toBe('Acme Corporation');
    });

    test('should limit search results', async () => {
      // Mock many companies
      const manyCompanies = Array.from({ length: 10 }, (_, i) => ({
        id: `comp-${i}`,
        name: `Test Company ${i}`,
        domain: `test${i}.com`
      }));

      companyService.getAll = async () => ({
        success: true,
        data: manyCompanies
      });

      const result = await orchestrator.searchCompanies('Test', 3);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBeLessThanOrEqual(3);
    });
  });

  describe('Error Handling', () => {
    test('should handle contact service errors gracefully', async () => {
      const workflowData: WorkflowStepData = {
        information: {
          firstName: 'Error',
          lastName: 'Test',
          emails: [{ value: 'error@test.com', isPrimary: true }]
        }
      };

      // Mock contact creation to fail
      contactService.createContact = async () => {
        throw new Error('Database connection failed');
      };

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database connection failed');
    });

    test('should handle company service errors gracefully', async () => {
      const workflowData: WorkflowStepData = {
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

      // Mock company creation to fail
      companyService.create = async () => ({
        success: false,
        error: 'Company validation failed'
      });

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Company validation failed');
    });

    test('should continue if relationship creation fails', async () => {
      const workflowData: WorkflowStepData = {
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

      // Mock successful contact creation but failed relationship
      contactService.createContact = async () => ({
        id: 'contact-rel-test',
        first_name: 'Relationship',
        last_name: 'Error',
        emails: [],
        phones: []
      });

      knowledgeGraphService.createRelation = async () => ({
        success: false,
        error: 'Relationship service unavailable'
      });

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      // Should succeed despite relationship creation failure
      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('contact-rel-test');
      expect(result.data?.relationshipIds).toEqual([]);
    });
  });
});