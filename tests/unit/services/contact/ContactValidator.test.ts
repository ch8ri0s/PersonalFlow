import { ContactValidator } from '../../../../src/services/contact/ContactValidator';
import { WorkflowStepData } from '../../../../src/services/contact/ContactWorkflowOrchestrator';

describe('ContactValidator', () => {
  let validator: ContactValidator;

  beforeEach(() => {
    validator = new ContactValidator();
  });

  describe('validateWorkflowData', () => {
    test('should validate complete valid workflow data', async () => {
      const workflowData: WorkflowStepData = {
        information: {
          firstName: 'John',
          lastName: 'Doe',
          jobTitle: 'Engineer',
          emails: [{ value: 'john@example.com', isPrimary: true }],
          phones: [{ value: '+1234567890', isPrimary: true }]
        }
      };

      const result = await validator.validateWorkflowData(workflowData);

      expect(result.success).toBe(true);
    });

    test('should reject missing information data', async () => {
      const workflowData: WorkflowStepData = {};

      const result = await validator.validateWorkflowData(workflowData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Information step data is required');
    });

    test('should reject empty first name', async () => {
      const workflowData: WorkflowStepData = {
        information: {
          firstName: '',
          lastName: 'Doe'
        }
      };

      const result = await validator.validateWorkflowData(workflowData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('First name and last name are required');
    });

    test('should reject empty last name', async () => {
      const workflowData: WorkflowStepData = {
        information: {
          firstName: 'John',
          lastName: ''
        }
      };

      const result = await validator.validateWorkflowData(workflowData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('First name and last name are required');
    });

    test('should reject whitespace-only names', async () => {
      const workflowData: WorkflowStepData = {
        information: {
          firstName: '   ',
          lastName: '   '
        }
      };

      const result = await validator.validateWorkflowData(workflowData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('First name and last name are required');
    });

    test('should validate email format', async () => {
      const workflowData: WorkflowStepData = {
        information: {
          firstName: 'John',
          lastName: 'Doe',
          emails: [{ value: 'invalid-email', isPrimary: true }]
        }
      };

      const result = await validator.validateWorkflowData(workflowData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Please provide valid email addresses');
    });

    test('should accept valid email formats', async () => {
      const validEmails = [
        'test@example.com',
        'user.name@domain.co.uk',
        'firstname+lastname@company.org',
        'email123@test-domain.com'
      ];

      for (const email of validEmails) {
        const workflowData: WorkflowStepData = {
          information: {
            firstName: 'John',
            lastName: 'Doe',
            emails: [{ value: email, isPrimary: true }]
          }
        };

        const result = await validator.validateWorkflowData(workflowData);
        expect(result.success).toBe(true);
      }
    });

    test('should accept empty emails array', async () => {
      const workflowData: WorkflowStepData = {
        information: {
          firstName: 'John',
          lastName: 'Doe',
          emails: []
        }
      };

      const result = await validator.validateWorkflowData(workflowData);

      expect(result.success).toBe(true);
    });
  });

  describe('validateContactInformation', () => {
    test('should validate complete contact information', () => {
      const information = {
        firstName: 'John',
        lastName: 'Doe',
        jobTitle: 'Engineer',
        emails: [{ value: 'john@example.com', isPrimary: true }],
        phones: [{ value: '+1234567890', isPrimary: true }]
      };

      const result = validator.validateContactInformation(information);

      expect(result.success).toBe(true);
    });

    test('should reject null information', () => {
      const result = validator.validateContactInformation(null);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact information is required');
    });

    test('should validate multiple emails', () => {
      const information = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [
          { value: 'john@work.com', isPrimary: true },
          { value: 'john@personal.com', isPrimary: false },
          { value: 'john.doe@company.org', isPrimary: false }
        ]
      };

      const result = validator.validateContactInformation(information);

      expect(result.success).toBe(true);
    });

    test('should reject mixed valid and invalid emails', () => {
      const information = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [
          { value: 'john@valid.com', isPrimary: true },
          { value: 'invalid-email', isPrimary: false }
        ]
      };

      const result = validator.validateContactInformation(information);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid email format');
    });
  });

  describe('validateEmails', () => {
    test('should validate proper email formats', () => {
      const emails = [
        { value: 'test@example.com', isPrimary: true },
        { value: 'user@domain.org', isPrimary: false }
      ];

      const result = (validator as any).validateEmails(emails);

      expect(result.success).toBe(true);
    });

    test('should reject empty email values', () => {
      const emails = [{ value: '', isPrimary: true }];

      const result = (validator as any).validateEmails(emails);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Email address cannot be empty');
    });

    test('should reject invalid email formats', () => {
      const invalidEmails = [
        'plaintext',
        '@missingusername.com',
        'username@',
        'username@.com',
        'username@domain',
        'username space@domain.com'
      ];

      for (const email of invalidEmails) {
        const emails = [{ value: email, isPrimary: true }];
        const result = (validator as any).validateEmails(emails);
        
        expect(result.success).toBe(false);
        expect(result.error).toContain('Invalid email format');
      }
    });
  });

  describe('validatePhones', () => {
    test('should validate proper phone formats', () => {
      const phones = [
        { value: '+1234567890', isPrimary: true },
        { value: '(555) 123-4567', isPrimary: false },
        { value: '555.123.4567', isPrimary: false },
        { value: '555-123-4567', isPrimary: false }
      ];

      const result = (validator as any).validatePhones(phones);

      expect(result.success).toBe(true);
    });

    test('should reject empty phone values', () => {
      const phones = [{ value: '', isPrimary: true }];

      const result = (validator as any).validatePhones(phones);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Phone number cannot be empty');
    });

    test('should reject too short phone numbers', () => {
      const phones = [{ value: '123', isPrimary: true }];

      const result = (validator as any).validatePhones(phones);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Phone number too short');
    });

    test('should reject invalid phone formats', () => {
      const invalidPhones = [
        'not-a-phone',
        'abc-def-ghij',
        '12345@67890'
      ];

      for (const phone of invalidPhones) {
        const phones = [{ value: phone, isPrimary: true }];
        const result = (validator as any).validatePhones(phones);
        
        expect(result.success).toBe(false);
        expect(result.error).toContain('Invalid phone format');
      }
    });
  });

  describe('validateCompanyData', () => {
    test('should validate complete company data', () => {
      const companyData = {
        company: {
          name: 'Acme Corp',
          domain: 'acme.com',
          industry: 'Technology'
        },
        employment: {
          title: 'Software Engineer',
          startDate: '2023-01-15',
          isCurrent: true
        }
      };

      const result = validator.validateCompanyData(companyData);

      expect(result.success).toBe(true);
    });

    test('should reject missing company name', () => {
      const companyData = {
        company: {
          name: '',
          domain: 'acme.com'
        }
      };

      const result = validator.validateCompanyData(companyData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Company name is required');
    });

    test('should reject invalid date formats', () => {
      const companyData = {
        company: { name: 'Acme Corp' },
        employment: {
          title: 'Engineer',
          startDate: 'invalid-date',
          isCurrent: true
        }
      };

      const result = validator.validateCompanyData(companyData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid start date format');
    });

    test('should reject end date before start date', () => {
      const companyData = {
        company: { name: 'Acme Corp' },
        employment: {
          title: 'Engineer',
          startDate: '2023-06-01',
          endDate: '2023-01-01',
          isCurrent: false
        }
      };

      const result = validator.validateCompanyData(companyData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('End date must be after start date');
    });
  });

  describe('validateDeduplicationData', () => {
    test('should validate merge action with contact ID', () => {
      const deduplicationData = {
        hasDuplicates: true,
        action: 'merge' as const,
        contactId: 'contact-123',
        confidence: 95
      };

      const result = validator.validateDeduplicationData(deduplicationData);

      expect(result.success).toBe(true);
    });

    test('should reject merge action without contact ID', () => {
      const deduplicationData = {
        hasDuplicates: true,
        action: 'merge' as const
      };

      const result = validator.validateDeduplicationData(deduplicationData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Contact ID is required for merge action');
    });

    test('should reject invalid confidence scores', () => {
      const invalidConfidences = [-1, 101, 150];

      for (const confidence of invalidConfidences) {
        const deduplicationData = {
          hasDuplicates: true,
          action: 'create_new' as const,
          confidence
        };

        const result = validator.validateDeduplicationData(deduplicationData);
        
        expect(result.success).toBe(false);
        expect(result.error).toBe('Confidence score must be between 0 and 100');
      }
    });

    test('should accept valid confidence scores', () => {
      const validConfidences = [0, 50, 85, 100];

      for (const confidence of validConfidences) {
        const deduplicationData = {
          hasDuplicates: true,
          action: 'create_new' as const,
          confidence
        };

        const result = validator.validateDeduplicationData(deduplicationData);
        
        expect(result.success).toBe(true);
      }
    });

    test('should accept undefined deduplication data', () => {
      const result = validator.validateDeduplicationData(undefined);

      expect(result.success).toBe(true);
    });
  });
});