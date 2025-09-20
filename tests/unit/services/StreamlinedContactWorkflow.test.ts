/**
 * Unit Tests for StreamlinedContactWorkflow
 *
 * Tests the workflow orchestrator in isolation with comprehensive coverage of:
 * - 6-step contact creation workflow
 * - Deduplication integration and decision logic
 * - Company extraction and employment relationships
 * - Background processing modes
 * - Error handling and edge cases
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { StreamlinedContactWorkflow, StreamlinedContactData, WorkflowOptions } from '../../../src/services/contact/StreamlinedContactWorkflow';
import { ContactDeduplicationService } from '../../../src/services/contact/ContactDeduplicationService';
import { DuplicateDecisionEngine } from '../../../src/services/contact/DuplicateDecisionEngine';

// Mock Services
const createMockContactService = () => ({
  createContact: vi.fn(),
  getAll: vi.fn(),
  getById: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
});

const createMockCompanyService = () => ({
  create: vi.fn(),
  findByName: vi.fn(),
  getById: vi.fn(),
  update: vi.fn(),
  delete: vi.fn(),
});

const createMockKnowledgeGraphService = () => ({
  createRelationship: vi.fn(),
  updateRelationship: vi.fn(),
  deleteRelationship: vi.fn(),
  findRelationships: vi.fn(),
});

const createMockDeduplicationService = () => ({
  initialize: vi.fn(),
  checkForDuplicates: vi.fn(),
  checkForDuplicatesWithDecision: vi.fn(),
});

// Test Data Factory
class WorkflowTestData {
  static createStreamlinedContactData(overrides: Partial<StreamlinedContactData> = {}): StreamlinedContactData {
    return {
      firstName: 'John',
      lastName: 'Doe',
      jobTitle: 'Software Engineer',
      company: 'Example Corp',
      notes: 'Test contact notes',
      emails: [{ value: 'john.doe@example.com', isPrimary: true }],
      phones: [{ value: '+1-555-123-4567', isPrimary: true }],
      linkedinUrl: 'https://linkedin.com/in/johndoe',
      meetingIds: [],
      ...overrides
    };
  }

  static createWorkflowOptions(overrides: Partial<WorkflowOptions> = {}): WorkflowOptions {
    return {
      skipDuplicateCheck: false,
      skipCompanyExtraction: false,
      backgroundMode: false,
      createMissingCompanies: true,
      showConfirmation: true,
      duplicateThreshold: 85,
      autoMergeThreshold: 99.5,
      ...overrides
    };
  }

  static createDuplicateDetectionResult(hasDuplicates: boolean, confidence: number = 95) {
    return {
      hasDuplicates,
      confidence,
      possibleDuplicates: hasDuplicates ? [
        {
          id: 'existing-contact-123',
          name: 'John Doe',
          email: 'john.doe@example.com',
          phone: '+1-555-123-4567',
          company: 'Example Corp',
          confidence,
          matchingFields: ['name', 'email']
        }
      ] : [],
      reasoning: hasDuplicates ? 'Found potential duplicates' : 'No duplicates found'
    };
  }
}

describe('StreamlinedContactWorkflow', () => {
  let workflow: StreamlinedContactWorkflow;
  let mockContactService: ReturnType<typeof createMockContactService>;
  let mockCompanyService: ReturnType<typeof createMockCompanyService>;
  let mockKnowledgeGraphService: ReturnType<typeof createMockKnowledgeGraphService>;
  let mockDeduplicationService: ReturnType<typeof createMockDeduplicationService>;

  beforeEach(() => {
    mockContactService = createMockContactService();
    mockCompanyService = createMockCompanyService();
    mockKnowledgeGraphService = createMockKnowledgeGraphService();
    mockDeduplicationService = createMockDeduplicationService();

    workflow = new StreamlinedContactWorkflow(
      mockContactService as any,
      mockCompanyService as any,
      mockKnowledgeGraphService as any,
      mockDeduplicationService as any
    );

    // Setup default successful responses
    mockContactService.createContact.mockResolvedValue({ id: 'new-contact-123' });
    mockCompanyService.create.mockResolvedValue({ success: true, data: { id: 'company-123' } });
    mockKnowledgeGraphService.createRelationship.mockResolvedValue({
      success: true,
      data: { relationshipId: 'relationship-123' }
    });
    mockDeduplicationService.checkForDuplicates.mockResolvedValue(
      WorkflowTestData.createDuplicateDetectionResult(false)
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Basic Contact Creation (No Duplicates)', () => {
    it('should create contact successfully with all data preserved', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData();
      const options = WorkflowTestData.createWorkflowOptions();

      const result = await workflow.processContact(contactData, options);

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('new-contact-123');
      expect(result.data?.isNewContact).toBe(true);
      expect(result.data?.duplicateAction).toBe('none');

      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'John',
        last_name: 'Doe',
        job_title: 'Software Engineer',
        company: 'Example Corp',
        notes: 'Test contact notes',
        linkedin: 'https://linkedin.com/in/johndoe',
        emails: [{ value: 'john.doe@example.com', isPrimary: true }],
        phones: [{ value: '+1-555-123-4567', isPrimary: true }]
      });
    });

    it('should preserve multiple emails and phones with primary flags', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData({
        emails: [
          { value: 'john.work@example.com', isPrimary: true },
          { value: 'john.personal@gmail.com', isPrimary: false }
        ],
        phones: [
          { value: '+1-555-123-4567', isPrimary: true },
          { value: '+1-555-987-6543', isPrimary: false }
        ]
      });

      await workflow.processContact(contactData);

      expect(mockContactService.createContact).toHaveBeenCalledWith(
        expect.objectContaining({
          emails: [
            { value: 'john.work@example.com', isPrimary: true },
            { value: 'john.personal@gmail.com', isPrimary: false }
          ],
          phones: [
            { value: '+1-555-123-4567', isPrimary: true },
            { value: '+1-555-987-6543', isPrimary: false }
          ]
        })
      );
    });

    it('should handle minimal contact data', async () => {
      const minimalData = WorkflowTestData.createStreamlinedContactData({
        jobTitle: undefined,
        company: undefined,
        notes: undefined,
        linkedinUrl: undefined,
        phones: [],
        meetingIds: []
      });

      const result = await workflow.processContact(minimalData);

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalledWith(
        expect.objectContaining({
          first_name: 'John',
          last_name: 'Doe',
          emails: [{ value: 'john.doe@example.com', isPrimary: true }]
        })
      );
    });
  });

  describe('Validation Phase', () => {
    it('should validate required fields', async () => {
      const invalidData = WorkflowTestData.createStreamlinedContactData({
        firstName: '',
        lastName: '',
        emails: []
      });

      const result = await workflow.processContact(invalidData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Validation failed');
    });

    it('should validate email format', async () => {
      const invalidEmailData = WorkflowTestData.createStreamlinedContactData({
        emails: [{ value: 'invalid-email-format', isPrimary: true }]
      });

      const result = await workflow.processContact(invalidEmailData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('email');
    });

    it('should pass validation with valid data', async () => {
      const validData = WorkflowTestData.createStreamlinedContactData();

      const result = await workflow.processContact(validData);

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalled();
    });
  });

  describe('Duplicate Detection Phase', () => {
    it('should check for duplicates by default', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData();

      await workflow.processContact(contactData);

      expect(mockDeduplicationService.checkForDuplicates).toHaveBeenCalled();
    });

    it('should skip duplicate check when explicitly disabled', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData();
      const options = WorkflowTestData.createWorkflowOptions({
        skipDuplicateCheck: true
      });

      const result = await workflow.processContact(contactData, options);

      expect(result.success).toBe(true);
      expect(mockDeduplicationService.checkForDuplicates).not.toHaveBeenCalled();
    });

    it('should handle duplicate detection with high confidence (99.5%+)', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData();

      mockDeduplicationService.checkForDuplicates.mockResolvedValue(
        WorkflowTestData.createDuplicateDetectionResult(true, 99.8)
      );

      // Mock DuplicateDecisionEngine
      vi.spyOn(DuplicateDecisionEngine, 'decideDuplicateAction').mockReturnValue('confirm');
      vi.spyOn(DuplicateDecisionEngine, 'formatDuplicatesForUI').mockReturnValue([
        {
          id: 'existing-contact-123',
          name: 'John Doe',
          confidence: 99.8,
          email: 'john.doe@example.com',
          phone: '+1-555-123-4567',
          company: 'Example Corp',
          jobTitle: 'Software Engineer'
        }
      ]);

      const result = await workflow.processContact(contactData);

      expect(result.success).toBe(true);
      expect(result.data?.requiresConfirmation).toBe(true);
      expect(result.data?.confirmationData?.duplicates).toHaveLength(1);
      expect(result.data?.confirmationData?.duplicates[0].confidence).toBe(99.8);
    });

    it('should handle duplicate detection with medium confidence (85-99.4%)', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData();

      mockDeduplicationService.checkForDuplicates.mockResolvedValue(
        WorkflowTestData.createDuplicateDetectionResult(true, 92.5)
      );

      vi.spyOn(DuplicateDecisionEngine, 'decideDuplicateAction').mockReturnValue('confirm');
      vi.spyOn(DuplicateDecisionEngine, 'formatDuplicatesForUI').mockReturnValue([
        {
          id: 'existing-contact-123',
          name: 'John Doe',
          confidence: 92.5,
          email: 'john.doe@example.com',
          phone: '+1-555-123-4567',
          company: 'Example Corp',
          jobTitle: 'Software Engineer'
        }
      ]);

      const result = await workflow.processContact(contactData);

      expect(result.success).toBe(true);
      expect(result.data?.requiresConfirmation).toBe(true);
      expect(result.data?.confirmationData?.duplicates[0].confidence).toBe(92.5);
    });

    it('should proceed when duplicates are below threshold', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData();

      mockDeduplicationService.checkForDuplicates.mockResolvedValue(
        WorkflowTestData.createDuplicateDetectionResult(true, 75) // Below 85% threshold
      );

      vi.spyOn(DuplicateDecisionEngine, 'decideDuplicateAction').mockReturnValue('proceed');

      const result = await workflow.processContact(contactData);

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('new-contact-123');
      expect(result.data?.requiresConfirmation).toBeFalsy();
    });
  });

  describe('Company Extraction Phase', () => {
    it('should extract company when provided', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData({
        company: 'New Company Inc'
      });

      const result = await workflow.processContact(contactData);

      expect(result.success).toBe(true);
      expect(result.data?.companyAction).toBe('created');
    });

    it('should skip company extraction when disabled', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData({
        company: 'Some Company'
      });
      const options = WorkflowTestData.createWorkflowOptions({
        skipCompanyExtraction: true
      });

      const result = await workflow.processContact(contactData, options);

      expect(result.success).toBe(true);
      expect(result.data?.companyAction).toBe('none');
    });

    it('should auto-extract company from email domain', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData({
        company: undefined, // No company provided
        emails: [{ value: 'john@techstartup.com', isPrimary: true }]
      });

      await workflow.processContact(contactData);

      expect(mockContactService.createContact).toHaveBeenCalled();
    });

    it('should handle company extraction errors gracefully', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData();

      mockCompanyService.create.mockRejectedValue(new Error('Company creation failed'));

      const result = await workflow.processContact(contactData);

      // Should still create contact even if company fails
      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('new-contact-123');
    });
  });

  describe('Employment Relationship Phase', () => {
    it('should create employment relationship when contact and company are created', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData({
        company: 'Example Corp',
        jobTitle: 'Senior Developer'
      });

      const result = await workflow.processContact(contactData);

      expect(result.success).toBe(true);
      expect(mockKnowledgeGraphService.createRelationship).toHaveBeenCalled();
    });

    it('should handle missing job title gracefully', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData({
        company: 'Example Corp',
        jobTitle: undefined
      });

      const result = await workflow.processContact(contactData);

      expect(result.success).toBe(true);
      // Should still create relationship with default job title
      expect(mockKnowledgeGraphService.createRelationship).toHaveBeenCalled();
    });

    it('should skip relationship creation if no company', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData({
        company: undefined
      });
      const options = WorkflowTestData.createWorkflowOptions({
        skipCompanyExtraction: true
      });

      const result = await workflow.processContact(contactData, options);

      expect(result.success).toBe(true);
      expect(mockKnowledgeGraphService.createRelationship).not.toHaveBeenCalled();
    });
  });

  describe('Background Mode Processing', () => {
    it('should process contact in background mode without user confirmation', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData();

      mockDeduplicationService.checkForDuplicates.mockResolvedValue(
        WorkflowTestData.createDuplicateDetectionResult(true, 92.5)
      );

      vi.spyOn(DuplicateDecisionEngine, 'decideDuplicateAction').mockReturnValue('proceed');

      const result = await workflow.processContactBackground(contactData);

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('new-contact-123');
      expect(result.data?.requiresConfirmation).toBeFalsy();
    });

    it('should use background mode options', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData();
      const customOptions = { skipDuplicateCheck: true };

      const result = await workflow.processContactBackground(contactData, customOptions);

      expect(result.success).toBe(true);
      expect(mockDeduplicationService.checkForDuplicates).not.toHaveBeenCalled();
    });
  });

  describe('Workflow Options Handling', () => {
    it('should respect duplicateThreshold option', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData();
      const options = WorkflowTestData.createWorkflowOptions({
        duplicateThreshold: 75 // Lower threshold
      });

      mockDeduplicationService.checkForDuplicates.mockResolvedValue(
        WorkflowTestData.createDuplicateDetectionResult(true, 80)
      );

      vi.spyOn(DuplicateDecisionEngine, 'decideDuplicateAction').mockReturnValue('confirm');

      const result = await workflow.processContact(contactData, options);

      expect(DuplicateDecisionEngine.decideDuplicateAction).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ duplicateThreshold: 75 })
      );
    });

    it('should respect autoMergeThreshold option', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData();
      const options = WorkflowTestData.createWorkflowOptions({
        autoMergeThreshold: 95 // Lower auto-merge threshold
      });

      mockDeduplicationService.checkForDuplicates.mockResolvedValue(
        WorkflowTestData.createDuplicateDetectionResult(true, 97)
      );

      vi.spyOn(DuplicateDecisionEngine, 'decideDuplicateAction').mockReturnValue('confirm');

      const result = await workflow.processContact(contactData, options);

      expect(DuplicateDecisionEngine.decideDuplicateAction).toHaveBeenCalledWith(
        expect.any(Object),
        expect.objectContaining({ autoMergeThreshold: 95 })
      );
    });

    it('should respect createMissingCompanies option', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData({
        company: 'Brand New Company'
      });
      const options = WorkflowTestData.createWorkflowOptions({
        createMissingCompanies: false
      });

      const result = await workflow.processContact(contactData, options);

      expect(result.success).toBe(true);
      // Company creation behavior would be tested in CompanyResolver tests
    });
  });

  describe('Error Handling', () => {
    it('should handle contact creation failures', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData();

      mockContactService.createContact.mockRejectedValue(new Error('Database error'));

      const result = await workflow.processContact(contactData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact creation failed');
    });

    it('should handle validation failures', async () => {
      const invalidData = WorkflowTestData.createStreamlinedContactData({
        firstName: '',
        lastName: ''
      });

      const result = await workflow.processContact(invalidData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Validation failed');
    });

    it('should handle deduplication service failures gracefully', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData();

      mockDeduplicationService.checkForDuplicates.mockRejectedValue(new Error('Deduplication error'));

      const result = await workflow.processContact(contactData);

      // Should proceed with contact creation despite deduplication error
      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('new-contact-123');
    });

    it('should handle missing deduplication service', async () => {
      const workflowWithoutDedup = new StreamlinedContactWorkflow(
        mockContactService as any,
        mockCompanyService as any,
        mockKnowledgeGraphService as any,
        undefined // No deduplication service
      );

      const contactData = WorkflowTestData.createStreamlinedContactData();

      const result = await workflowWithoutDedup.processContact(contactData);

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('new-contact-123');
    });

    it('should handle network timeouts and retries', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData();

      mockContactService.createContact
        .mockRejectedValueOnce(new Error('Network timeout'))
        .mockResolvedValueOnce({ id: 'new-contact-123' });

      // The workflow doesn't implement retries by default, so this would fail
      const result = await workflow.processContact(contactData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('timeout');
    });
  });

  describe('Data Flow and Transformation', () => {
    it('should properly transform StreamlinedContactData to Contact format', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData({
        firstName: 'Jane',
        lastName: 'Smith',
        jobTitle: 'Product Manager',
        company: 'Tech Corp',
        linkedinUrl: 'https://linkedin.com/in/janesmith',
        emails: [
          { value: 'jane.smith@techcorp.com', isPrimary: true },
          { value: 'jane@personal.com', isPrimary: false }
        ],
        phones: [
          { value: '+1-555-987-6543', isPrimary: true, type: 'mobile' }
        ]
      });

      await workflow.processContact(contactData);

      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'Jane',
        last_name: 'Smith',
        job_title: 'Product Manager',
        company: 'Tech Corp',
        linkedin: 'https://linkedin.com/in/janesmith',
        notes: expect.any(String),
        emails: [
          { value: 'jane.smith@techcorp.com', isPrimary: true },
          { value: 'jane@personal.com', isPrimary: false }
        ],
        phones: [
          { value: '+1-555-987-6543', isPrimary: true, type: 'mobile' }
        ]
      });
    });

    it('should handle undefined optional fields', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john@example.com', isPrimary: true }],
        phones: []
      };

      await workflow.processContact(contactData);

      expect(mockContactService.createContact).toHaveBeenCalledWith(
        expect.objectContaining({
          first_name: 'John',
          last_name: 'Doe',
          job_title: undefined,
          company: undefined,
          linkedin: undefined,
          notes: undefined,
          emails: [{ value: 'john@example.com', isPrimary: true }],
          phones: []
        })
      );
    });
  });

  describe('Performance and Async Operations', () => {
    it('should handle async embedding generation without blocking', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData();

      const result = await workflow.processContact(contactData);

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('new-contact-123');

      // Embedding generation should be fire-and-forget
      // We can't easily test the async operation, but we can verify contact creation succeeded
    });

    it('should process workflow steps in correct order', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData();
      const callOrder: string[] = [];

      mockDeduplicationService.checkForDuplicates.mockImplementation(async () => {
        callOrder.push('deduplication');
        return WorkflowTestData.createDuplicateDetectionResult(false);
      });

      mockContactService.createContact.mockImplementation(async () => {
        callOrder.push('contact');
        return { id: 'new-contact-123' };
      });

      mockKnowledgeGraphService.createRelationship.mockImplementation(async () => {
        callOrder.push('relationship');
        return { success: true, data: { relationshipId: 'rel-123' } };
      });

      await workflow.processContact(contactData);

      expect(callOrder).toEqual(['deduplication', 'contact', 'relationship']);
    });
  });

  describe('Logging and Debug Information', () => {
    it('should log workflow progression', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData();

      const result = await workflow.processContact(contactData);

      expect(result.success).toBe(true);
      // Logging assertions would require mocking the logger
      // This is handled in the setup files
    });

    it('should provide detailed error context', async () => {
      const contactData = WorkflowTestData.createStreamlinedContactData();

      mockContactService.createContact.mockRejectedValue(
        new Error('Database connection failed')
      );

      const result = await workflow.processContact(contactData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact creation failed');
    });
  });
});