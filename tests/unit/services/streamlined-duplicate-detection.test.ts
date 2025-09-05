import { describe, it, expect, beforeEach, vi } from 'vitest';
import { StreamlinedContactWorkflow } from '../../../src/services/contact/StreamlinedContactWorkflow';
import { ContactService } from '../../../src/services/ContactService';
import { CompanyService } from '../../../src/services/company/CompanyService';
import KnowledgeGraphService from '../../../src/services/KnowledgeGraphService';
import { ContactDeduplicationService } from '../../../src/services/contact/ContactDeduplicationService';
import type { StreamlinedContactData, WorkflowOptions } from '../../../src/services/contact/StreamlinedContactWorkflow';

describe('StreamlinedContactWorkflow - Duplicate Detection', () => {
  let workflow: StreamlinedContactWorkflow;
  let mockContactService: any;
  let mockCompanyService: any;
  let mockKnowledgeGraphService: any;
  let mockDeduplicationService: any;

  beforeEach(() => {
    // Mock services
    mockContactService = {
      createContact: vi.fn().mockResolvedValue({ id: 'new-contact-1' }),
      updateContact: vi.fn().mockResolvedValue({ id: 'existing-contact-1' }),
      getAll: vi.fn().mockResolvedValue({
        success: true,
        data: [
          {
            id: 'existing-1',
            first_name: 'John',
            last_name: 'Doe',
            email: 'john.doe@example.com',
            company: 'Acme Corp'
          }
        ]
      })
    };

    mockCompanyService = {
      resolveCompany: vi.fn().mockResolvedValue({
        success: true,
        data: { companyId: 'company-1', isNewCompany: false }
      })
    };

    mockKnowledgeGraphService = {
      createRelation: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'relation-1' }
      })
    };

    mockDeduplicationService = {
      checkForDuplicates: vi.fn()
    };

    workflow = new StreamlinedContactWorkflow(
      mockContactService as any,
      mockCompanyService as any,
      mockKnowledgeGraphService as any,
      mockDeduplicationService as any
    );
  });

  describe('Duplicate threshold handling', () => {
    it('should proceed without confirmation when no duplicates found', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Jane',
        lastName: 'Smith',
        emails: [{ value: 'jane.smith@example.com', isPrimary: true }]
      };

      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      const result = await workflow.processContact(contactData, {
        duplicateThreshold: 85
      });

      expect(result.success).toBe(true);
      expect(result.data?.requiresConfirmation).toBe(undefined);
      expect(mockContactService.createContact).toHaveBeenCalled();
    });

    it('should request confirmation when duplicates found above threshold', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john.d@example.com', isPrimary: true }]
      };

      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: true,
        confidence: 87, // Above default threshold of 85
        possibleDuplicates: [
          {
            id: 'existing-1',
            first_name: 'John',
            last_name: 'Doe',
            email: 'john.doe@example.com',
            confidence: 87
          }
        ]
      });

      const result = await workflow.processContact(contactData, {
        duplicateThreshold: 85,
        backgroundMode: false
      });

      expect(result.success).toBe(true);
      expect(result.data?.requiresConfirmation).toBe(true);
      expect(result.data?.confirmationData?.duplicates).toHaveLength(1);
      expect(result.data?.confirmationData?.duplicates[0]).toMatchObject({
        id: 'existing-1',
        name: 'John Doe',
        confidence: 87,
        email: 'john.doe@example.com'
      });
      expect(mockContactService.createContact).not.toHaveBeenCalled();
    });

    it('should proceed without confirmation when duplicates are below threshold', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john.different@example.com', isPrimary: true }]
      };

      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: true,
        confidence: 70, // Below threshold of 85
        possibleDuplicates: [
          {
            id: 'existing-1',
            first_name: 'John',
            last_name: 'Doe',
            email: 'john.doe@example.com',
            confidence: 70
          }
        ]
      });

      const result = await workflow.processContact(contactData, {
        duplicateThreshold: 85
      });

      expect(result.success).toBe(true);
      expect(result.data?.requiresConfirmation).toBe(undefined);
      expect(mockContactService.createContact).toHaveBeenCalled();
    });

    it('should auto-merge when confidence is above autoMergeThreshold', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe',
        company: 'Acme Corp Updated',
        emails: [{ value: 'john.doe@example.com', isPrimary: true }]
      };

      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: true,
        confidence: 96, // Above auto-merge threshold of 95
        possibleDuplicates: [
          {
            id: 'existing-1',
            first_name: 'John',
            last_name: 'Doe',
            email: 'john.doe@example.com',
            company: 'Acme Corp',
            confidence: 96
          }
        ]
      });

      const result = await workflow.processContact(contactData, {
        duplicateThreshold: 85,
        autoMergeThreshold: 95
      });

      expect(result.success).toBe(true);
      expect(result.data?.duplicateAction).toBe('merged');
      expect(mockContactService.updateContact).toHaveBeenCalledWith(
        'existing-1',
        expect.objectContaining({
          company: 'Acme Corp Updated'
        })
      );
      expect(mockContactService.createContact).not.toHaveBeenCalled();
    });

    it('should proceed in background mode even with duplicates', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john.d@example.com', isPrimary: true }]
      };

      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: true,
        confidence: 87, // Above threshold but in background mode
        possibleDuplicates: [
          {
            id: 'existing-1',
            first_name: 'John',
            last_name: 'Doe',
            email: 'john.doe@example.com',
            confidence: 87
          }
        ]
      });

      const result = await workflow.processContact(contactData, {
        duplicateThreshold: 85,
        backgroundMode: true
      });

      expect(result.success).toBe(true);
      expect(result.data?.requiresConfirmation).toBe(undefined);
      expect(mockContactService.createContact).toHaveBeenCalled();
    });

    it('should handle multiple duplicates and select highest confidence', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john@example.com', isPrimary: true }]
      };

      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: true,
        confidence: 92,
        possibleDuplicates: [
          {
            id: 'existing-1',
            first_name: 'John',
            last_name: 'Doe',
            email: 'john.doe@example.com',
            confidence: 92
          },
          {
            id: 'existing-2',
            first_name: 'John',
            last_name: 'Doe',
            email: 'j.doe@example.com',
            confidence: 75
          }
        ]
      });

      const result = await workflow.processContact(contactData, {
        duplicateThreshold: 85,
        autoMergeThreshold: 95,
        backgroundMode: false
      });

      expect(result.success).toBe(true);
      expect(result.data?.requiresConfirmation).toBe(true);
      expect(result.data?.confirmationData?.duplicates).toHaveLength(2);
      expect(result.data?.confirmationData?.duplicates[0].confidence).toBe(92);
      expect(result.data?.confirmationData?.duplicates[1].confidence).toBe(75);
    });
  });

  describe('Background processing', () => {
    it('should use smart defaults for background processing', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Jane',
        lastName: 'Smith',
        company: 'NewCo',
        emails: [{ value: 'jane@newco.com', isPrimary: true }]
      };

      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      const result = await workflow.processContactBackground(contactData);

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalled();
    });

    it('should auto-merge in background when confidence is very high', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe',
        jobTitle: 'Senior Developer',
        emails: [{ value: 'john.doe@example.com', isPrimary: true }]
      };

      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: true,
        confidence: 96,
        possibleDuplicates: [
          {
            id: 'existing-1',
            first_name: 'John',
            last_name: 'Doe',
            email: 'john.doe@example.com',
            job_title: 'Developer',
            confidence: 96
          }
        ]
      });

      const result = await workflow.processContactBackground(contactData);

      expect(result.success).toBe(true);
      expect(result.data?.duplicateAction).toBe('merged');
      expect(mockContactService.updateContact).toHaveBeenCalledWith(
        'existing-1',
        expect.objectContaining({
          job_title: 'Senior Developer'
        })
      );
    });
  });

  describe('Error handling', () => {
    it('should handle validation errors', async () => {
      const contactData: StreamlinedContactData = {
        firstName: '',
        lastName: 'Smith'
      };

      const result = await workflow.processContact(contactData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('First name and last name are required');
      expect(mockContactService.createContact).not.toHaveBeenCalled();
    });

    it('should handle invalid email formats', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Jane',
        lastName: 'Smith',
        emails: [{ value: 'invalid-email', isPrimary: true }]
      };

      const result = await workflow.processContact(contactData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid email format');
      expect(mockContactService.createContact).not.toHaveBeenCalled();
    });

    it('should handle deduplication service failures gracefully', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Jane',
        lastName: 'Smith',
        emails: [{ value: 'jane@example.com', isPrimary: true }]
      };

      mockDeduplicationService.checkForDuplicates.mockRejectedValue(
        new Error('Deduplication service error')
      );

      const result = await workflow.processContact(contactData);

      // Should proceed despite dedup failure
      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalled();
    });
  });

  describe('Skip options', () => {
    it('should skip duplicate check when option is set', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Jane',
        lastName: 'Smith',
        emails: [{ value: 'jane@example.com', isPrimary: true }]
      };

      const result = await workflow.processContact(contactData, {
        skipDuplicateCheck: true
      });

      expect(result.success).toBe(true);
      expect(mockDeduplicationService.checkForDuplicates).not.toHaveBeenCalled();
      expect(mockContactService.createContact).toHaveBeenCalled();
    });

    it('should skip company extraction when option is set', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Jane',
        lastName: 'Smith',
        company: 'Acme Corp',
        emails: [{ value: 'jane@example.com', isPrimary: true }]
      };

      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      const result = await workflow.processContact(contactData, {
        skipCompanyExtraction: true
      });

      expect(result.success).toBe(true);
      expect(mockCompanyService.resolveCompany).not.toHaveBeenCalled();
      expect(mockContactService.createContact).toHaveBeenCalled();
    });
  });
});