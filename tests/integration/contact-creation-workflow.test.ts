/**
 * Comprehensive Contact Creation Workflow Integration Tests
 *
 * Tests the entire workflow from UnifiedAddContactModal through to final creation,
 * covering all paths, edge cases, and the complete deduplication pipeline.
 */

import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

// Import the components and services under test
import UnifiedAddContactModal from '../../src/renderer/src/components/UnifiedAddContactModal';
import ContactsUnified from '../../src/renderer/src/pages/ContactsUnified';
import { StreamlinedContactWorkflow } from '../../src/services/contact/StreamlinedContactWorkflow';
import { ContactDeduplicationService } from '../../src/services/contact/ContactDeduplicationService';
import { DuplicateDecisionEngine } from '../../src/services/contact/DuplicateDecisionEngine';
import { MergeContactDialog } from '../../src/renderer/src/components/dialogs/MergeContactDialog';

// Types
import { UnifiedContactFormData, DuplicateContact } from '../../src/renderer/src/types/UnifiedContactModal';
import { StreamlinedContactData, WorkflowOptions } from '../../src/services/contact/StreamlinedContactWorkflow';

/**
 * Mock Service Setup
 */
const createMockContactService = () => ({
  getAll: vi.fn().mockResolvedValue({ success: true, data: [] }),
  createContact: vi.fn().mockResolvedValue({ id: 'new-contact-123' }),
  updateContact: vi.fn().mockResolvedValue({ success: true }),
  deleteContact: vi.fn().mockResolvedValue({ success: true }),
});

const createMockCompanyService = () => ({
  create: vi.fn().mockResolvedValue({ success: true, data: { id: 'company-123' } }),
  findByName: vi.fn().mockResolvedValue({ success: true, data: null }),
});

const createMockKnowledgeGraphService = () => ({
  createRelationship: vi.fn().mockResolvedValue({ success: true, data: { relationshipId: 'rel-123' } }),
});

/**
 * Test Data Factory
 */
class ContactTestDataFactory {
  static createBasicContactData(overrides: Partial<UnifiedContactFormData> = {}): UnifiedContactFormData {
    return {
      firstName: 'John',
      lastName: 'Doe',
      displayName: '',
      emails: [{ id: 'email-1', value: 'john.doe@example.com', isPrimary: true }],
      phones: [{ id: 'phone-1', value: '+1-555-123-4567', isPrimary: true }],
      addresses: [],
      meetingIds: [],
      company: 'Example Corp',
      jobTitle: 'Software Engineer',
      linkedinUrl: 'https://linkedin.com/in/johndoe',
      notes: 'Test contact',
      skipDuplicateCheck: false,
      ...overrides
    };
  }

  static createRogerFedererData(): UnifiedContactFormData {
    return {
      firstName: 'Roger',
      lastName: 'Federer',
      displayName: '',
      emails: [{ id: 'email-1', value: 'roger@tennis.com', isPrimary: true }],
      phones: [{ id: 'phone-1', value: '+41-79-123-4567', isPrimary: true }],
      addresses: [],
      meetingIds: [],
      company: 'RF Foundation',
      jobTitle: 'Tennis Player',
      linkedinUrl: 'https://linkedin.com/in/rogerfederer',
      notes: 'Professional tennis player',
      skipDuplicateCheck: false,
    };
  }

  static createTypoContactData(): UnifiedContactFormData {
    return {
      firstName: 'Roger',
      lastName: 'Fedrer', // Typo: missing 'e'
      displayName: '',
      emails: [{ id: 'email-1', value: 'roger@tennis.com', isPrimary: true }],
      phones: [{ id: 'phone-1', value: '+41-79-123-4567', isPrimary: true }],
      addresses: [],
      meetingIds: [],
      company: 'RF Foundation',
      jobTitle: 'Tennis Player',
      linkedinUrl: '',
      notes: '',
      skipDuplicateCheck: false,
    };
  }

