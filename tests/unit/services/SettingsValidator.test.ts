import { SettingsValidator } from '../../../src/services/settings/validation/SettingsValidator';

// Mock logger
jest.mock('../../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  },
}));

describe('SettingsValidator', () => {
  let validator: SettingsValidator;

  beforeEach(() => {
    validator = new SettingsValidator();
  });

  describe('Validate Complete Settings', () => {
    it('should validate correct settings', () => {
      const validSettings = {
        theme: 'dark',
        language: 'en',
        contactsPerPage: 20, // Use valid value from allowed list
        aiEnabled: true,
        debugTraces: false,
      };

      const result = validator.validate(validSettings);

      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it('should detect invalid theme values', () => {
      const invalidSettings = {
        theme: 'invalid-theme',
        language: 'en',
      };

      const result = validator.validate(invalidSettings);

      expect(result.valid).toBe(false);
      expect(result.errors).toContainEqual(
        expect.objectContaining({
          key: 'theme',
          message: expect.stringContaining('Invalid theme: invalid-theme'),
          value: 'invalid-theme',
        })
      );
    });

    it('should detect invalid language values', () => {
      const invalidSettings = {
        theme: 'dark',
        language: 'invalid-lang',
      };

      const result = validator.validate(invalidSettings);

      expect(result.valid).toBe(false);
      expect(result.errors).toContainEqual(
        expect.objectContaining({
          key: 'language',
          message: expect.stringContaining('Invalid language: invalid-lang'),
          value: 'invalid-lang',
        })
      );
    });

    it('should detect invalid pagination values', () => {
      const invalidSettings = {
        contactsPerPage: 15, // Invalid value
        companiesPerPage: 0, // Invalid value
      };

      const result = validator.validate(invalidSettings);

      expect(result.valid).toBe(false);
      expect(result.errors).toContainEqual(
        expect.objectContaining({
          key: 'contactsPerPage',
          message: expect.stringContaining('Invalid contactsPerPage: 15'),
          value: 15,
        })
      );
      expect(result.errors).toContainEqual(
        expect.objectContaining({
          key: 'companiesPerPage',
          message: expect.stringContaining('Invalid companiesPerPage: 0'),
          value: 0,
        })
      );
    });

    it('should detect invalid AI model values', () => {
      const invalidSettings = {
        aiModel: 'invalid-model',
      };

      const result = validator.validate(invalidSettings);

      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Invalid aiModel value: invalid-model');
    });

    it('should validate boolean settings', () => {
      const validBooleanSettings = {
        aiEnabled: true,
        debugTraces: false,
        notificationsEnabled: true,
      };

      const result = validator.validate(validBooleanSettings);

      expect(result.valid).toBe(true);
    });

    it('should detect invalid boolean values', () => {
      const invalidSettings = {
        aiEnabled: 'yes', // Should be boolean
        debugTraces: 1, // Should be boolean
      };

      const result = validator.validate(invalidSettings);

      expect(result.valid).toBe(false);
      expect(result.errors).toContain('aiEnabled must be a boolean');
      expect(result.errors).toContain('debugTraces must be a boolean');
    });
  });

  describe('Validate Single Settings', () => {
    it('should validate single theme setting', () => {
      const result = validator.validateSingle('theme', 'dark');

      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it('should reject invalid single theme setting', () => {
      const result = validator.validateSingle('theme', 'invalid');

      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Invalid theme value: invalid');
    });

    it('should validate single language setting', () => {
      const result = validator.validateSingle('language', 'fr');

      expect(result.valid).toBe(true);
    });

    it('should validate single pagination setting', () => {
      const result = validator.validateSingle('contactsPerPage', 50);

      expect(result.valid).toBe(true);
    });

    it('should validate unknown settings with warning', () => {
      const result = validator.validateSingle('unknownSetting', 'value');

      expect(result.valid).toBe(true);
      expect(result.warnings).toContain('Unknown setting key: unknownSetting');
    });

    it('should handle null and undefined values', () => {
      const nullResult = validator.validateSingle('theme', null);
      const undefinedResult = validator.validateSingle('theme', undefined);

      expect(nullResult.valid).toBe(true);
      expect(undefinedResult.valid).toBe(true);
    });
  });

  describe('Complex Object Validation', () => {
    it('should validate analytics settings object', () => {
      const analyticsSettings = {
        analyticsSettings: {
          enabled: true,
          shareErrorData: false,
          shareUsageData: true,
          posthogApiKey: 'test-key',
          posthogHost: 'https://app.posthog.com',
        },
      };

      const result = validator.validate(analyticsSettings);

      expect(result.valid).toBe(true);
    });

    it('should validate contact table sort settings', () => {
      const sortSettings = {
        contactTableSort: {
          field: 'last_name',
          direction: 'asc',
        },
      };

      const result = validator.validate(sortSettings);

      expect(result.valid).toBe(true);
    });

    it('should detect invalid sort direction', () => {
      const invalidSortSettings = {
        contactTableSort: {
          field: 'last_name',
          direction: 'invalid',
        },
      };

      const result = validator.validate(invalidSortSettings);

      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Invalid sort direction: invalid');
    });

    it('should handle complex nested objects', () => {
      const complexSettings = {
        customPrompts: {
          'category:prompt1': 'template content',
          'category:prompt2': 'another template',
        },
      };

      const result = validator.validate(complexSettings);

      expect(result.valid).toBe(true);
    });
  });

  describe('Data Type Validation', () => {
    it('should validate string settings', () => {
      const stringSettings = {
        openaiApiKey: 'sk-test-key',
        gmailEmail: 'test@example.com',
      };

      const result = validator.validate(stringSettings);

      expect(result.valid).toBe(true);
    });

    it('should validate number settings', () => {
      const numberSettings = {
        contactsPerPage: 25,
        companiesPerPage: 50,
      };

      const result = validator.validate(numberSettings);

      expect(result.valid).toBe(true);
    });

    it('should detect type mismatches', () => {
      const invalidTypeSettings = {
        contactsPerPage: '25', // Should be number
        debugTraces: 'true', // Should be boolean
      };

      const result = validator.validate(invalidTypeSettings);

      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });

    it('should handle function values', () => {
      const functionalSettings = {
        invalidFunction: () => 'test',
      };

      const result = validator.validate(functionalSettings);

      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Setting values cannot be functions');
    });
  });

  describe('Email Validation', () => {
    it('should validate correct email formats', () => {
      const emailSettings = {
        gmailEmail: 'user@example.com',
      };

      const result = validator.validate(emailSettings);

      expect(result.valid).toBe(true);
    });

    it('should detect invalid email formats', () => {
      const invalidEmailSettings = {
        gmailEmail: 'invalid-email',
      };

      const result = validator.validate(invalidEmailSettings);

      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Invalid email format: invalid-email');
    });

    it('should accept empty email values', () => {
      const emptyEmailSettings = {
        gmailEmail: '',
      };

      const result = validator.validate(emptyEmailSettings);

      expect(result.valid).toBe(true);
    });
  });

  describe('Edge Cases', () => {
    it('should handle empty settings object', () => {
      const result = validator.validate({});

      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
    });

    it('should handle null settings', () => {
      const result = validator.validate(null as any);

      expect(result.valid).toBe(true);
      expect(result.warnings).toContain('Settings object is null or undefined');
    });

    it('should handle undefined settings', () => {
      const result = validator.validate(undefined as any);

      expect(result.valid).toBe(true);
      expect(result.warnings).toContain('Settings object is null or undefined');
    });

    it('should handle very large settings objects', () => {
      const largeSettings: any = {};
      for (let i = 0; i < 1000; i++) {
        largeSettings[`setting${i}`] = `value${i}`;
      }

      const result = validator.validate(largeSettings);

      expect(result.valid).toBe(true);
      expect(result.warnings?.length).toBeGreaterThan(0); // Should have warnings for unknown keys
    });

    it('should handle circular references', () => {
      const circularSettings: any = {
        theme: 'dark',
      };
      circularSettings.circular = circularSettings;

      const result = validator.validate(circularSettings);

      expect(result.valid).toBe(false);
      expect(result.errors).toContain(
        'Circular reference detected in settings'
      );
    });
  });

  describe('Sanitization Recommendations', () => {
    it('should recommend removal of invalid keys', () => {
      const settingsWithInvalidKeys = {
        theme: 'dark',
        functionValue: () => 'test',
        circularRef: {},
      };

      const result = validator.validate(settingsWithInvalidKeys);

      expect(result.warnings?.some((w) => w.includes('functionValue'))).toBe(
        true
      );
    });

    it('should provide helpful validation messages', () => {
      const invalidSettings = {
        theme: 123,
        language: true,
        contactsPerPage: 'invalid',
      };

      const result = validator.validate(invalidSettings);

      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors.every((error) => error.length > 10)).toBe(true); // Descriptive errors
    });
  });
});
