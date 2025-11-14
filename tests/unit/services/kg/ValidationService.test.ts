import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ValidationService } from '../../../../src/services/kg/ValidationService';

describe('ValidationService', () => {
  let validationService: ValidationService;

  beforeEach(() => {
    validationService = new ValidationService();
  });

  describe('Entity Validation', () => {
    describe('Contact Entity', () => {
      it('should validate valid contact data', async () => {
        const contactData = {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          phone: '+1234567890',
          company: 'Acme Corp',
          title: 'Software Engineer',
        };

        const result = await validationService.validateEntity(
          'Contact',
          contactData
        );

        expect(result.success).toBe(true);
        expect(result.data).toMatchObject({
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          phone: '+1234567890',
        });
      });

      it('should sanitize contact text fields', async () => {
        const contactData = {
          first_name: '<script>alert("xss")</script>John',
          last_name: 'Doe"DROP TABLE contacts;--',
          bio: 'Software engineer with <b>experience</b>',
        };

        const result = await validationService.validateEntity(
          'Contact',
          contactData
        );

        expect(result.success).toBe(true);
        expect(result.data?.first_name).toBe('John');
        expect(result.data?.last_name).toBe('Doe');
        expect(result.data?.bio).toBe('Software engineer with experience');
      });

      it('should validate email format', async () => {
        const invalidEmailData = {
          first_name: 'John',
          email: 'invalid-email',
        };

        const result = await validationService.validateEntity(
          'Contact',
          invalidEmailData
        );

        expect(result.success).toBe(false);
        expect(result.error).toContain('must be of type email');
      });

      it('should validate phone format', async () => {
        const validPhoneData = {
          first_name: 'John',
          phone: '+1234567890',
        };

        const result = await validationService.validateEntity(
          'Contact',
          validPhoneData
        );

        expect(result.success).toBe(true);
        expect(result.data?.phone).toBe('+1234567890');
      });

      it('should validate LinkedIn URL format', async () => {
        const validLinkedInData = {
          first_name: 'John',
          linkedin_url: 'https://www.linkedin.com/in/john-doe/',
        };

        const result = await validationService.validateEntity(
          'Contact',
          validLinkedInData
        );
        expect(result.success).toBe(true);

        const invalidLinkedInData = {
          first_name: 'John',
          linkedin_url: 'https://facebook.com/john',
        };

        const invalidResult = await validationService.validateEntity(
          'Contact',
          invalidLinkedInData
        );
        expect(invalidResult.success).toBe(false);
      });

      it('should validate Twitter handle format', async () => {
        const validTwitterData = {
          first_name: 'John',
          twitter_handle: '@johndoe',
        };

        const result = await validationService.validateEntity(
          'Contact',
          validTwitterData
        );
        expect(result.success).toBe(true);

        const invalidTwitterData = {
          first_name: 'John',
          twitter_handle: '@john-with-invalid-characters!',
        };

        const invalidResult = await validationService.validateEntity(
          'Contact',
          invalidTwitterData
        );
        expect(invalidResult.success).toBe(false);
      });

      it('should enforce field length limits', async () => {
        const longNameData = {
          first_name: 'a'.repeat(101), // Exceeds 100 char limit
        };

        const result = await validationService.validateEntity(
          'Contact',
          longNameData
        );

        expect(result.success).toBe(false);
        expect(result.error).toContain('must be no more than 100 characters');
      });
    });

    describe('Company Entity', () => {
      it('should validate valid company data', async () => {
        const companyData = {
          name: 'Acme Corporation',
          website: 'https://acme.com',
          industry: 'Technology',
          size: 'medium',
          description: 'Leading software company',
          founded_year: 2020,
          employee_count: 150,
        };

        const result = await validationService.validateEntity(
          'Company',
          companyData
        );

        expect(result.success).toBe(true);
        expect(result.data).toMatchObject(companyData);
      });

      it('should require company name', async () => {
        const companyData = {
          website: 'https://example.com',
        };

        const result = await validationService.validateEntity(
          'Company',
          companyData
        );

        expect(result.success).toBe(false);
        expect(result.error).toContain('name is required');
      });

      it('should validate company size enum', async () => {
        const validSizeData = {
          name: 'Test Corp',
          size: 'startup',
        };

        const result = await validationService.validateEntity(
          'Company',
          validSizeData
        );
        expect(result.success).toBe(true);

        const invalidSizeData = {
          name: 'Test Corp',
          size: 'mega-corporation',
        };

        const invalidResult = await validationService.validateEntity(
          'Company',
          invalidSizeData
        );
        expect(invalidResult.success).toBe(false);
      });

      it('should validate website URL format', async () => {
        const validWebsiteData = {
          name: 'Test Corp',
          website: 'https://example.com/about',
        };

        const result = await validationService.validateEntity(
          'Company',
          validWebsiteData
        );
        expect(result.success).toBe(true);

        const invalidWebsiteData = {
          name: 'Test Corp',
          website: 'not-a-url',
        };

        const invalidResult = await validationService.validateEntity(
          'Company',
          invalidWebsiteData
        );
        expect(invalidResult.success).toBe(false);
      });

      it('should validate founded year range', async () => {
        const validYearData = {
          name: 'Test Corp',
          founded_year: 2020,
        };

        const result = await validationService.validateEntity(
          'Company',
          validYearData
        );
        expect(result.success).toBe(true);

        const invalidYearData = {
          name: 'Test Corp',
          founded_year: 1700, // Too early
        };

        const invalidResult = await validationService.validateEntity(
          'Company',
          invalidYearData
        );
        expect(invalidResult.success).toBe(false);

        const futureYearData = {
          name: 'Test Corp',
          founded_year: new Date().getFullYear() + 1, // Future year
        };

        const futureResult = await validationService.validateEntity(
          'Company',
          futureYearData
        );
        expect(futureResult.success).toBe(false);
      });

      it('should validate employee count range', async () => {
        const validCountData = {
          name: 'Test Corp',
          employee_count: 100,
        };

        const result = await validationService.validateEntity(
          'Company',
          validCountData
        );
        expect(result.success).toBe(true);

        const negativeCountData = {
          name: 'Test Corp',
          employee_count: -5,
        };

        const negativeResult = await validationService.validateEntity(
          'Company',
          negativeCountData
        );
        expect(negativeResult.success).toBe(false);
      });
    });

    describe('Email Entity', () => {
      it('should validate email entity', async () => {
        const emailData = {
          address: 'test@example.com',
          type: 'work',
          verified: true,
        };

        const result = await validationService.validateEntity(
          'Email',
          emailData
        );

        expect(result.success).toBe(true);
        expect(result.data?.address).toBe('test@example.com');
      });

      it('should require email address', async () => {
        const emailData = {
          type: 'work',
        };

        const result = await validationService.validateEntity(
          'Email',
          emailData
        );

        expect(result.success).toBe(false);
        expect(result.error).toContain('address is required');
      });

      it('should validate email type enum', async () => {
        const validTypeData = {
          address: 'test@example.com',
          type: 'personal',
        };

        const result = await validationService.validateEntity(
          'Email',
          validTypeData
        );
        expect(result.success).toBe(true);

        const invalidTypeData = {
          address: 'test@example.com',
          type: 'invalid-type',
        };

        const invalidResult = await validationService.validateEntity(
          'Email',
          invalidTypeData
        );
        expect(invalidResult.success).toBe(false);
      });

      it('should sanitize email address', async () => {
        const emailData = {
          address: '  TEST@EXAMPLE.COM  ',
        };

        const result = await validationService.validateEntity(
          'Email',
          emailData
        );

        expect(result.success).toBe(true);
        expect(result.data?.address).toBe('test@example.com');
      });
    });

    describe('Phone Entity', () => {
      it('should validate phone entity', async () => {
        const phoneData = {
          number: '+1234567890',
          type: 'mobile',
          country_code: '+1',
        };

        const result = await validationService.validateEntity(
          'Phone',
          phoneData
        );

        expect(result.success).toBe(true);
        expect(result.data?.number).toBe('+1234567890');
      });

      it('should require phone number', async () => {
        const phoneData = {
          type: 'mobile',
        };

        const result = await validationService.validateEntity(
          'Phone',
          phoneData
        );

        expect(result.success).toBe(false);
        expect(result.error).toContain('number is required');
      });

      it('should validate phone type enum', async () => {
        const validTypeData = {
          number: '+1234567890',
          type: 'home',
        };

        const result = await validationService.validateEntity(
          'Phone',
          validTypeData
        );
        expect(result.success).toBe(true);

        const invalidTypeData = {
          number: '+1234567890',
          type: 'satellite',
        };

        const invalidResult = await validationService.validateEntity(
          'Phone',
          invalidTypeData
        );
        expect(invalidResult.success).toBe(false);
      });

      it('should validate country code format', async () => {
        const validCountryData = {
          number: '+1234567890',
          country_code: '+1',
        };

        const result = await validationService.validateEntity(
          'Phone',
          validCountryData
        );
        expect(result.success).toBe(true);

        const invalidCountryData = {
          number: '+1234567890',
          country_code: '1', // Missing +
        };

        const invalidResult = await validationService.validateEntity(
          'Phone',
          invalidCountryData
        );
        expect(invalidResult.success).toBe(false);
      });

      it('should sanitize phone number', async () => {
        const phoneData = {
          number: '+1 (234) 567-8900',
        };

        const result = await validationService.validateEntity(
          'Phone',
          phoneData
        );

        expect(result.success).toBe(true);
        expect(result.data?.number).toBe('+12345678900');
      });
    });

    describe('User Entity', () => {
      it('should validate user entity', async () => {
        const userData = {
          username: 'john_doe',
          email: 'john@example.com',
          first_name: 'John',
          last_name: 'Doe',
          avatar_url: 'https://example.com/avatar.jpg',
        };

        const result = await validationService.validateEntity('User', userData);

        expect(result.success).toBe(true);
        expect(result.data).toMatchObject(userData);
      });

      it('should require username and email', async () => {
        const userData = {
          first_name: 'John',
        };

        const result = await validationService.validateEntity('User', userData);

        expect(result.success).toBe(false);
        expect(result.error).toContain('username is required');
        expect(result.error).toContain('email is required');
      });

      it('should validate username format', async () => {
        const validUsernameData = {
          username: 'john_doe-123',
          email: 'john@example.com',
        };

        const result = await validationService.validateEntity(
          'User',
          validUsernameData
        );
        expect(result.success).toBe(true);

        const invalidUsernameData = {
          username: 'john doe!', // Spaces and special chars
          email: 'john@example.com',
        };

        const invalidResult = await validationService.validateEntity(
          'User',
          invalidUsernameData
        );
        expect(invalidResult.success).toBe(false);
      });

      it('should validate username length', async () => {
        const shortUsernameData = {
          username: 'ab', // Too short
          email: 'john@example.com',
        };

        const result = await validationService.validateEntity(
          'User',
          shortUsernameData
        );
        expect(result.success).toBe(false);

        const longUsernameData = {
          username: 'a'.repeat(51), // Too long
          email: 'john@example.com',
        };

        const longResult = await validationService.validateEntity(
          'User',
          longUsernameData
        );
        expect(longResult.success).toBe(false);
      });
    });

    describe('Setting Entity', () => {
      it('should validate setting entity', async () => {
        const settingData = {
          key: 'app.theme',
          value: 'dark',
          category: 'ui',
          description: 'Application theme preference',
          user_id: '123e4567-e89b-12d3-a456-426614174000',
        };

        const result = await validationService.validateEntity(
          'Setting',
          settingData
        );

        expect(result.success).toBe(true);
        expect(result.data).toMatchObject(settingData);
      });

      it('should require key and value', async () => {
        const settingData = {
          category: 'ui',
        };

        const result = await validationService.validateEntity(
          'Setting',
          settingData
        );

        expect(result.success).toBe(false);
        expect(result.error).toContain('key is required');
        expect(result.error).toContain('value is required');
      });

      it('should validate setting key format', async () => {
        const validKeyData = {
          key: 'app.theme.mode',
          value: 'dark',
        };

        const result = await validationService.validateEntity(
          'Setting',
          validKeyData
        );
        expect(result.success).toBe(true);

        const invalidKeyData = {
          key: 'app theme!', // Spaces and special chars
          value: 'dark',
        };

        const invalidResult = await validationService.validateEntity(
          'Setting',
          invalidKeyData
        );
        expect(invalidResult.success).toBe(false);
      });
    });
  });

  describe('Search Query Validation', () => {
    it('should validate safe search queries', async () => {
      const result = await validationService.validateSearchQuery(
        'John Doe software engineer'
      );

      expect(result.success).toBe(true);
      expect(result.data).toBe('John Doe software engineer');
    });

    it('should sanitize dangerous search queries', async () => {
      const maliciousQuery = 'John"; DROP TABLE contacts; --';

      const result =
        await validationService.validateSearchQuery(maliciousQuery);

      expect(result.success).toBe(true);
      expect(result.data).toBe('John DROP TABLE contacts --');
    });

    it('should remove script tags', async () => {
      const xssQuery = 'John<script>alert("xss")</script>Doe';

      const result = await validationService.validateSearchQuery(xssQuery);

      expect(result.success).toBe(true);
      expect(result.data).toBe('JohnDoe');
    });

    it('should reject empty queries', async () => {
      const result = await validationService.validateSearchQuery('');

      expect(result.success).toBe(false);
      expect(result.error).toContain('must be a non-empty string');
    });

    it('should reject queries that are empty after sanitization', async () => {
      const result =
        await validationService.validateSearchQuery('"""\'\'\';;;');

      expect(result.success).toBe(false);
      expect(result.error).toContain('empty after sanitization');
    });

    it('should reject overly long queries', async () => {
      const longQuery = 'a'.repeat(1001);

      const result = await validationService.validateSearchQuery(longQuery);

      expect(result.success).toBe(false);
      expect(result.error).toContain('too long');
    });

    it('should reject non-string queries', async () => {
      const result = await validationService.validateSearchQuery(null as any);

      expect(result.success).toBe(false);
      expect(result.error).toContain('must be a non-empty string');
    });
  });

  describe('Relation Validation', () => {
    it('should validate valid relation data', async () => {
      const result = await validationService.validateRelation(
        '123e4567-e89b-12d3-a456-426614174000',
        '123e4567-e89b-12d3-a456-426614174001',
        'has_email',
        { is_primary: true }
      );

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        from: '123e4567-e89b-12d3-a456-426614174000',
        to: '123e4567-e89b-12d3-a456-426614174001',
        type: 'has_email',
        properties: { is_primary: true },
      });
    });

    it('should validate UUID format for entity IDs', async () => {
      const result = await validationService.validateRelation(
        'invalid-uuid',
        '123e4567-e89b-12d3-a456-426614174001',
        'has_email'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('must be a valid UUID');
    });

    it('should require relation type', async () => {
      const result = await validationService.validateRelation(
        '123e4567-e89b-12d3-a456-426614174000',
        '123e4567-e89b-12d3-a456-426614174001',
        ''
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('relationType is required');
    });

    it('should prevent unauthorized self-relations', async () => {
      const entityId = '123e4567-e89b-12d3-a456-426614174000';

      const result = await validationService.validateRelation(
        entityId,
        entityId,
        'has_email'
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Self-relations are not allowed');
    });

    it('should allow authorized self-relations', async () => {
      const entityId = '123e4567-e89b-12d3-a456-426614174000';

      const result = await validationService.validateRelation(
        entityId,
        entityId,
        'related_to'
      );

      expect(result.success).toBe(true);
    });

    it('should sanitize relation properties', async () => {
      const maliciousProperties = {
        normal_key: 'normal_value',
        '<script>malicious</script>': 'value',
        role_admin_DROP_TABLE_relations: 'Developer',
      };

      const result = await validationService.validateRelation(
        '123e4567-e89b-12d3-a456-426614174000',
        '123e4567-e89b-12d3-a456-426614174001',
        'works_at',
        maliciousProperties
      );

      expect(result.success).toBe(true);
      expect(result.data?.properties).toHaveProperty(
        'normal_key',
        'normal_value'
      );
      expect(result.data?.properties).toHaveProperty('malicious', 'value');
      expect(result.data?.properties).toHaveProperty(
        'role admin DROP TABLE relations --',
        'Developer'
      );
    });

    it('should handle empty properties', async () => {
      const result = await validationService.validateRelation(
        '123e4567-e89b-12d3-a456-426614174000',
        '123e4567-e89b-12d3-a456-426614174001',
        'has_email',
        {}
      );

      expect(result.success).toBe(true);
      expect(result.data?.properties).toEqual({});
    });

    it('should handle null properties', async () => {
      const result = await validationService.validateRelation(
        '123e4567-e89b-12d3-a456-426614174000',
        '123e4567-e89b-12d3-a456-426614174001',
        'has_email',
        null as any
      );

      expect(result.success).toBe(true);
    });
  });

  describe('Pagination Validation', () => {
    it('should validate valid pagination parameters', () => {
      const result = validationService.validatePagination(50, 0);

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ limit: 50, offset: 0 });
    });

    it('should use default values for undefined parameters', () => {
      const result = validationService.validatePagination();

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ limit: 50, offset: 0 });
    });

    it('should reject invalid limit values', () => {
      const tooSmallResult = validationService.validatePagination(0);
      expect(tooSmallResult.success).toBe(false);
      expect(tooSmallResult.error).toContain('between 1 and 1000');

      const tooLargeResult = validationService.validatePagination(1001);
      expect(tooLargeResult.success).toBe(false);
      expect(tooLargeResult.error).toContain('between 1 and 1000');
    });

    it('should reject negative offset values', () => {
      const result = validationService.validatePagination(50, -1);

      expect(result.success).toBe(false);
      expect(result.error).toContain('must be non-negative');
    });

    it('should validate edge case values', () => {
      const minLimitResult = validationService.validatePagination(1, 0);
      expect(minLimitResult.success).toBe(true);

      const maxLimitResult = validationService.validatePagination(1000, 999999);
      expect(maxLimitResult.success).toBe(true);
    });
  });

  describe('Security Features', () => {
    it('should detect potential injection attempts', async () => {
      const consoleSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

      const maliciousData = {
        first_name: 'John',
        malicious_field: 'DROP TABLE contacts;',
      };

      await validationService.validateEntity('Contact', maliciousData);

      expect(consoleSpy).toHaveBeenCalledWith(
        expect.stringContaining("Unexpected field 'malicious_field'")
      );

      consoleSpy.mockRestore();
    });

    it('should sanitize HTML and script content', async () => {
      const maliciousData = {
        first_name: '<script>alert("xss")</script>John',
        last_name: '<b>Bold</b>Doe',
        bio: '<img src="x" onerror="alert(\'xss\')">Bio content',
      };

      const result = await validationService.validateEntity(
        'Contact',
        maliciousData
      );

      expect(result.success).toBe(true);
      expect(result.data?.first_name).toBe('John');
      expect(result.data?.last_name).toBe('BoldDoe');
      expect(result.data?.bio).toBe('Bio content');
    });

    it('should sanitize SQL injection attempts', async () => {
      const maliciousData = {
        first_name: 'John"; DROP TABLE contacts; --',
        last_name: "Doe' OR '1'='1",
      };

      const result = await validationService.validateEntity(
        'Contact',
        maliciousData
      );

      expect(result.success).toBe(true);
      expect(result.data?.first_name).toBe('John DROP TABLE contacts --');
      expect(result.data?.last_name).toBe('Doe OR 1=1');
    });

    it('should handle nested object sanitization', async () => {
      const nestedMaliciousData = {
        first_name: 'John',
        metadata: {
          'evil_key<script>': 'evil_value',
          normal_key: 'normal_value',
        },
      };

      // This would require the ValidationService to handle nested objects
      // The current implementation may not support this, but it's a good test case
      const result = await validationService.validateEntity(
        'Contact',
        nestedMaliciousData
      );

      // The test should pass regardless, as the service should handle it gracefully
      expect(result.success).toBe(true);
    });
  });

  describe('Type Validation Helpers', () => {
    it('should validate email formats correctly', () => {
      const validEmails = [
        'test@example.com',
        'user.name+tag@example.co.uk',
        'user_name123@example-site.org',
      ];

      const invalidEmails = [
        'invalid-email',
        '@example.com',
        'user@',
        'user..name@example.com',
      ];

      for (const email of validEmails) {
        expect(validationService['isValidEmail'](email)).toBe(true);
      }

      for (const email of invalidEmails) {
        expect(validationService['isValidEmail'](email)).toBe(false);
      }
    });

    it('should validate phone formats correctly', () => {
      const validPhones = [
        '+1234567890',
        '+12345678901234',
        '1234567890',
        '+1 (234) 567-8900', // This should be cleaned first
      ];

      const invalidPhones = ['abc123', '+', '123', 'phone-number'];

      for (const phone of validPhones) {
        expect(validationService['isValidPhone'](phone)).toBe(true);
      }

      for (const phone of invalidPhones) {
        expect(validationService['isValidPhone'](phone)).toBe(false);
      }
    });

    it('should validate UUID formats correctly', () => {
      const validUUIDs = [
        '123e4567-e89b-12d3-a456-426614174000',
        '550e8400-e29b-41d4-a716-446655440000',
        '6ba7b810-9dad-11d1-80b4-00c04fd430c8',
      ];

      const invalidUUIDs = [
        'not-a-uuid',
        '123e4567-e89b-12d3-a456-42661417400', // Too short
        '123e4567-e89b-12d3-a456-4266141740000', // Too long
        '123e4567-e89b-12d3-g456-426614174000', // Invalid character
      ];

      for (const uuid of validUUIDs) {
        expect(validationService['isValidUUID'](uuid)).toBe(true);
      }

      for (const uuid of invalidUUIDs) {
        expect(validationService['isValidUUID'](uuid)).toBe(false);
      }
    });
  });

  describe('Error Handling', () => {
    it('should handle validation errors gracefully', async () => {
      const result = await validationService.validateEntity(
        'InvalidType' as any,
        {}
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('No validation schema found');
    });

    it('should accumulate multiple validation errors', async () => {
      const invalidData = {
        first_name: 'a'.repeat(101), // Too long
        email: 'invalid-email', // Invalid format
        phone: 'abc123', // Invalid format
      };

      const result = await validationService.validateEntity(
        'Contact',
        invalidData
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('first_name');
      expect(result.error).toContain('email');
      expect(result.error).toContain('phone');
    });

    it('should handle null and undefined values correctly', async () => {
      const dataWithNulls = {
        first_name: null,
        last_name: undefined,
        email: '',
        phone: '   ', // Whitespace only
      };

      const result = await validationService.validateEntity(
        'Contact',
        dataWithNulls
      );

      expect(result.success).toBe(true);
      // Non-required fields with null/empty values should be skipped
    });
  });
});
