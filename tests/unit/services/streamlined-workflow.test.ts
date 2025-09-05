import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { StreamlinedContactWorkflow } from '../../../src/services/contact/StreamlinedContactWorkflow';
import type { StreamlinedContactData, WorkflowOptions } from '../../../src/services/contact/StreamlinedContactWorkflow';

// Mock the internal dependency classes
vi.mock('../../../src/services/contact/ContactValidator', () => ({
  ContactValidator: vi.fn().mockImplementation(() => ({
    validate: vi.fn().mockResolvedValue({ success: true })
  }))
}));

vi.mock('../../../src/services/contact/CompanyResolver', () => ({
  CompanyResolver: vi.fn().mockImplementation(() => ({
    extractCompanyFromContact: vi.fn().mockResolvedValue({ success: false })
  }))
}));

vi.mock('../../../src/services/contact/EmploymentRelationshipManager', () => ({
  EmploymentRelationshipManager: vi.fn().mockImplementation(() => ({
    createEmploymentRelationship: vi.fn().mockResolvedValue({ success: false })
  }))
}));

vi.mock('../../../src/services/contact/ContactMergeProcessor', () => ({
  ContactMergeProcessor: vi.fn().mockImplementation(() => ({
    executeMergeWorkflow: vi.fn().mockResolvedValue({ success: true })
  }))
}));

// Mock all dependencies
const mockContactService = {
  createContact: vi.fn(),
  updateContact: vi.fn(),
  getAll: vi.fn()
};

const mockCompanyService = {
  create: vi.fn(),
  findByName: vi.fn()
};

const mockKnowledgeGraphService = {
  createEntity: vi.fn(),
  createRelation: vi.fn()
};

const mockDeduplicationService = {
  checkForDuplicates: vi.fn()
};