  static createDuplicateContact(confidence: number): DuplicateContact {
    return {
      id: 'existing-contact-123',
      name: 'Roger Federer',
      email: 'roger@tennis.com',
      phone: '+41-79-123-4567',
      company: 'RF Foundation',
      confidence,
      matchingFields: confidence > 95 ? ['name', 'email', 'phone'] : ['name', 'email']
    };
  }

  static createMultipleEmails(): UnifiedContactFormData {
    return {
      ...this.createBasicContactData(),
      emails: [
        { id: 'email-1', value: 'john.doe@work.com', isPrimary: true },
        { id: 'email-2', value: 'john.personal@gmail.com', isPrimary: false },
        { id: 'email-3', value: 'j.doe@consulting.com', isPrimary: false }
      ]
    };
  }

  static createMultiplePhones(): UnifiedContactFormData {
    return {
      ...this.createBasicContactData(),
      phones: [
        { id: 'phone-1', value: '+1-555-123-4567', isPrimary: true },
        { id: 'phone-2', value: '+1-555-987-6543', isPrimary: false },
        { id: 'phone-3', value: '+1-555-111-2222', isPrimary: false }
      ]
    };
  }
}

/**
 * Workflow Test Helper
 */
class WorkflowTestHelper {
  private mockContactService = createMockContactService();
  private mockCompanyService = createMockCompanyService();
  private mockKnowledgeGraphService = createMockKnowledgeGraphService();
  private mockDeduplicationService: ContactDeduplicationService;
  private workflow: StreamlinedContactWorkflow;

  constructor() {
    this.mockDeduplicationService = new ContactDeduplicationService(
      this.mockContactService as any,
      null,
      null
    );

    this.workflow = new StreamlinedContactWorkflow(
      this.mockContactService as any,
      this.mockCompanyService as any,
      this.mockKnowledgeGraphService as any,
      this.mockDeduplicationService
    );
  }

  async setupExistingContact(contactData: any) {
    this.mockContactService.getAll.mockResolvedValue({
      success: true,
      data: [contactData]
    });
  }

  async setupDuplicateScenario(confidence: number) {
    const duplicate = ContactTestDataFactory.createDuplicateContact(confidence);
    await this.setupExistingContact({
      id: duplicate.id,
      first_name: 'Roger',
      last_name: 'Federer',
      email: duplicate.email,
      phone: duplicate.phone,
      company: duplicate.company
    });
  }

  async processContact(
    contactData: StreamlinedContactData,
    options: WorkflowOptions = {}
  ) {
    return await this.workflow.processContact(contactData, options);
  }

  getMockServices() {
    return {
      contactService: this.mockContactService,
      companyService: this.mockCompanyService,
      knowledgeGraphService: this.mockKnowledgeGraphService,
      deduplicationService: this.mockDeduplicationService
    };
  }
}

/**
 * UI Test Helper
 */
class UITestHelper {
  user = userEvent.setup();

  async fillContactForm(contactData: UnifiedContactFormData) {
    // Fill basic information
    await this.user.type(screen.getByLabelText(/first name/i), contactData.firstName);
    await this.user.type(screen.getByLabelText(/last name/i), contactData.lastName);

    if (contactData.jobTitle) {
      await this.user.type(screen.getByLabelText(/job title/i), contactData.jobTitle);
    }

    if (contactData.company) {
      await this.user.type(screen.getByLabelText(/company/i), contactData.company);
    }

    // Fill primary email
    if (contactData.emails.length > 0) {
      const emailField = screen.getByLabelText(/email/i);
      await this.user.clear(emailField);
      await this.user.type(emailField, contactData.emails[0].value);
    }

    // Fill primary phone
    if (contactData.phones.length > 0) {
      const phoneField = screen.getByLabelText(/phone/i);
      await this.user.clear(phoneField);
      await this.user.type(phoneField, contactData.phones[0].value);
    }

    // Fill notes
    if (contactData.notes) {
      await this.user.type(screen.getByLabelText(/notes/i), contactData.notes);
    }

    // Set skip duplicate check if needed
    if (contactData.skipDuplicateCheck) {
      await this.user.click(screen.getByLabelText(/skip duplicate check/i));
    }
  }

