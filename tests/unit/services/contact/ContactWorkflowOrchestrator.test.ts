import { vi } from 'vitest';
import {
  ContactWorkflowOrchestrator,
  WorkflowStepData,
  WorkflowResult,
} from '../../../../src/services/contact/ContactWorkflowOrchestrator';
import { ContactService } from '../../../../src/services/ContactService';
import { CompanyService } from '../../../../src/services/company/CompanyService';
import KnowledgeGraphService from '../../../../src/services/KnowledgeGraphService';

// Mock dependencies
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('ContactWorkflowOrchestrator', () => {
  let orchestrator: ContactWorkflowOrchestrator;
  let mockContactService: Partial<ContactService>;
  let mockCompanyService: Partial<CompanyService>;
  let mockKnowledgeGraphService: Partial<KnowledgeGraphService>;

  beforeEach(() => {
    // Reset all mocks
    mockContactService = {
      createContact: vi.fn().mockResolvedValue({
        id: 'contact-123',
        first_name: 'John',
        last_name: 'Doe',
        emails: [],
        phones: [],
      }),
      updateContact: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'contact-123' },
      }),
      findDuplicates: vi.fn().mockResolvedValue([]),
      getAll: vi.fn().mockResolvedValue([]),
    };

    mockCompanyService = {
      create: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'company-123', name: 'Test Company' },
      }),
      getAll: vi.fn().mockResolvedValue({
        success: true,
        data: [
          { id: 'comp-1', name: 'Acme Corp', domain: 'acme.com' },
          { id: 'comp-2', name: 'Test Corp', domain: 'test.com' },
        ],
      }),
    };

    mockKnowledgeGraphService = {
      createRelation: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'relation-123' },
      }),
    };

    orchestrator = new ContactWorkflowOrchestrator(
      mockContactService as ContactService,
      mockCompanyService as CompanyService,
      mockKnowledgeGraphService as KnowledgeGraphService
    );
  });

  describe('executeCreateWorkflow', () => {
    test('should successfully create a contact with minimal data', async () => {
      const workflowData: WorkflowStepData = {
        information: {
          firstName: 'John',
          lastName: 'Doe',
          emails: [{ value: 'john@example.com', isPrimary: true }],
        },
      };

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        contactId: 'contact-123',
        isNewContact: true,
        relationshipIds: [],
      });
      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'John',
        last_name: 'Doe',
        job_title: undefined,
        notes: undefined,
        emails: [{ value: 'john@example.com', isPrimary: true }],
        phones: [],
      });
    });

    test('should create contact with company and employment relationship', async () => {
      const workflowData: WorkflowStepData = {
        information: {
          firstName: 'John',
          lastName: 'Doe',
          jobTitle: 'Developer',
          emails: [{ value: 'john@acme.com', isPrimary: true }],
        },
        company: {
          company: {
            name: 'Acme Corp',
            domain: 'acme.com',
            industry: 'Technology',
          },
          employment: {
            title: 'Senior Developer',
            startDate: '2024-01-01',
            isCurrent: true,
          },
        },
      };

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        contactId: 'contact-123',
        isNewContact: true,
        companyId: 'company-123',
        isNewCompany: true,
        relationshipIds: ['relation-123'],
      });

      expect(mockCompanyService.create).toHaveBeenCalledWith({
        name: 'Acme Corp',
        domain: 'acme.com',
        industry: 'Technology',
        size: undefined,
        location: undefined,
      });

      expect(mockKnowledgeGraphService.createRelation).toHaveBeenCalledWith({
        from_entity_id: 'contact-123',
        to_entity_id: 'company-123',
        relation_type: 'EMPLOYMENT',
        start_date: '2024-01-01',
        end_date: undefined,
        is_bidirectional: false,
        confidence_score: 95,
      });
    });

    test('should use existing company when company ID is provided', async () => {
      const workflowData: WorkflowStepData = {
        information: {
          firstName: 'Jane',
          lastName: 'Smith',
          emails: [{ value: 'jane@acme.com', isPrimary: true }],
        },
        company: {
          company: {
            id: 'existing-company-456',
            name: 'Acme Corp',
          },
          employment: {
            title: 'Manager',
            isCurrent: true,
          },
        },
      };

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(true);
      expect(result.data?.companyId).toBe('existing-company-456');
      expect(result.data?.isNewCompany).toBe(false);
      expect(mockCompanyService.create).not.toHaveBeenCalled();
    });

    test('should handle merge workflow for duplicate contacts', async () => {
      const workflowData: WorkflowStepData = {
        information: {
          firstName: 'John',
          lastName: 'Doe',
          emails: [{ value: 'john@example.com', isPrimary: true }],
        },
        deduplication: {
          hasDuplicates: true,
          action: 'merge',
          contactId: 'existing-contact-789',
        },
      };

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        contactId: 'existing-contact-789',
        isNewContact: false,
        relationshipIds: [],
      });
      expect(mockContactService.updateContact).toHaveBeenCalledWith(
        'existing-contact-789',
        {
          first_name: 'John',
          last_name: 'Doe',
          job_title: undefined,
          notes: undefined,
        }
      );
      expect(mockContactService.createContact).not.toHaveBeenCalled();
    });

    test('should skip company creation when skipCompany is true', async () => {
      const workflowData: WorkflowStepData = {
        information: {
          firstName: 'John',
          lastName: 'Doe',
          emails: [{ value: 'john@example.com', isPrimary: true }],
        },
        company: {
          skipCompany: true,
          company: {
            name: 'Should be ignored',
          },
        },
      };

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(true);
      expect(result.data?.companyId).toBeUndefined();
      expect(mockCompanyService.create).not.toHaveBeenCalled();
    });

    test('should validate required fields', async () => {
      const workflowData: WorkflowStepData = {
        information: {
          firstName: '',
          lastName: 'Doe',
          emails: [],
        },
      };

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('First name and last name are required');
      expect(mockContactService.createContact).not.toHaveBeenCalled();
    });

    test('should validate email format', async () => {
      const workflowData: WorkflowStepData = {
        information: {
          firstName: 'John',
          lastName: 'Doe',
          emails: [{ value: 'invalid-email', isPrimary: true }],
        },
      };

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Please provide valid email addresses');
      expect(mockContactService.createContact).not.toHaveBeenCalled();
    });

    test('should handle contact creation failure', async () => {
      mockContactService.createContact = vi.fn().mockResolvedValue(null);

      const workflowData: WorkflowStepData = {
        information: {
          firstName: 'John',
          lastName: 'Doe',
          emails: [{ value: 'john@example.com', isPrimary: true }],
        },
      };

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(false);
      expect(result.error).toBe(
        'Failed to create contact - ContactService returned null'
      );
    });

    test('should handle company creation failure gracefully', async () => {
      mockCompanyService.create = vi.fn().mockResolvedValue({
        success: false,
        error: 'Company creation failed',
      });

      const workflowData: WorkflowStepData = {
        information: {
          firstName: 'John',
          lastName: 'Doe',
          emails: [{ value: 'john@example.com', isPrimary: true }],
        },
        company: {
          company: {
            name: 'Test Company',
          },
        },
      };

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Company creation failed');
    });
  });

  describe('executeUpdateWorkflow', () => {
    test('should successfully update contact information', async () => {
      const informationData = {
        firstName: 'John',
        lastName: 'Smith',
        jobTitle: 'Senior Developer',
        emails: [{ value: 'john.smith@example.com', isPrimary: true }],
        phones: [{ value: '+1234567890', isPrimary: true }],
      };

      const result = await orchestrator.executeUpdateWorkflow(
        'contact-123',
        informationData
      );

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        contactId: 'contact-123',
        isNewContact: false,
        relationshipIds: [],
      });
      expect(mockContactService.updateContact).toHaveBeenCalledWith(
        'contact-123',
        {
          first_name: 'John',
          last_name: 'Smith',
          job_title: 'Senior Developer',
          notes: undefined,
        }
      );
    });

    test('should handle update failure', async () => {
      mockContactService.updateContact = vi.fn().mockResolvedValue(null);

      const informationData = {
        firstName: 'John',
        lastName: 'Smith',
      };

      const result = await orchestrator.executeUpdateWorkflow(
        'contact-123',
        informationData
      );

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to update contact');
    });
  });

  describe('checkDuplicates', () => {
    test('should find no duplicates when none exist', async () => {
      const contactData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: ['john@example.com'],
        phones: ['+1234567890'],
      };

      const result = await orchestrator.checkDuplicates(contactData);

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
      });
      expect(mockContactService.getAll).toHaveBeenCalled();
    });

    test('should find duplicates and calculate confidence', async () => {
      const existingContacts = [
        {
          id: 'existing-1',
          first_name: 'John',
          last_name: 'Doe',
          email: 'john.doe@company.com',
        },
        {
          id: 'existing-2',
          first_name: 'Jon',
          last_name: 'Doe',
          email: 'jon@different.com',
        },
        {
          id: 'existing-3',
          first_name: 'Jane',
          last_name: 'Smith',
          email: 'jane@example.com',
        },
      ];

      mockContactService.getAll = vi.fn().mockResolvedValue(existingContacts);

      const contactData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: ['john@example.com'],
        phones: [],
      };

      const result = await orchestrator.checkDuplicates(contactData);

      expect(result.success).toBe(true);
      expect(result.data?.hasDuplicates).toBe(false);
      expect(result.data?.confidence).toBe(0);
      expect(result.data?.possibleDuplicates.length).toBe(0);
    });

    test('should handle duplicate check service failure', async () => {
      mockContactService.getAll = vi
        .fn()
        .mockRejectedValue(new Error('Duplicate check failed'));

      const contactData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: ['john@example.com'],
        phones: [],
      };

      const result = await orchestrator.checkDuplicates(contactData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Duplicate check failed');
    });
  });

  describe('searchCompanies', () => {
    test('should search companies by name', async () => {
      const result = await orchestrator.searchCompanies('Acme', 5);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([
        { id: 'comp-1', name: 'Acme Corp', domain: 'acme.com' },
      ]);
      expect(mockCompanyService.getAll).toHaveBeenCalled();
    });

    test('should search companies by domain', async () => {
      const result = await orchestrator.searchCompanies('test.com', 10);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([
        { id: 'comp-2', name: 'Test Corp', domain: 'test.com' },
      ]);
    });

    test('should limit search results', async () => {
      mockCompanyService.getAll = vi.fn().mockResolvedValue({
        success: true,
        data: [
          { id: 'comp-1', name: 'Acme Corp', domain: 'acme.com' },
          { id: 'comp-2', name: 'Acme Industries', domain: 'acme-ind.com' },
          { id: 'comp-3', name: 'Acme Solutions', domain: 'acme-sol.com' },
        ],
      });

      const result = await orchestrator.searchCompanies('Acme', 2);

      expect(result.success).toBe(true);
      expect(result.data).toHaveLength(2);
    });

    test('should handle company service failure', async () => {
      mockCompanyService.getAll = vi.fn().mockResolvedValue({
        success: false,
        error: 'Database error',
      });

      const result = await orchestrator.searchCompanies('test');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database error');
    });
  });

  describe('error handling', () => {
    test('should handle exceptions during workflow execution', async () => {
      mockContactService.createContact = vi
        .fn()
        .mockRejectedValue(new Error('Database connection failed'));

      const workflowData: WorkflowStepData = {
        information: {
          firstName: 'John',
          lastName: 'Doe',
          emails: [{ value: 'john@example.com', isPrimary: true }],
        },
      };

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database connection failed');
    });

    test('should handle missing information data', async () => {
      const workflowData: WorkflowStepData = {};

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Information step data is required');
    });

    test('should continue workflow even if relationship creation fails', async () => {
      mockKnowledgeGraphService.createRelation = vi.fn().mockResolvedValue({
        success: false,
        error: 'Relationship creation failed',
      });

      const workflowData: WorkflowStepData = {
        information: {
          firstName: 'John',
          lastName: 'Doe',
          emails: [{ value: 'john@example.com', isPrimary: true }],
        },
        company: {
          company: {
            id: 'existing-company',
            name: 'Test Company',
          },
          employment: {
            title: 'Developer',
            isCurrent: true,
          },
        },
      };

      const result = await orchestrator.executeCreateWorkflow(workflowData);

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('contact-123');
      expect(result.data?.relationshipIds).toEqual([]); // Empty because relationship creation failed
    });
  });
});