describe('StreamlinedContactWorkflow', () => {
  let workflow: StreamlinedContactWorkflow;

  beforeEach(() => {
    vi.clearAllMocks();
    
    workflow = new StreamlinedContactWorkflow(
      mockContactService as any,
      mockCompanyService as any,
      mockKnowledgeGraphService as any,
      mockDeduplicationService as any
    );
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('processContact', () => {
    it('creates a minimal contact successfully', async () => {
      // Mock successful responses
      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      mockContactService.createContact.mockResolvedValue({
        id: 'contact-123',
        first_name: 'John',
        last_name: 'Doe'
      });

      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe'
      };

      const options: WorkflowOptions = {
        backgroundMode: true,
        skipDuplicateCheck: false
      };

      const result = await workflow.processContact(contactData, options);

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('contact-123');
      expect(result.data?.isNewContact).toBe(true);
      expect(result.data?.duplicateAction).toBe('none');
    });

    it('creates a contact with email and phone', async () => {
      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      mockContactService.createContact.mockResolvedValue({
        id: 'contact-456',
        first_name: 'Jane',
        last_name: 'Smith'
      });

      const contactData: StreamlinedContactData = {
        firstName: 'Jane',
        lastName: 'Smith',
        emails: [{ value: 'jane.smith@example.com', isPrimary: true }],
        phones: [{ value: '+1-555-123-4567', isPrimary: true, type: 'work' }]
      };

      const result = await workflow.processContact(contactData, {
        backgroundMode: true
      });

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('contact-456');
      
      // Verify the contact was created with the right data
      expect(mockContactService.createContact).toHaveBeenCalledWith(
        expect.objectContaining({
          first_name: 'Jane',
          last_name: 'Smith',
          emails: expect.arrayContaining([
            expect.objectContaining({
              value: 'jane.smith@example.com',
              isPrimary: true
            })
          ]),
          phones: expect.arrayContaining([
            expect.objectContaining({
              value: '+1-555-123-4567',
              isPrimary: true,
              type: 'work'
            })
          ])
        })
      );
    });

    it('handles validation errors correctly', async () => {
      const contactData: StreamlinedContactData = {
        firstName: '', // Invalid empty first name
        lastName: 'Test'
      };

      const result = await workflow.processContact(contactData, {
        backgroundMode: true
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('First name and last name are required');
    });

    it('handles invalid email format', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Test',
        lastName: 'User',
        emails: [{ value: 'invalid-email-format', isPrimary: true }]
      };

      const result = await workflow.processContact(contactData, {
        backgroundMode: true
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid email format');
    });

    it('handles invalid phone format', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Test',
        lastName: 'User',
        phones: [{ value: 'abc', isPrimary: true }]
      };

      const result = await workflow.processContact(contactData, {
        backgroundMode: true
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid phone format');
    });

    it('handles duplicate detection', async () => {
      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: true,
        confidence: 90,
        possibleDuplicates: [{
          id: 'existing-123',
          name: 'John Doe',
          confidence: 90
        }]
      });

      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john.doe@example.com', isPrimary: true }]
      };

      const result = await workflow.processContact(contactData, {
        backgroundMode: false, // Interactive mode
        duplicateThreshold: 80
      });

      expect(result.success).toBe(true);
      expect(result.data?.requiresConfirmation).toBe(true);
      expect(result.data?.confirmationData?.duplicates).toHaveLength(1);
    });

    it('creates contact with company information', async () => {
      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      mockContactService.createContact.mockResolvedValue({
        id: 'contact-789',
        first_name: 'Bob',
        last_name: 'Wilson'
      });

      mockKnowledgeGraphService.createRelation.mockResolvedValue({
        success: true,
        data: { id: 'relation-123' }
      });

      // Mock company resolver to return a company ID
      const resolveCompanyMock = vi.fn().mockResolvedValue({
        success: true,
        data: {
          companyId: 'company-123',
          isNewCompany: true
        }
      });

      // Mock the company resolver
      workflow['companyResolver'] = {
        resolveCompany: resolveCompanyMock
      } as any;

      const contactData: StreamlinedContactData = {
        firstName: 'Bob',
        lastName: 'Wilson',
        company: 'Tech Corp',
        jobTitle: 'Software Engineer',
        emails: [{ value: 'bob@techcorp.com', isPrimary: true }]
      };

      const result = await workflow.processContact(contactData, {
        backgroundMode: true,
        createMissingCompanies: true
      });

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('contact-789');
      expect(result.data?.companyId).toBe('company-123');
      expect(result.data?.isNewCompany).toBe(true);
      expect(result.data?.companyAction).toBe('created');
    });

    it('handles special characters in names', async () => {
      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      mockContactService.createContact.mockResolvedValue({
        id: 'special-contact-123',
        first_name: 'José',
        last_name: "O'Connor"
      });

      const contactData: StreamlinedContactData = {
        firstName: 'José',
        lastName: "O'Connor",
        emails: [{ value: 'josé.oconnor@éxample.com', isPrimary: true }],
        notes: 'Special chars test: àáâãäåæçèéêë'
      };

      const result = await workflow.processContact(contactData, {
        backgroundMode: true
      });

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('special-contact-123');
    });

    it('handles contacts with no email or phone', async () => {
      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      mockContactService.createContact.mockResolvedValue({
        id: 'minimal-contact-123',
        first_name: 'Minimal',
        last_name: 'Contact'
      });

      const contactData: StreamlinedContactData = {
        firstName: 'Minimal',
        lastName: 'Contact',
        notes: 'Contact with no email or phone'
      };

      const result = await workflow.processContact(contactData, {
        backgroundMode: true
      });

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('minimal-contact-123');
    });
  });

  describe('processContactBackground', () => {
    it('processes contact with smart defaults', async () => {
      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      mockContactService.createContact.mockResolvedValue({
        id: 'bg-contact-123',
        first_name: 'Background',
        last_name: 'User'
      });

      const contactData: StreamlinedContactData = {
        firstName: 'Background',
        lastName: 'User'
      };

      const result = await workflow.processContactBackground(contactData);

      expect(result.success).toBe(true);
      expect(result.data?.contactId).toBe('bg-contact-123');
    });
  });

  describe('Edge Cases and Error Handling', () => {
    it('handles service failures gracefully', async () => {
      mockDeduplicationService.checkForDuplicates.mockRejectedValue(
        new Error('Deduplication service unavailable')
      );

      const contactData: StreamlinedContactData = {
        firstName: 'Test',
        lastName: 'User'
      };

      const result = await workflow.processContact(contactData, {
        backgroundMode: true
      });

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('handles contact creation failure', async () => {
      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      mockContactService.createContact.mockResolvedValue(null);

      const contactData: StreamlinedContactData = {
        firstName: 'Test',
        lastName: 'User'
      };

      const result = await workflow.processContact(contactData, {
        backgroundMode: true
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Contact creation failed');
    });

    it('skips duplicate check when requested', async () => {
      mockContactService.createContact.mockResolvedValue({
        id: 'skip-dup-123',
        first_name: 'Skip',
        last_name: 'Duplicates'
      });

      const contactData: StreamlinedContactData = {
        firstName: 'Skip',
        lastName: 'Duplicates'
      };

      const result = await workflow.processContact(contactData, {
        backgroundMode: true,
        skipDuplicateCheck: true
      });

      expect(result.success).toBe(true);
      expect(mockDeduplicationService.checkForDuplicates).not.toHaveBeenCalled();
    });

    it('skips company extraction when requested', async () => {
      mockDeduplicationService.checkForDuplicates.mockResolvedValue({
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: []
      });

      mockContactService.createContact.mockResolvedValue({
        id: 'skip-company-123',
        first_name: 'Skip',
        last_name: 'Company'
      });

      const contactData: StreamlinedContactData = {
        firstName: 'Skip',
        lastName: 'Company',
        company: 'Some Corp'
      };

      const result = await workflow.processContact(contactData, {
        backgroundMode: true,
        skipCompanyExtraction: true
      });

      expect(result.success).toBe(true);
      expect(result.data?.companyAction).toBe('none');
    });
  });
});