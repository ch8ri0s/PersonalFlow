import { describe, it, expect, vi, beforeEach } from 'vitest';
import { StreamlinedContactWorkflow, StreamlinedContactData, WorkflowOptions } from '../../../../src/services/contact/StreamlinedContactWorkflow';
import { ContactService } from '../../../../src/services/ContactService';
import { CompanyService } from '../../../../src/services/company/CompanyService';
import KnowledgeGraphService from '../../../../src/services/KnowledgeGraphService';

// Mock logger
vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
    error: vi.fn()
  }
}));

// Mock services
vi.mock('../../../../src/services/ContactService');
vi.mock('../../../../src/services/company/CompanyService');
vi.mock('../../../../src/services/KnowledgeGraphService');

describe('StreamlinedContactWorkflow - Contact Method Variations', () => {
  let workflow: StreamlinedContactWorkflow;
  let mockContactService: jest.Mocked<ContactService>;
  let mockCompanyService: jest.Mocked<CompanyService>;
  let mockKnowledgeGraphService: jest.Mocked<KnowledgeGraphService>;

  const defaultOptions: WorkflowOptions = {
    skipDuplicateCheck: true, // Skip dedup for these focused tests
    createMissingCompanies: false,
    backgroundMode: true
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mockContactService = {
      createContact: vi.fn(),
      getById: vi.fn(),
      update: vi.fn(),
      getAll: vi.fn()
    } as any;

    mockCompanyService = {
      findByName: vi.fn(),
      create: vi.fn()
    } as any;

    mockKnowledgeGraphService = {} as any;

    workflow = new StreamlinedContactWorkflow(
      mockContactService,
      mockCompanyService,
      mockKnowledgeGraphService
    );
  });

  describe('Contact Creation with 0 Contact Methods', () => {
    it('should successfully create contact with no emails or phones', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'John',
        lastName: 'Doe',
        jobTitle: 'Developer',
        company: 'Test Corp',
        // No emails or phones arrays
      };

      // Mock successful contact creation
      mockContactService.createContact.mockResolvedValue({
        id: 'contact-no-methods-123',
        first_name: 'John',
        last_name: 'Doe',
        job_title: 'Developer',
        company: 'Test Corp',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'John',
        last_name: 'Doe',
        job_title: 'Developer',
        company: 'Test Corp',
        notes: undefined,
        linkedin: undefined,
        emails: [], // Should default to empty array
        phones: [] // Should default to empty array
      });
    });

    it('should successfully create contact with explicitly empty arrays', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Jane',
        lastName: 'Smith',
        emails: [], // Explicitly empty
        phones: []  // Explicitly empty
      };

      mockContactService.createContact.mockResolvedValue({
        id: 'contact-empty-arrays-456',
        first_name: 'Jane',
        last_name: 'Smith',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'Jane',
        last_name: 'Smith',
        job_title: undefined,
        company: undefined,
        notes: undefined,
        linkedin: undefined,
        emails: [],
        phones: []
      });
    });
  });

  describe('Contact Creation with 1 Contact Method', () => {
    it('should successfully create contact with only one email', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Alice',
        lastName: 'Johnson',
        emails: [{ value: 'alice@example.com', isPrimary: true }],
        phones: [] // Explicitly empty phones
      };

      mockContactService.createContact.mockResolvedValue({
        id: 'contact-one-email-789',
        first_name: 'Alice',
        last_name: 'Johnson',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'Alice',
        last_name: 'Johnson',
        job_title: undefined,
        company: undefined,
        notes: undefined,
        linkedin: undefined,
        emails: [{ value: 'alice@example.com', isPrimary: true }],
        phones: []
      });
    });

    it('should successfully create contact with only one phone', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Bob',
        lastName: 'Wilson',
        emails: [], // Explicitly empty emails
        phones: [{ value: '+1234567890', isPrimary: true, type: 'mobile' }]
      };

      mockContactService.createContact.mockResolvedValue({
        id: 'contact-one-phone-101',
        first_name: 'Bob',
        last_name: 'Wilson',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'Bob',
        last_name: 'Wilson',
        job_title: undefined,
        company: undefined,
        notes: undefined,
        linkedin: undefined,
        emails: [],
        phones: [{ value: '+1234567890', isPrimary: true, type: 'mobile' }]
      });
    });

    it('should validate single email format', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Invalid',
        lastName: 'Email',
        emails: [{ value: 'not-an-email', isPrimary: true }],
        phones: []
      };

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid email format: not-an-email');
      expect(mockContactService.createContact).not.toHaveBeenCalled();
    });

    it('should validate single phone format', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Invalid',
        lastName: 'Phone',
        emails: [],
        phones: [{ value: '123', isPrimary: true }] // Too short
      };

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Phone number too short: 123');
      expect(mockContactService.createContact).not.toHaveBeenCalled();
    });
  });

  describe('Contact Creation with Many Contact Methods', () => {
    it('should successfully create contact with multiple emails and phones', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Multi',
        lastName: 'Contact',
        emails: [
          { value: 'primary@example.com', isPrimary: true },
          { value: 'secondary@example.com', isPrimary: false },
          { value: 'work@company.com', isPrimary: false }
        ],
        phones: [
          { value: '+1234567890', isPrimary: true, type: 'mobile' },
          { value: '+0987654321', isPrimary: false, type: 'work' },
          { value: '+1122334455', isPrimary: false, type: 'home' }
        ]
      };

      mockContactService.createContact.mockResolvedValue({
        id: 'contact-multi-methods-202',
        first_name: 'Multi',
        last_name: 'Contact',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'Multi',
        last_name: 'Contact',
        job_title: undefined,
        company: undefined,
        notes: undefined,
        linkedin: undefined,
        emails: [
          { value: 'primary@example.com', isPrimary: true },
          { value: 'secondary@example.com', isPrimary: false },
          { value: 'work@company.com', isPrimary: false }
        ],
        phones: [
          { value: '+1234567890', isPrimary: true, type: 'mobile' },
          { value: '+0987654321', isPrimary: false, type: 'work' },
          { value: '+1122334455', isPrimary: false, type: 'home' }
        ]
      });
    });

    it('should validate all emails in a multi-email contact', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Mixed',
        lastName: 'Emails',
        emails: [
          { value: 'good@example.com', isPrimary: true },
          { value: 'bad-email', isPrimary: false }, // Invalid
          { value: 'also-good@test.com', isPrimary: false }
        ],
        phones: []
      };

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid email format: bad-email');
      expect(mockContactService.createContact).not.toHaveBeenCalled();
    });

    it('should validate all phones in a multi-phone contact', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Mixed',
        lastName: 'Phones',
        emails: [],
        phones: [
          { value: '+1234567890', isPrimary: true, type: 'mobile' },
          { value: '123', isPrimary: false, type: 'work' }, // Too short
          { value: '+0987654321', isPrimary: false, type: 'home' }
        ]
      };

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Phone number too short: 123');
      expect(mockContactService.createContact).not.toHaveBeenCalled();
    });

    it('should handle large numbers of contact methods efficiently', async () => {
      // Test with many contact methods to ensure no performance issues
      const manyEmails = Array.from({ length: 10 }, (_, i) => ({
        value: `email${i}@example.com`,
        isPrimary: i === 0
      }));

      const manyPhones = Array.from({ length: 10 }, (_, i) => ({
        value: `+123456789${i}`,
        isPrimary: i === 0,
        type: ['mobile', 'work', 'home'][i % 3]
      }));

      const contactData: StreamlinedContactData = {
        firstName: 'Many',
        lastName: 'Methods',
        emails: manyEmails,
        phones: manyPhones
      };

      mockContactService.createContact.mockResolvedValue({
        id: 'contact-many-methods-303',
        first_name: 'Many',
        last_name: 'Methods',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'Many',
        last_name: 'Methods',
        job_title: undefined,
        company: undefined,
        notes: undefined,
        linkedin: undefined,
        emails: manyEmails,
        phones: manyPhones
      });
    });
  });

  describe('Edge Cases and Error Handling', () => {
    it('should handle null/undefined contact method arrays gracefully', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Null',
        lastName: 'Arrays',
        emails: undefined,
        phones: null as any
      };

      mockContactService.createContact.mockResolvedValue({
        id: 'contact-null-arrays-404',
        first_name: 'Null',
        last_name: 'Arrays',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'Null',
        last_name: 'Arrays',
        job_title: undefined,
        company: undefined,
        notes: undefined,
        linkedin: undefined,
        emails: [], // Should convert to empty array
        phones: [] // Should convert to empty array
      });
    });

    it('should handle contact service errors gracefully', async () => {
      const contactData: StreamlinedContactData = {
        firstName: 'Service',
        lastName: 'Error',
        emails: [{ value: 'service@error.com', isPrimary: true }]
      };

      mockContactService.createContact.mockRejectedValue(new Error('Database connection failed'));

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Database connection failed');
    });

    it('should validate required fields regardless of contact methods', async () => {
      const contactData: StreamlinedContactData = {
        firstName: '', // Empty - should fail
        lastName: 'Valid',
        emails: [{ value: 'valid@email.com', isPrimary: true }],
        phones: [{ value: '+1234567890', isPrimary: true }]
      };

      const result = await workflow.processContact(contactData, defaultOptions);

      expect(result.success).toBe(false);
      expect(result.error).toContain('First name and last name are required');
      expect(mockContactService.createContact).not.toHaveBeenCalled();
    });
  });

  describe('Gmail/External Integration Scenarios', () => {
    it('should handle Gmail suggestion with only email (no phone)', async () => {
      const gmailContactData: StreamlinedContactData = {
        firstName: 'Gmail',
        lastName: 'Contact',
        emails: [{ value: 'gmail.contact@example.com', isPrimary: true }],
        phones: [], // Gmail might not have phone data
        company: 'Inferred Company',
        notes: 'Gmail contact suggestion - 5 interactions, last contact: 1/15/2024'
      };

      mockContactService.createContact.mockResolvedValue({
        id: 'gmail-contact-505',
        first_name: 'Gmail',
        last_name: 'Contact',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      const result = await workflow.processContact(gmailContactData, defaultOptions);

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'Gmail',
        last_name: 'Contact',
        job_title: undefined,
        company: 'Inferred Company',
        notes: 'Gmail contact suggestion - 5 interactions, last contact: 1/15/2024',
        linkedin: undefined,
        emails: [{ value: 'gmail.contact@example.com', isPrimary: true }],
        phones: []
      });
    });

    it('should handle LinkedIn contact with only profile URL (no contact methods)', async () => {
      const linkedinContactData: StreamlinedContactData = {
        firstName: 'LinkedIn',
        lastName: 'Professional',
        jobTitle: 'Software Engineer',
        company: 'Tech Corp',
        linkedinUrl: 'https://linkedin.com/in/professional',
        emails: [], // No contact methods from LinkedIn scraping
        phones: []
      };

      mockContactService.createContact.mockResolvedValue({
        id: 'linkedin-contact-606',
        first_name: 'LinkedIn',
        last_name: 'Professional',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      const result = await workflow.processContact(linkedinContactData, defaultOptions);

      expect(result.success).toBe(true);
      expect(mockContactService.createContact).toHaveBeenCalledWith({
        first_name: 'LinkedIn',
        last_name: 'Professional',
        job_title: 'Software Engineer',
        company: 'Tech Corp',
        notes: undefined,
        linkedin: 'https://linkedin.com/in/professional',
        emails: [],
        phones: []
      });
    });
  });
});