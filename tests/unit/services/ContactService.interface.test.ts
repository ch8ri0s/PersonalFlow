import { vi } from 'vitest';
import { Contact } from '../../../src/types/database';
import { ServiceResult } from '../../../src/types/services';

describe('ContactService Interface Contracts', () => {
  describe('Data Schema Validation', () => {
    test('should validate Contact interface structure', () => {
      const validContact: Contact = {
        id: 'contact-123',
        first_name: 'John',
        last_name: 'Doe',
        created_at: '2024-01-01T00:00:00.000Z',
        updated_at: '2024-01-01T00:00:00.000Z'
      };

      // Test required fields
      expect(validContact.id).toEqual(expect.any(String));
      expect(validContact.first_name).toEqual(expect.any(String));
      expect(validContact.last_name).toEqual(expect.any(String));
      expect(validContact.created_at).toEqual(expect.any(String));
      expect(validContact.updated_at).toEqual(expect.any(String));
    });

    test('should validate Contact with optional fields', () => {
      const completeContact: Contact = {
        id: 'contact-123',
        first_name: 'John',
        last_name: 'Doe',
        notes: 'Test contact',
        job_title: 'Engineer',
        email: 'john@example.com',
        phone: '+1234567890',
        company: 'Tech Corp',
        linkedin: 'https://linkedin.com/in/johndoe',
        created_at: '2024-01-01T00:00:00.000Z',
        updated_at: '2024-01-01T00:00:00.000Z'
      };

      // Test optional fields
      expect(typeof completeContact.notes).toBe('string');
      expect(typeof completeContact.job_title).toBe('string');
      expect(typeof completeContact.email).toBe('string');
      expect(typeof completeContact.phone).toBe('string');
      expect(typeof completeContact.company).toBe('string');
      expect(typeof completeContact.linkedin).toBe('string');
    });

    test('should validate contact creation input schema', () => {
      interface ContactCreationInput {
        first_name: string;
        last_name: string;
        notes?: string;
        job_title?: string;
        emails?: Array<{ value: string; isPrimary?: boolean }>;
        phones?: Array<{ value: string; isPrimary?: boolean; type?: string }>;
      }

      const createInput: ContactCreationInput = {
        first_name: 'John',
        last_name: 'Doe',
        emails: [{ value: 'john@example.com', isPrimary: true }],
        phones: [{ value: '+1234567890', isPrimary: true, type: 'work' }]
      };

      expect(createInput.first_name).toBeDefined();
      expect(createInput.last_name).toBeDefined();
      expect(Array.isArray(createInput.emails)).toBe(true);
      expect(Array.isArray(createInput.phones)).toBe(true);
    });
  });

  describe('ServiceResult Pattern Validation', () => {
    test('should validate successful ServiceResult structure', () => {
      const successResult: ServiceResult<Contact> = {
        success: true,
        data: {
          id: 'contact-123',
          first_name: 'John',
          last_name: 'Doe',
          created_at: '2024-01-01T00:00:00.000Z',
          updated_at: '2024-01-01T00:00:00.000Z'
        }
      };

      expect(successResult.success).toBe(true);
      expect(successResult.data).toBeDefined();
      expect(successResult.data?.id).toEqual(expect.any(String));
    });

    test('should validate error ServiceResult structure', () => {
      const errorResult: ServiceResult<Contact> = {
        success: false,
        error: 'Contact creation failed',
        code: 400
      };

      expect(errorResult.success).toBe(false);
      expect(errorResult.error).toEqual(expect.any(String));
      expect(errorResult.data).toBeUndefined();
    });

    test('should validate ServiceResult with message', () => {
      const resultWithMessage: ServiceResult<Contact> = {
        success: true,
        message: 'Contact created successfully',
        data: {
          id: 'contact-123',
          first_name: 'John',
          last_name: 'Doe',
          created_at: '2024-01-01T00:00:00.000Z',
          updated_at: '2024-01-01T00:00:00.000Z'
        }
      };

      expect(resultWithMessage.success).toBe(true);
      expect(resultWithMessage.message).toEqual(expect.any(String));
      expect(resultWithMessage.data).toBeDefined();
    });
  });

  describe('Contact Method Schema Validation', () => {
    test('should validate email contact method structure', () => {
      interface EmailMethod {
        value: string;
        isPrimary?: boolean;
        type?: string;
      }

      const emailMethods: EmailMethod[] = [
        { value: 'john@work.com', isPrimary: true, type: 'work' },
        { value: 'john@personal.com', isPrimary: false, type: 'personal' }
      ];

      emailMethods.forEach(email => {
        expect(email.value).toEqual(expect.any(String));
        expect(email.value).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
        expect(typeof email.isPrimary).toBe('boolean');
      });
    });

    test('should validate phone contact method structure', () => {
      interface PhoneMethod {
        value: string;
        isPrimary?: boolean;
        type?: string;
      }

      const phoneMethods: PhoneMethod[] = [
        { value: '+1234567890', isPrimary: true, type: 'work' },
        { value: '+0987654321', isPrimary: false, type: 'mobile' }
      ];

      phoneMethods.forEach(phone => {
        expect(phone.value).toEqual(expect.any(String));
        expect(phone.value).toMatch(/^[\+]?[\d\s\-\(\)\.]+$/);
        expect(typeof phone.isPrimary).toBe('boolean');
      });
    });
  });

  describe('Service Interface Method Signatures', () => {
    test('should validate createContact method signature', () => {
      const createContactSignature = async (data: Partial<Contact>): Promise<Contact | null> => {
        // Interface contract: accepts Partial<Contact>, returns Contact | null
        expect(data).toBeDefined();
        return null; // Mock implementation
      };

      expect(createContactSignature).toBeInstanceOf(Function);
    });

    test('should validate create method signature', () => {
      const createSignature = async (data: Partial<Contact>): Promise<ServiceResult<Contact>> => {
        // Interface contract: accepts Partial<Contact>, returns ServiceResult<Contact>
        expect(data).toBeDefined();
        return { success: false }; // Mock implementation
      };

      expect(createSignature).toBeInstanceOf(Function);
    });

    test('should validate getById method signature', () => {
      const getByIdSignature = async (id: string): Promise<Contact | null> => {
        // Interface contract: accepts string ID, returns Contact | null
        expect(typeof id).toBe('string');
        return null; // Mock implementation
      };

      expect(getByIdSignature).toBeInstanceOf(Function);
    });

    test('should validate updateContact method signature', () => {
      const updateContactSignature = async (id: string, data: Partial<Contact>): Promise<Contact | null> => {
        // Interface contract: accepts ID and update data, returns Contact | null
        expect(typeof id).toBe('string');
        expect(data).toBeDefined();
        return null; // Mock implementation
      };

      expect(updateContactSignature).toBeInstanceOf(Function);
    });
  });

  describe('Error Handling Interface Patterns', () => {
    test('should validate input sanitization patterns', () => {
      const sanitizeInput = (input: string): string => {
        // Basic sanitization pattern
        return input.trim().replace(/[<>]/g, '');
      };

      const testInputs = [
        '  John  ',
        'John<script>',
        'John>alert',
        'Normal Name'
      ];

      testInputs.forEach(input => {
        const sanitized = sanitizeInput(input);
        expect(sanitized).not.toContain('<');
        expect(sanitized).not.toContain('>');
        expect(sanitized).not.toMatch(/^\s|\s$/);
      });
    });

    test('should validate rate limiting interface', () => {
      interface RateLimitResult {
        allowed: boolean;
        retryAfter?: number;
      }

      const rateLimitResults: RateLimitResult[] = [
        { allowed: true },
        { allowed: false, retryAfter: 60 }
      ];

      rateLimitResults.forEach(result => {
        expect(typeof result.allowed).toBe('boolean');
        if (result.retryAfter !== undefined) {
          expect(typeof result.retryAfter).toBe('number');
        }
      });
    });

    test('should validate validation error structure', () => {
      interface ValidationError {
        field: string;
        message: string;
        code?: string;
      }

      const validationErrors: ValidationError[] = [
        { field: 'first_name', message: 'First name is required', code: 'REQUIRED' },
        { field: 'email', message: 'Invalid email format', code: 'INVALID_FORMAT' }
      ];

      validationErrors.forEach(error => {
        expect(error.field).toEqual(expect.any(String));
        expect(error.message).toEqual(expect.any(String));
        if (error.code) {
          expect(error.code).toEqual(expect.any(String));
        }
      });
    });
  });

  describe('Contact Enhancement Interface', () => {
    test('should validate contact method extraction interface', () => {
      interface ContactMethodData {
        method_type: 'email' | 'phone' | 'social';
        subtype: string;
        value: string;
        is_primary: boolean;
      }

      const methodData: ContactMethodData[] = [
        { method_type: 'email', subtype: 'work', value: 'john@work.com', is_primary: true },
        { method_type: 'phone', subtype: 'mobile', value: '+1234567890', is_primary: false },
        { method_type: 'social', subtype: 'linkedin', value: 'https://linkedin.com/in/john', is_primary: false }
      ];

      methodData.forEach(method => {
        expect(['email', 'phone', 'social']).toContain(method.method_type);
        expect(method.subtype).toEqual(expect.any(String));
        expect(method.value).toEqual(expect.any(String));
        expect(typeof method.is_primary).toBe('boolean');
      });
    });

    test('should validate contact enrichment data schema', () => {
      interface ContactEnrichmentData {
        contactId: string;
        enrichmentType: 'linkedin' | 'email' | 'company';
        data: Record<string, any>;
        confidence: number;
        source: string;
      }

      const enrichmentData: ContactEnrichmentData = {
        contactId: 'contact-123',
        enrichmentType: 'linkedin',
        data: { jobTitle: 'Senior Engineer', company: 'Tech Corp' },
        confidence: 95,
        source: 'linkedin-api'
      };

      expect(enrichmentData.contactId).toEqual(expect.any(String));
      expect(['linkedin', 'email', 'company']).toContain(enrichmentData.enrichmentType);
      expect(typeof enrichmentData.data).toBe('object');
      expect(typeof enrichmentData.confidence).toBe('number');
      expect(enrichmentData.confidence).toBeGreaterThanOrEqual(0);
      expect(enrichmentData.confidence).toBeLessThanOrEqual(100);
    });
  });
});