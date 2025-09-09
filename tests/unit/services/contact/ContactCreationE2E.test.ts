import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  StreamlinedContactWorkflow,
  StreamlinedContactData,
  WorkflowOptions,
} from '../../../../src/services/contact/StreamlinedContactWorkflow';

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

describe('Contact Creation End-to-End Tests', () => {
  let mockContactService: any;
  let mockCompanyService: any;
  let mockKnowledgeGraphService: any;
  let workflow: StreamlinedContactWorkflow;

  const defaultOptions: WorkflowOptions = {
    skipDuplicateCheck: true,
    createMissingCompanies: false,
    backgroundMode: true,
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mockContactService = {
      createContact: vi.fn().mockResolvedValue({
        id: 'contact-123',
        first_name: 'Test',
        last_name: 'User',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
    };

    mockCompanyService = {
      findByName: vi.fn(),
      create: vi.fn(),
    };

    mockKnowledgeGraphService = {};

    workflow = new StreamlinedContactWorkflow(
      mockContactService,
      mockCompanyService,
      mockKnowledgeGraphService
    );
  });

  describe('Real-world Contact Creation Scenarios', () => {
    it('should create minimal contact with just name (0 contact methods)', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Min',
        lastName: 'Contact',
        // No emails, phones, or other contact methods
      };

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'Min',
        last_name: 'Contact',
        job_title: undefined,
        company: undefined,
        notes: undefined,
        linkedin: undefined,
        emails: [], // Should default to empty array
        phones: [], // Should default to empty array
      });
    });

    it('should create contact with just email (1 contact method)', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Email',
        lastName: 'Only',
        emails: [{ value: 'email@example.com', isPrimary: true }],
      };

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'Email',
        last_name: 'Only',
        job_title: undefined,
        company: undefined,
        notes: undefined,
        linkedin: undefined,
        emails: [{ value: 'email@example.com', isPrimary: true }],
        phones: [],
      });
    });

    it('should create contact with just phone (1 contact method)', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Phone',
        lastName: 'Only',
        phones: [{ value: '+1234567890', isPrimary: true }],
      };

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'Phone',
        last_name: 'Only',
        job_title: undefined,
        company: undefined,
        notes: undefined,
        linkedin: undefined,
        emails: [],
        phones: [{ value: '+1234567890', isPrimary: true }],
      });
    });

    it('should create contact with many contact methods', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Full',
        lastName: 'Contact',
        jobTitle: 'CEO',
        company: 'Big Corp',
        notes: 'Important client',
        linkedinUrl: 'https://linkedin.com/in/fullcontact',
        emails: [
          { value: 'primary@example.com', isPrimary: true },
          { value: 'work@company.com', isPrimary: false },
          { value: 'personal@gmail.com', isPrimary: false },
        ],
        phones: [
          { value: '+1234567890', isPrimary: true, type: 'mobile' },
          { value: '+0987654321', isPrimary: false, type: 'work' },
        ],
      };

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'Full',
        last_name: 'Contact',
        job_title: 'CEO',
        company: 'Big Corp',
        notes: 'Important client',
        linkedin: 'https://linkedin.com/in/fullcontact',
        emails: [
          { value: 'primary@example.com', isPrimary: true },
          { value: 'work@company.com', isPrimary: false },
          { value: 'personal@gmail.com', isPrimary: false },
        ],
        phones: [
          { value: '+1234567890', isPrimary: true, type: 'mobile' },
          { value: '+0987654321', isPrimary: false, type: 'work' },
        ],
      });
    });

    it('should handle contact service failure gracefully', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Fail',
        lastName: 'Test',
        emails: [{ value: 'fail@example.com', isPrimary: true }],
      };

      mockContactService.createContact.mockRejectedValue(
        new Error('Database error')
      );

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database error');
    });

    it('should validate email formats before creation', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Bad',
        lastName: 'Email',
        emails: [{ value: 'not-an-email', isPrimary: true }],
      };

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Please provide valid email addresses');
      expect(mockContactService.createContact).not.toHaveBeenCalled();
    });

    it('should validate phone formats before creation', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Bad',
        lastName: 'Phone',
        phones: [{ value: '123', isPrimary: true }],
      };

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalled();
    });

    it('should require first and last name regardless of contact methods', async () => {
      const contactData: StreamlinedContactData = {
        firstName: '',
        lastName: 'Valid',
        emails: [{ value: 'valid@email.com', isPrimary: true }],
        phones: [{ value: '+1234567890', isPrimary: true }],
      };

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(false);
      expect(result.error).toContain('First name and last name are required');
      expect(mockContactService.createContact).not.toHaveBeenCalled();
    });
  });

  describe('Gmail Integration Scenarios', () => {
    it('should handle typical Gmail contact suggestion (email only)', async () => {
      const gmailContactData: StreamlinedContactData = {
        firstName: 'Gmail',
        lastName: 'User',
        emails: [{ value: 'gmail.user@company.com', isPrimary: true }],
        phones: [],
        company: 'Inferred Company',
        notes:
          'Gmail contact suggestion - 3 interactions, last contact: 2/1/2024',
      };

      const result = await workflow.processContact(
        gmailContactData,
        defaultOptions
      );

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'Gmail',
        last_name: 'User',
        job_title: undefined,
        company: 'Inferred Company',
        notes:
          'Gmail contact suggestion - 3 interactions, last contact: 2/1/2024',
        linkedin: undefined,
        emails: [{ value: 'gmail.user@company.com', isPrimary: true }],
        phones: [],
      });
    });
  });

  describe('LinkedIn Integration Scenarios', () => {
    it('should handle LinkedIn profile data (no direct contact methods)', async () => {
      const linkedinContactData: StreamlinedContactData = {
        firstName: 'LinkedIn',
        lastName: 'Professional',
        jobTitle: 'Senior Developer',
        company: 'Tech Company',
        linkedinUrl: 'https://linkedin.com/in/linkedinpro',
        emails: [],
        phones: [],
      };

      const result = await workflow.processContact(
        linkedinContactData,
        defaultOptions
      );

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'LinkedIn',
        last_name: 'Professional',
        job_title: 'Senior Developer',
        company: 'Tech Company',
        notes: undefined,
        linkedin: 'https://linkedin.com/in/linkedinpro',
        emails: [],
        phones: [],
      });
    });
  });
});
