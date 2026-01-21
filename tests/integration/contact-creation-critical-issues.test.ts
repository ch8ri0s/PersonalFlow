/**
 * Critical Contact Creation Issues Test Suite
 *
 * Comprehensive tests for the three critical issues reported:
 * 1. Contact method data corruption
 * 2. Deduplication bypass
 * 3. Auto-merge without consent
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { StreamlinedContactWorkflow } from '../../src/services/contact/StreamlinedContactWorkflow';
import { ContactDeduplicationService } from '../../src/services/contact/ContactDeduplicationService';
import { DuplicateDecisionEngine } from '../../src/services/contact/DuplicateDecisionEngine';
import { ContactService } from '../../src/services/ContactService';
import { CompanyService } from '../../src/services/company/CompanyService';
import KnowledgeGraphService from '../../src/services/KnowledgeGraphService';

describe('Critical Contact Creation Issues', () => {
  let workflow: StreamlinedContactWorkflow;
  let mockContactService: any;
  let mockCompanyService: any;
  let mockKnowledgeGraph: any;
  let mockDeduplicationService: any;

  beforeEach(() => {
    // Mock services
    mockContactService = {
      createContact: vi.fn(),
      getAll: vi.fn()
    };

    mockCompanyService = {
      findByName: vi.fn(),
      create: vi.fn()
    };

    mockKnowledgeGraph = {
      createNode: vi.fn(),
      createRelationship: vi.fn()
    };

    mockDeduplicationService = {
      checkForDuplicates: vi.fn()
    };

    workflow = new StreamlinedContactWorkflow(
      mockContactService,
      mockCompanyService,
      mockKnowledgeGraph,
      mockDeduplicationService
    );
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('ISSUE #1: Contact Method Data Corruption', () => {
    it('should preserve email array structure through workflow', async () => {
      // Arrange: Complex email data with multiple entries
      const contactData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [
          { id: 'email-1', value: 'john.doe@company.com', isPrimary: true },
          { id: 'email-2', value: 'j.doe@personal.com', isPrimary: false }
        ],
        phones: [
          { id: 'phone-1', value: '+1-555-123-4567', isPrimary: true }
        ]
      };

      mockContactService.createContact.mockResolvedValue({ id: 'contact-123' });
      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      // Act: Process contact through workflow
      const result = await workflow.processContact(contactData, { skipDuplicateCheck: false });

      // Assert: Email structure should be preserved
      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'John',
        last_name: 'Doe',
        emails: [
          { id: 'email-1', value: 'john.doe@company.com', isPrimary: true },
          { id: 'email-2', value: 'j.doe@personal.com', isPrimary: false }
        ],
        phones: [
          { id: 'phone-1', value: '+1-555-123-4567', isPrimary: true }
        ]
      });
    });

    it('should handle empty contact methods gracefully', async () => {
      const contactData = {
        firstName: 'Jane',
        lastName: 'Smith',
        emails: [],
        phones: []
      };

      mockContactService.createContact.mockResolvedValue({ id: 'contact-456' });
      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      const result = await workflow.processContact(contactData, { skipDuplicateCheck: false });

      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'Jane',
        last_name: 'Smith',
        emails: [],
        phones: []
      });
    });

    it('should validate contact method data before saving', async () => {
      // Invalid email should be caught
      const contactData = {
        firstName: 'Invalid',
        lastName: 'Email',
        emails: [
          { id: 'email-1', value: 'not-an-email', isPrimary: true }
        ]
      };

      const result = await workflow.processContact(contactData);

      // Should fail validation
      expect(result.success).toBe(false);
      expect(result.error).toContain('validation');
    });
  });

  describe('ISSUE #2: Deduplication Bypass', () => {
    it('should ALWAYS trigger deduplication when skipDuplicateCheck is false', async () => {
      const contactData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ id: 'email-1', value: 'john@example.com', isPrimary: true }]
      };

      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });
      mockContactService.createContact.mockResolvedValue({ id: 'contact-123' });

      // Act: Process with deduplication enabled
      await workflow.processContact(contactData, { skipDuplicateCheck: false });

      // Assert: Deduplication service MUST be called
      expect(mockDeduplicationService.checkForDuplicates).toHaveBeenCalledTimes(1);
      expect(mockDeduplicationService.checkForDuplicates).toHaveBeenCalledWith({
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ id: 'email-0', value: 'john@example.com', isPrimary: true }],
        phones: [],
        addresses: [],
        meetingIds: [],
        company: undefined,
        jobTitle: undefined,
        notes: undefined,
        linkedinUrl: undefined
      });
    });

    it('should handle deduplication service unavailable gracefully', async () => {
      // Test when deduplication service is null/undefined
      const workflowWithoutDedup = new StreamlinedContactWorkflow(
        mockContactService,
        mockCompanyService,
        mockKnowledgeGraph,
        undefined // No deduplication service
      );

      const contactData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ id: 'email-1', value: 'john@example.com', isPrimary: true }]
      };

      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [
          { id: 1, first_name: 'John', last_name: 'Doe', email: 'john@example.com' }
        ]
      });

      // Should fall back to basic duplicate check
      const result = await workflowWithoutDedup.processContact(contactData, { skipDuplicateCheck: false });

      // Basic duplicate check should find the match
      expect(mockContactService.getAll).toHaveBeenCalled();
    });

    it('should detect exact name matches in basic fallback', async () => {
      const workflowWithoutDedup = new StreamlinedContactWorkflow(
        mockContactService,
        mockCompanyService,
        mockKnowledgeGraph,
        undefined
      );

      const contactData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ id: 'email-1', value: 'john@example.com', isPrimary: true }]
      };

      // Existing contact with exact name match
      mockContactService.getAll.mockResolvedValue({
        success: true,
        data: [
          { id: 1, first_name: 'John', last_name: 'Doe', email: 'different@email.com' }
        ]
      });

      const result = await workflowWithoutDedup.processContact(contactData, { skipDuplicateCheck: false });

      // Should detect duplicate and require confirmation
      expect(result.data?.requiresConfirmation).toBe(true);
    });
  });

  describe('ISSUE #3: Auto-merge Without Consent', () => {
    it('should NEVER auto-merge below 98% confidence', async () => {
      const duplicateResult = {
        hasDuplicates: true,
        confidence: 95, // High but below auto-merge threshold
        possibleDuplicates: [
          { id: '1', confidence: 95, first_name: 'John', last_name: 'Doe' }
        ]
      };

      const action = DuplicateDecisionEngine.decideDuplicateAction(
        duplicateResult,
        { backgroundMode: false }
      );

      // Should request user confirmation, NOT auto-merge
      expect(action).toBe('confirm');
    });

    it('should only auto-merge at exactly 98% or higher', async () => {
      const duplicateResult98 = {
        hasDuplicates: true,
        confidence: 98,
        possibleDuplicates: [
          { id: '1', confidence: 98, first_name: 'John', last_name: 'Doe' }
        ]
      };

      const action98 = DuplicateDecisionEngine.decideDuplicateAction(
        duplicateResult98,
        { backgroundMode: false }
      );

      expect(action98).toBe('merge');

      // Test 97% should NOT auto-merge
      const duplicateResult97 = {
        hasDuplicates: true,
        confidence: 97,
        possibleDuplicates: [
          { id: '1', confidence: 97, first_name: 'John', last_name: 'Doe' }
        ]
      };

      const action97 = DuplicateDecisionEngine.decideDuplicateAction(
        duplicateResult97,
        { backgroundMode: false }
      );

      expect(action97).toBe('confirm');
    });

    it('should require user confirmation for duplicates between 85-97%', async () => {
      const testConfidences = [85, 90, 95, 97];

      testConfidences.forEach(confidence => {
        const duplicateResult = {
          hasDuplicates: true,
          confidence,
          possibleDuplicates: [
            { id: '1', confidence, first_name: 'John', last_name: 'Doe' }
          ]
        };

        const action = DuplicateDecisionEngine.decideDuplicateAction(
          duplicateResult,
          { backgroundMode: false }
        );

        expect(action).toBe('confirm');
      });
    });

    it('should proceed normally below 85% threshold', async () => {
      const duplicateResult = {
        hasDuplicates: true,
        confidence: 80, // Below threshold
        possibleDuplicates: [
          { id: '1', confidence: 80, first_name: 'John', last_name: 'Doe' }
        ]
      };

      const action = DuplicateDecisionEngine.decideDuplicateAction(
        duplicateResult,
        { backgroundMode: false }
      );

      expect(action).toBe('proceed');
    });

    it('should handle background mode correctly (no auto-merge)', async () => {
      const duplicateResult = {
        hasDuplicates: true,
        confidence: 90,
        possibleDuplicates: [
          { id: '1', confidence: 90, first_name: 'John', last_name: 'Doe' }
        ]
      };

      const action = DuplicateDecisionEngine.decideDuplicateAction(
        duplicateResult,
        { backgroundMode: true } // Background mode should proceed without confirmation
      );

      expect(action).toBe('proceed');
    });
  });

  describe('EDGE CASES: Data Validation and Error Handling', () => {
    it('should handle malformed email arrays', async () => {
      const contactData = {
        firstName: 'Test',
        lastName: 'User',
        emails: [
          null, // Invalid entry
          { value: 'valid@email.com', isPrimary: true }, // Missing id
          { id: 'email-1', isPrimary: true } // Missing value
        ]
      };

      // Should clean up malformed data
      const result = await workflow.processContact(contactData);

      // Validate that only valid emails are processed
      const createCall = mockContactService.createContact.mock.calls[0];
      if (createCall) {
        const cleanedEmails = createCall[0].emails;
        expect(cleanedEmails.every((email: any) => email && email.value && email.value.trim())).toBe(true);
      }
    });

    it('should handle duplicate detection service errors gracefully', async () => {
      const contactData = {
        firstName: 'Test',
        lastName: 'User',
        emails: [{ id: 'email-1', value: 'test@example.com', isPrimary: true }]
      };

      // Simulate deduplication service error
      mockDeduplicationService.checkForDuplicates.mockRejectedValue(new Error('Service unavailable'));
      mockContactService.createContact.mockResolvedValue({ id: 'contact-123' });

      const result = await workflow.processContact(contactData, { skipDuplicateCheck: false });

      // Should proceed despite deduplication error (graceful degradation)
      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalled();
    });

    it('should validate required fields before deduplication', async () => {
      const incompleteData = {
        firstName: '', // Required field missing
        lastName: 'User',
        emails: [{ id: 'email-1', value: 'test@example.com', isPrimary: true }]
      };

      const result = await workflow.processContact(incompleteData);

      // Should fail validation before reaching deduplication
      expect(result.success).toBe(false);
      expect(mockDeduplicationService.checkForDuplicates).not.toHaveBeenCalled();
    });

    it('should handle very long contact method arrays (stress test)', async () => {
      const manyEmails = Array.from({ length: 50 }, (_, i) => ({
        id: `email-${i}`,
        value: `email${i}@example.com`,
        isPrimary: i === 0
      }));

      const contactData = {
        firstName: 'Stress',
        lastName: 'Test',
        emails: manyEmails
      };

      mockContactService.createContact.mockResolvedValue({ id: 'contact-stress' });
      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      const result = await workflow.processContact(contactData, { skipDuplicateCheck: false });

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalledWith(
        expect.objectContaining({
          emails: expect.arrayContaining(manyEmails)
        })
      );
    });
  });
});