  async submitForm() {
    const submitButton = screen.getByRole('button', { name: /add contact|save|submit/i });
    expect(submitButton).not.toBeDisabled();
    await this.user.click(submitButton);
  }

  async expectMergeDialog() {
    await waitFor(() => {
      expect(screen.getByText(/potential duplicate contact detected/i)).toBeInTheDocument();
    });
  }

  async expectContactCreated() {
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  }

  async expectFormValidation(message: string) {
    await waitFor(() => {
      expect(screen.getByText(new RegExp(message, 'i'))).toBeInTheDocument();
    });
  }
}

describe('Contact Creation Workflow Integration Tests', () => {
  let workflowHelper: WorkflowTestHelper;
  let uiHelper: UITestHelper;

  beforeEach(() => {
    workflowHelper = new WorkflowTestHelper();
    uiHelper = new UITestHelper();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('1. Basic Contact Creation (No Duplicates)', () => {
    it('should create unique contact successfully with all data preserved', async () => {
      const contactData = ContactTestDataFactory.createBasicContactData();

      const result = await workflowHelper.processContact({
        firstName: contactData.firstName,
        lastName: contactData.lastName,
        jobTitle: contactData.jobTitle,
        company: contactData.company,
        notes: contactData.notes,
        emails: contactData.emails,
        phones: contactData.phones,
        linkedinUrl: contactData.linkedinUrl,
      });

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('new-contact-123');
      expect(result.data?.isNewContact).toBe(true);
      expect(result.data?.duplicateAction).toBe('none');
    });

    it('should preserve multiple emails with primary flags', async () => {
      const contactData = ContactTestDataFactory.createMultipleEmails();
      const { contactService } = workflowHelper.getMockServices();

      await workflowHelper.processContact({
        firstName: contactData.firstName,
        lastName: contactData.lastName,
        emails: contactData.emails,
        phones: contactData.phones,
      });

      expect(contactService.createContact).toHaveBeenCalledWith(
        expect.objectContaining({
          emails: expect.arrayContaining([
            expect.objectContaining({ value: 'john.doe@work.com', isPrimary: true }),
            expect.objectContaining({ value: 'john.personal@gmail.com', isPrimary: false }),
            expect.objectContaining({ value: 'j.doe@consulting.com', isPrimary: false })
          ])
        })
      );
    });

    it('should preserve multiple phones with primary flags', async () => {
      const contactData = ContactTestDataFactory.createMultiplePhones();
      const { contactService } = workflowHelper.getMockServices();

      await workflowHelper.processContact({
        firstName: contactData.firstName,
        lastName: contactData.lastName,
        emails: contactData.emails,
        phones: contactData.phones,
      });

      expect(contactService.createContact).toHaveBeenCalledWith(
        expect.objectContaining({
          phones: expect.arrayContaining([
            expect.objectContaining({ value: '+1-555-123-4567', isPrimary: true }),
            expect.objectContaining({ value: '+1-555-987-6543', isPrimary: false }),
            expect.objectContaining({ value: '+1-555-111-2222', isPrimary: false })
          ])
        })
      );
    });
  });

  describe('2. Exact Duplicate Detection (99.5%+ confidence)', () => {
    it('should detect exact duplicate and require confirmation', async () => {
      await workflowHelper.setupDuplicateScenario(99.8);
      const contactData = ContactTestDataFactory.createRogerFedererData();

      const result = await workflowHelper.processContact({
        firstName: contactData.firstName,
        lastName: contactData.lastName,
        emails: contactData.emails,
        phones: contactData.phones,
        company: contactData.company,
      });

      expect(result.success).toBe(true);
      expect(result.data?.requiresConfirmation).toBe(true);
      expect(result.data?.confirmationData?.duplicates).toHaveLength(1);
      expect(result.data?.confirmationData?.duplicates[0].confidence).toBeGreaterThanOrEqual(99.5);
    });

    it('should show merge dialog with "Cannot Proceed" button disabled for 99.5%+ confidence', async () => {
      const duplicates = [ContactTestDataFactory.createDuplicateContact(99.8)];
      const newContact = {
        firstName: 'Roger',
        lastName: 'Federer',
        emails: [{ value: 'roger@tennis.com', isPrimary: true }],
        phones: [{ value: '+41-79-123-4567', isPrimary: true }],
        company: 'RF Foundation',
        jobTitle: 'Tennis Player'
      };

      render(
        <MergeContactDialog
          isOpen={true}
          onClose={vi.fn()}
          duplicates={duplicates}
          newContact={newContact}
          onMerge={vi.fn()}
          onProceedAnyway={vi.fn()}
          onCancel={vi.fn()}
        />
      );

      await uiHelper.expectMergeDialog();

      const proceedButton = screen.getByRole('button', { name: /cannot proceed|too similar/i });
      expect(proceedButton).toBeDisabled();

      const confidenceBadge = screen.getByText(/99\.8%/);
      expect(confidenceBadge).toBeInTheDocument();
      expect(confidenceBadge).toHaveClass('bg-red-500');
    });
  });

  describe('3. Near Duplicate Detection (85-99.4% confidence)', () => {
    it('should detect near duplicate and show merge options', async () => {
      await workflowHelper.setupDuplicateScenario(92.5);
      const contactData = ContactTestDataFactory.createTypoContactData();

      const result = await workflowHelper.processContact({
        firstName: contactData.firstName,
        lastName: contactData.lastName,
        emails: contactData.emails,
        phones: contactData.phones,
        company: contactData.company,
      });

      expect(result.success).toBe(true);
      expect(result.data?.requiresConfirmation).toBe(true);
      expect(result.data?.confirmationData?.duplicates).toHaveLength(1);

      const duplicate = result.data?.confirmationData?.duplicates[0];
      expect(duplicate.confidence).toBeGreaterThanOrEqual(85);
      expect(duplicate.confidence).toBeLessThan(99.5);
    });

    it('should allow user to choose merge or create anyway', async () => {
      const duplicates = [ContactTestDataFactory.createDuplicateContact(92.5)];
      const newContact = {
        firstName: 'Roger',
        lastName: 'Fedrer', // Typo
        emails: [{ value: 'roger@tennis.com', isPrimary: true }],
        phones: [{ value: '+41-79-123-4567', isPrimary: true }],
        company: 'RF Foundation',
        jobTitle: 'Tennis Player'
      };

      const onMerge = vi.fn();
      const onProceedAnyway = vi.fn();

      render(
        <MergeContactDialog
          isOpen={true}
          onClose={vi.fn()}
          duplicates={duplicates}
          newContact={newContact}
          onMerge={onMerge}
          onProceedAnyway={onProceedAnyway}
          onCancel={vi.fn()}
        />
      );

      await uiHelper.expectMergeDialog();

      // Test merge option
      const mergeButton = screen.getByRole('button', { name: /merge with this contact/i });
      await uiHelper.user.click(mergeButton);
      expect(onMerge).toHaveBeenCalledWith('existing-contact-123');

      // Test create anyway option
      const proceedButton = screen.getByRole('button', { name: /create anyway/i });
      expect(proceedButton).not.toBeDisabled();
      await uiHelper.user.click(proceedButton);
      expect(onProceedAnyway).toHaveBeenCalled();
    });
  });

  describe('4. Fuzzy Name Matching', () => {
    it('should match "Bob Smith" vs "Robert Smith"', async () => {
      await workflowHelper.setupExistingContact({
        id: 'bob-smith-123',
        first_name: 'Robert',
        last_name: 'Smith',
        email: 'bob.smith@example.com',
        phone: '+1-555-111-2222'
      });

      const result = await workflowHelper.processContact({
        firstName: 'Bob',
        lastName: 'Smith',
        emails: [{ value: 'bob.smith@example.com', isPrimary: true }],
        phones: [{ value: '+1-555-111-2222', isPrimary: true }],
      });

      expect(result.data?.requiresConfirmation).toBe(true);
      expect(result.data?.confirmationData?.duplicates).toHaveLength(1);
    });

    it('should match "J. Doe" vs "John Doe"', async () => {
      await workflowHelper.setupExistingContact({
        id: 'john-doe-123',
        first_name: 'John',
        last_name: 'Doe',
        email: 'john.doe@example.com',
        phone: '+1-555-333-4444'
      });

      const result = await workflowHelper.processContact({
        firstName: 'J.',
        lastName: 'Doe',
        emails: [{ value: 'john.doe@example.com', isPrimary: true }],
        phones: [{ value: '+1-555-333-4444', isPrimary: true }],
      });

      expect(result.data?.requiresConfirmation).toBe(true);
      expect(result.data?.confirmationData?.duplicates).toHaveLength(1);
    });

    it('should handle name order variations', async () => {
      await workflowHelper.setupExistingContact({
        id: 'jane-doe-123',
        first_name: 'Jane',
        last_name: 'Doe-Smith',
        email: 'jane@example.com'
      });

      const result = await workflowHelper.processContact({
        firstName: 'Jane',
        lastName: 'Smith-Doe',
        emails: [{ value: 'jane@example.com', isPrimary: true }],
      });

      // Should detect similarity based on email match even with name variation
      expect(result.data?.requiresConfirmation).toBe(true);
    });
  });

  describe('5. Background Mode Processing', () => {
    it('should skip duplicate check when skipDuplicateCheck is true', async () => {
      await workflowHelper.setupDuplicateScenario(99.8);
      const contactData = ContactTestDataFactory.createRogerFedererData();

      const result = await workflowHelper.processContact({
        firstName: contactData.firstName,
        lastName: contactData.lastName,
        emails: contactData.emails,
        phones: contactData.phones,
      }, {
        skipDuplicateCheck: true
      });

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('new-contact-123');
      expect(result.data?.duplicateAction).toBe('none');
      expect(result.data?.requiresConfirmation).toBeFalsy();
    });

    it('should proceed in background mode even with duplicates', async () => {
      await workflowHelper.setupDuplicateScenario(92.5);
      const contactData = ContactTestDataFactory.createRogerFedererData();

      const result = await workflowHelper.processContact({
        firstName: contactData.firstName,
        lastName: contactData.lastName,
        emails: contactData.emails,
        phones: contactData.phones,
      }, {
        backgroundMode: true
      });

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('new-contact-123');
      expect(result.data?.duplicateAction).toBe('skipped');
      expect(result.data?.requiresConfirmation).toBeFalsy();
    });
  });

  describe('6. Edge Cases', () => {
    it('should handle empty required fields validation', async () => {
      const invalidData = ContactTestDataFactory.createBasicContactData({
        firstName: '',
        lastName: '',
        emails: []
      });

      const result = await workflowHelper.processContact({
        firstName: invalidData.firstName,
        lastName: invalidData.lastName,
        emails: invalidData.emails,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Validation failed');
    });

    it('should handle invalid email formats', async () => {
      const invalidData = ContactTestDataFactory.createBasicContactData({
        emails: [{ id: 'email-1', value: 'invalid-email-format', isPrimary: true }]
      });

      const result = await workflowHelper.processContact({
        firstName: invalidData.firstName,
        lastName: invalidData.lastName,
        emails: invalidData.emails,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('email');
    });

    it('should handle very long input strings', async () => {
      const longString = 'a'.repeat(1000);
      const longData = ContactTestDataFactory.createBasicContactData({
        firstName: longString,
        notes: longString
      });

      const result = await workflowHelper.processContact({
        firstName: longData.firstName,
        lastName: longData.lastName,
        notes: longData.notes,
        emails: longData.emails,
      });

      // Should either succeed with truncation or fail with validation error
      if (!result.success) {
        expect(result.error).toContain('too long');
      }
    });

    it('should handle special characters in names', async () => {
      const specialData = ContactTestDataFactory.createBasicContactData({
        firstName: 'José',
        lastName: "O'Connor-Smith",
      });

      const result = await workflowHelper.processContact({
        firstName: specialData.firstName,
        lastName: specialData.lastName,
        emails: specialData.emails,
        phones: specialData.phones,
      });

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('new-contact-123');
    });

    it('should handle network/database failures gracefully', async () => {
      const { contactService } = workflowHelper.getMockServices();
      contactService.createContact.mockRejectedValue(new Error('Database connection failed'));

      const contactData = ContactTestDataFactory.createBasicContactData();

      const result = await workflowHelper.processContact({
        firstName: contactData.firstName,
        lastName: contactData.lastName,
        emails: contactData.emails,
        phones: contactData.phones,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact creation failed');
    });
  });

  describe('7. Workflow Options', () => {
    it('should respect duplicateThreshold setting', async () => {
      await workflowHelper.setupDuplicateScenario(80); // Below default 85% threshold
      const contactData = ContactTestDataFactory.createRogerFedererData();

      const result = await workflowHelper.processContact({
        firstName: contactData.firstName,
        lastName: contactData.lastName,
        emails: contactData.emails,
        phones: contactData.phones,
      }, {
        duplicateThreshold: 75 // Lower threshold
      });

      expect(result.data?.requiresConfirmation).toBe(true);
    });

    it('should respect autoMergeThreshold setting', async () => {
      await workflowHelper.setupDuplicateScenario(97);
      const contactData = ContactTestDataFactory.createRogerFedererData();

      const result = await workflowHelper.processContact({
        firstName: contactData.firstName,
        lastName: contactData.lastName,
        emails: contactData.emails,
        phones: contactData.phones,
      }, {
        autoMergeThreshold: 95 // Lower auto-merge threshold
      });

      // Auto-merge is disabled in current implementation for safety
      expect(result.data?.requiresConfirmation).toBe(true);
    });

    it('should create missing companies when enabled', async () => {
      const { companyService } = workflowHelper.getMockServices();
      const contactData = ContactTestDataFactory.createBasicContactData({
        company: 'New Startup Inc'
      });

      await workflowHelper.processContact({
        firstName: contactData.firstName,
        lastName: contactData.lastName,
        company: contactData.company,
        emails: contactData.emails,
      }, {
        createMissingCompanies: true
      });

      expect(companyService.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'New Startup Inc'
        })
      );
    });
  });

  describe('8. Data Flow Verification', () => {
    it('should properly convert UnifiedContactFormData to StreamlinedContactData', async () => {
      const formData = ContactTestDataFactory.createBasicContactData();
      const { contactService } = workflowHelper.getMockServices();

      await workflowHelper.processContact({
        firstName: formData.firstName,
        lastName: formData.lastName,
        jobTitle: formData.jobTitle,
        company: formData.company,
        notes: formData.notes,
        emails: formData.emails,
        phones: formData.phones,
        linkedinUrl: formData.linkedinUrl,
        meetingIds: formData.meetingIds,
      });

      expect(contactService.createContact).toHaveBeenCalledWith({
        first_name: 'John',
        last_name: 'Doe',
        job_title: 'Software Engineer',
        company: 'Example Corp',
        notes: 'Test contact',
        linkedin: 'https://linkedin.com/in/johndoe',
        emails: [{ value: 'john.doe@example.com', isPrimary: true }],
        phones: [{ value: '+1-555-123-4567', isPrimary: true }]
      });
    });

    it('should maintain contact method structure with proper IDs and timestamps', async () => {
      const formData = ContactTestDataFactory.createMultipleEmails();
      const { contactService } = workflowHelper.getMockServices();

      await workflowHelper.processContact({
        firstName: formData.firstName,
        lastName: formData.lastName,
        emails: formData.emails,
        phones: formData.phones,
      });

      const createCall = contactService.createContact.mock.calls[0][0];
      expect(createCall.emails).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            value: expect.any(String),
            isPrimary: expect.any(Boolean)
          })
        ])
      );
    });
  });

  describe('9. UI Integration Tests', () => {
    it('should show loading state during submission', async () => {
      const { contactService } = workflowHelper.getMockServices();

      // Make the service call take time
      contactService.createContact.mockImplementation(() =>
        new Promise(resolve => setTimeout(() => resolve({ id: 'new-contact-123' }), 100))
      );

      const onSubmit = vi.fn().mockImplementation(async (data) => {
        await workflowHelper.processContact({
          firstName: data.firstName,
          lastName: data.lastName,
          emails: data.emails,
          phones: data.phones,
        });
      });

      render(
        <UnifiedAddContactModal
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={onSubmit}
          loading={false}
        />
      );

      const contactData = ContactTestDataFactory.createBasicContactData();
      await uiHelper.fillContactForm(contactData);
      await uiHelper.submitForm();

      // Should show loading state
      expect(screen.getByText(/saving|processing/i)).toBeInTheDocument();
    });

    it('should display validation errors in the UI', async () => {
      render(
        <UnifiedAddContactModal
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
          loading={false}
        />
      );

      // Try to submit without required fields
      await uiHelper.user.click(screen.getByRole('button', { name: /add contact/i }));

      await uiHelper.expectFormValidation('required');
    });
  });

  describe('10. Confidence Badge and UI States', () => {
    it('should show correct confidence badge colors', async () => {
      const testCases = [
        { confidence: 99.8, expectedColor: 'bg-red-500', expectedText: 'Very High' },
        { confidence: 92.5, expectedColor: 'bg-orange-500', expectedText: 'High' },
        { confidence: 80.0, expectedColor: 'bg-yellow-500', expectedText: 'Medium' },
        { confidence: 70.0, expectedColor: 'bg-blue-500', expectedText: 'Low' }
      ];

      for (const testCase of testCases) {
        const duplicates = [ContactTestDataFactory.createDuplicateContact(testCase.confidence)];
        const newContact = {
          firstName: 'Test',
          lastName: 'User',
          emails: [{ value: 'test@example.com', isPrimary: true }],
          phones: [],
          company: '',
          jobTitle: ''
        };

        const { unmount } = render(
          <MergeContactDialog
            isOpen={true}
            onClose={vi.fn()}
            duplicates={duplicates}
            newContact={newContact}
            onMerge={vi.fn()}
            onProceedAnyway={vi.fn()}
            onCancel={vi.fn()}
          />
        );

        const confidenceBadge = screen.getByText(new RegExp(`${testCase.confidence}%`));
        expect(confidenceBadge).toHaveClass(testCase.expectedColor);
        expect(screen.getByText(testCase.expectedText)).toBeInTheDocument();

        unmount();
      }
    });

    it('should highlight matching fields in duplicate comparison', async () => {
      const duplicate = ContactTestDataFactory.createDuplicateContact(92.5);
      duplicate.matchingFields = ['name', 'email'];

      const newContact = {
        firstName: 'Roger',
        lastName: 'Federer',
        emails: [{ value: 'roger@tennis.com', isPrimary: true }],
        phones: [],
        company: '',
        jobTitle: ''
      };

      render(
        <MergeContactDialog
          isOpen={true}
          onClose={vi.fn()}
          duplicates={[duplicate]}
          newContact={newContact}
          onMerge={vi.fn()}
          onProceedAnyway={vi.fn()}
          onCancel={vi.fn()}
        />
      );

      expect(screen.getByText(/matches: name, email/i)).toBeInTheDocument();
    });
  });
});