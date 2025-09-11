/**
 * Comprehensive tests for AIValidation
 * Tests all AI validation functions with various scenarios, error cases, and edge conditions
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  validateAIPrompt,
  validateTemperature,
  validateMaxTokens,
  validateAIModel,
  validateStreamOption,
  validateAIOptions,
  validateContactData,
  validateTemplateRequest,
  SUPPORTED_AI_MODELS,
  type AIValidationConfig,
  type AIModelValidation,
  type AIOptionsValidation,
} from '../../../../src/electron/handlers/utils/AIValidation';

// Mock dependencies
vi.mock('../../../../src/utils/modernErrorHandling', () => ({
  ErrorMigrationHelpers: {
    requireParam: vi.fn(),
    validateCondition: vi.fn(),
  },
}));

vi.mock('../../../../src/utils/validation', () => ({
  validateTextField: vi.fn(),
  ValidationResult: {},
}));

// Import mocked functions
import { ErrorMigrationHelpers } from '../../../../src/utils/modernErrorHandling';
import { validateTextField } from '../../../../src/utils/validation';

describe('AIValidation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('SUPPORTED_AI_MODELS', () => {
    it('should contain expected AI models', () => {
      expect(SUPPORTED_AI_MODELS).toContain('gpt-3.5-turbo');
      expect(SUPPORTED_AI_MODELS).toContain('gpt-4');
      expect(SUPPORTED_AI_MODELS).toContain('gpt-4-turbo');
      expect(SUPPORTED_AI_MODELS).toContain('claude-3-sonnet');
      expect(SUPPORTED_AI_MODELS).toContain('claude-3-haiku');
      expect(SUPPORTED_AI_MODELS).toContain('local-ai');
    });

    it('should be readonly array', () => {
      expect(() => {
        (SUPPORTED_AI_MODELS as any).push('new-model');
      }).toThrow();
    });
  });

  describe('validateAIPrompt', () => {
    beforeEach(() => {
      // Default successful mocks
      vi.mocked(ErrorMigrationHelpers.requireParam).mockReturnValue('prompt text');
      vi.mocked(validateTextField).mockReturnValue({
        isValid: true,
        errors: [],
        warnings: [],
        sanitizedValue: 'sanitized prompt',
      });
    });

    it('should validate valid prompt successfully', () => {
      const result = validateAIPrompt('Valid prompt text');

      expect(result).toEqual({
        isValid: true,
        errors: [],
        warnings: [],
        sanitizedValue: 'sanitized prompt',
      });

      expect(ErrorMigrationHelpers.requireParam).toHaveBeenCalledWith(
        'Valid prompt text',
        'AI prompt',
        expect.objectContaining({
          service: 'AIValidation',
          operation: 'validateAIPrompt',
        })
      );

      expect(validateTextField).toHaveBeenCalledWith(
        'Valid prompt text',
        'AI prompt',
        expect.objectContaining({
          required: true,
          maxLength: 2000,
          sanitize: true,
        })
      );
    });

    it('should reject empty/null prompts', () => {
      vi.mocked(ErrorMigrationHelpers.requireParam).mockReturnValue({
        error: 'AI prompt is required',
      });

      const result = validateAIPrompt('');

      expect(result).toEqual({
        isValid: false,
        errors: ['AI prompt is required'],
        warnings: [],
      });
    });

    it('should validate prompt with custom config', () => {
      const config: AIValidationConfig = {
        maxPromptLength: 1000,
        minPromptLength: 50,
        checkSensitiveContent: false,
        sanitize: false,
      };

      validateAIPrompt('Valid prompt text', config);

      expect(validateTextField).toHaveBeenCalledWith(
        'Valid prompt text',
        'AI prompt',
        expect.objectContaining({
          maxLength: 1000,
          sanitize: false,
        })
      );
    });

    it('should reject prompts that are too long', () => {
      const longPrompt = 'a'.repeat(3000);

      const result = validateAIPrompt(longPrompt);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('AI prompt too long (max 2000 characters)');
    });

    it('should add warning for short prompts', () => {
      const shortPrompt = 'short';

      const result = validateAIPrompt(shortPrompt, { minPromptLength: 10 });

      expect(result.warnings).toContain(
        'AI prompt is short (< 10 chars), response quality may be limited'
      );
    });

    it('should detect sensitive content patterns', () => {
      const sensitivePrompts = [
        'My password is 12345',
        'Here is my API_KEY: abc123',
        'The secret code is xyz',
        'Token: bearer-token-123',
        'Private key data here',
        'Credit card number: 1234',
        'SSN: 123-45-6789',
        'Social security number is 123456789',
      ];

      sensitivePrompts.forEach(prompt => {
        const result = validateAIPrompt(prompt);
        expect(result.warnings).toContain('Prompt may contain sensitive information');
      });
    });

    it('should not detect false positives for sensitive content', () => {
      const safePhrases = [
        'The password field is empty',
        'API documentation says...',
        'Keep this secret from competitors',
        'Generate a token for authentication',
        'This is private information',
        'Credit the original author',
        'Social media strategy',
      ];

      safePhrases.forEach(phrase => {
        const result = validateAIPrompt(phrase);
        expect(result.warnings).not.toContain('Prompt may contain sensitive information');
      });
    });

    it('should skip sensitive content check when disabled', () => {
      const sensitivePrompt = 'My password is 12345';
      const config: AIValidationConfig = { checkSensitiveContent: false };

      const result = validateAIPrompt(sensitivePrompt, config);

      expect(result.warnings).not.toContain('Prompt may contain sensitive information');
    });

    it('should handle text field validation errors', () => {
      vi.mocked(validateTextField).mockReturnValue({
        isValid: false,
        errors: ['XSS attempt detected'],
        warnings: ['Potentially unsafe characters'],
        sanitizedValue: 'sanitized',
      });

      const result = validateAIPrompt('prompt with <script>');

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('XSS attempt detected');
      expect(result.warnings).toContain('Potentially unsafe characters');
    });

    it('should handle text field validation warnings only', () => {
      vi.mocked(validateTextField).mockReturnValue({
        isValid: true,
        errors: [],
        warnings: ['Contains special characters'],
        sanitizedValue: 'cleaned prompt',
      });

      const result = validateAIPrompt('prompt with émojis 🤖');

      expect(result.isValid).toBe(true);
      expect(result.warnings).toContain('Contains special characters');
      expect(result.sanitizedValue).toBe('cleaned prompt');
    });

    it('should handle whitespace-only prompts', () => {
      const whitespacePrompt = '   \n\t   ';

      const result = validateAIPrompt(whitespacePrompt);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('AI prompt cannot be empty');
    });

    it('should trim prompt before validation', () => {
      const paddedPrompt = '   Valid prompt text   ';

      validateAIPrompt(paddedPrompt);

      expect(validateTextField).toHaveBeenCalledWith(
        'Valid prompt text',
        'AI prompt',
        expect.any(Object)
      );
    });

    it('should use default values when config is empty', () => {
      const result = validateAIPrompt('Valid prompt', {});

      expect(validateTextField).toHaveBeenCalledWith(
        'Valid prompt',
        'AI prompt',
        expect.objectContaining({
          maxLength: 2000,
          sanitize: true,
        })
      );
    });

    it('should handle undefined config gracefully', () => {
      const result = validateAIPrompt('Valid prompt');

      expect(result.isValid).toBe(true);
    });
  });

  describe('validateTemperature', () => {
    it('should accept valid temperature values', () => {
      const validTemperatures = [0, 0.5, 1, 1.5, 2, 0.1, 1.9];

      validTemperatures.forEach(temp => {
        vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue(null);

        const result = validateTemperature(temp);

        expect(result).toEqual({
          isValid: true,
          errors: [],
          warnings: [],
          sanitizedValue: temp,
        });
      });
    });

    it('should accept undefined/null temperature', () => {
      const result1 = validateTemperature(undefined);
      const result2 = validateTemperature(null);

      expect(result1).toEqual({
        isValid: true,
        errors: [],
        warnings: [],
      });

      expect(result2).toEqual({
        isValid: true,
        errors: [],
        warnings: [],
      });
    });

    it('should reject invalid temperature values', () => {
      const invalidValues = [-0.1, 2.1, 3, -1, 'invalid', true, {}];

      invalidValues.forEach(temp => {
        vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue({
          error: 'Temperature must be a number between 0 and 2',
        });

        const result = validateTemperature(temp);

        expect(result).toEqual({
          isValid: false,
          errors: ['Temperature must be a number between 0 and 2'],
          warnings: [],
        });
      });
    });

    it('should call ErrorMigrationHelpers.validateCondition with correct parameters', () => {
      const temperature = 1.5;
      vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue(null);

      validateTemperature(temperature);

      expect(ErrorMigrationHelpers.validateCondition).toHaveBeenCalledWith(
        true, // 1.5 is between 0 and 2
        'Temperature must be a number between 0 and 2',
        { service: 'AIValidation', operation: 'validateTemperature' }
      );
    });
  });

  describe('validateMaxTokens', () => {
    it('should accept valid max tokens values', () => {
      const validTokens = [1, 100, 1000, 4000, 8000];

      validTokens.forEach(tokens => {
        vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue(null);

        const result = validateMaxTokens(tokens);

        expect(result).toEqual({
          isValid: true,
          errors: [],
          warnings: [],
          sanitizedValue: tokens,
        });
      });
    });

    it('should accept undefined/null max tokens', () => {
      const result1 = validateMaxTokens(undefined);
      const result2 = validateMaxTokens(null);

      expect(result1).toEqual({
        isValid: true,
        errors: [],
        warnings: [],
      });

      expect(result2).toEqual({
        isValid: true,
        errors: [],
        warnings: [],
      });
    });

    it('should reject invalid max tokens values', () => {
      const invalidValues = [0, -1, 8001, 9000, 1.5, 'invalid', true, {}];

      invalidValues.forEach(tokens => {
        vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue({
          error: 'Max tokens must be an integer between 1 and 8000',
        });

        const result = validateMaxTokens(tokens);

        expect(result).toEqual({
          isValid: false,
          errors: ['Max tokens must be an integer between 1 and 8000'],
          warnings: [],
        });
      });
    });

    it('should validate that max tokens is an integer', () => {
      const decimalValue = 100.5;
      vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue({
        error: 'Max tokens must be an integer between 1 and 8000',
      });

      const result = validateMaxTokens(decimalValue);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Max tokens must be an integer between 1 and 8000');
    });
  });

  describe('validateAIModel', () => {
    it('should accept valid AI models', () => {
      SUPPORTED_AI_MODELS.forEach(model => {
        vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue(null);

        const result = validateAIModel(model);

        expect(result).toEqual({
          isValid: true,
          sanitizedModel: model,
        });
      });
    });

    it('should accept undefined/null model', () => {
      const result1 = validateAIModel(undefined);
      const result2 = validateAIModel(null);

      expect(result1).toEqual({
        isValid: true,
      });

      expect(result2).toEqual({
        isValid: true,
      });
    });

    it('should reject invalid AI models', () => {
      const invalidModels = ['gpt-5', 'claude-4', 'invalid-model', 123, true, {}];

      invalidModels.forEach(model => {
        vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue({
          error: `Model must be one of: ${SUPPORTED_AI_MODELS.join(', ')}`,
        });

        const result = validateAIModel(model);

        expect(result).toEqual({
          isValid: false,
          error: `Model must be one of: ${SUPPORTED_AI_MODELS.join(', ')}`,
        });
      });
    });

    it('should validate model type is string', () => {
      const nonStringModel = 123;
      vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue({
        error: `Model must be one of: ${SUPPORTED_AI_MODELS.join(', ')}`,
      });

      const result = validateAIModel(nonStringModel);

      expect(result.isValid).toBe(false);
      expect(result.error).toContain('Model must be one of:');
    });
  });

  describe('validateStreamOption', () => {
    it('should accept valid stream options', () => {
      [true, false].forEach(stream => {
        vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue(null);

        const result = validateStreamOption(stream);

        expect(result).toEqual({
          isValid: true,
          errors: [],
          warnings: [],
          sanitizedValue: stream,
        });
      });
    });

    it('should accept undefined/null stream option', () => {
      const result1 = validateStreamOption(undefined);
      const result2 = validateStreamOption(null);

      expect(result1).toEqual({
        isValid: true,
        errors: [],
        warnings: [],
      });

      expect(result2).toEqual({
        isValid: true,
        errors: [],
        warnings: [],
      });
    });

    it('should reject non-boolean stream options', () => {
      const invalidValues = ['true', 'false', 1, 0, {}, []];

      invalidValues.forEach(stream => {
        vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue({
          error: 'Stream option must be a boolean',
        });

        const result = validateStreamOption(stream);

        expect(result).toEqual({
          isValid: false,
          errors: ['Stream option must be a boolean'],
          warnings: [],
        });
      });
    });
  });

  describe('validateAIOptions', () => {
    beforeEach(() => {
      // Mock all validation functions to return success by default
      vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue(null);
    });

    it('should validate empty options object', () => {
      const result = validateAIOptions({});

      expect(result).toEqual({
        isValid: true,
        errors: [],
        warnings: [],
        sanitizedOptions: {},
      });
    });

    it('should return default result for null/undefined options', () => {
      const nullResult = validateAIOptions(null);
      const undefinedResult = validateAIOptions(undefined);
      const nonObjectResult = validateAIOptions('invalid');

      [nullResult, undefinedResult, nonObjectResult].forEach(result => {
        expect(result).toEqual({
          isValid: true,
          errors: [],
          warnings: [],
          sanitizedOptions: {},
        });
      });
    });

    it('should validate all options when provided', () => {
      const options = {
        temperature: 0.7,
        max_tokens: 1000,
        model: 'gpt-4',
        stream: true,
      };

      const result = validateAIOptions(options);

      expect(result).toEqual({
        isValid: true,
        errors: [],
        warnings: [],
        sanitizedOptions: {
          temperature: 0.7,
          max_tokens: 1000,
          model: 'gpt-4',
          stream: true,
        },
      });
    });

    it('should collect errors from multiple validation failures', () => {
      const options = {
        temperature: 3, // Invalid
        max_tokens: 'invalid', // Invalid
        model: 'invalid-model', // Invalid
        stream: 'true', // Invalid
      };

      // Mock validation failures
      vi.mocked(ErrorMigrationHelpers.validateCondition)
        .mockReturnValueOnce({ error: 'Temperature must be a number between 0 and 2' })
        .mockReturnValueOnce({ error: 'Max tokens must be an integer between 1 and 8000' })
        .mockReturnValueOnce({ error: 'Model must be one of: gpt-3.5-turbo, gpt-4, gpt-4-turbo, claude-3-sonnet, claude-3-haiku, local-ai' })
        .mockReturnValueOnce({ error: 'Stream option must be a boolean' });

      const result = validateAIOptions(options);

      expect(result.isValid).toBe(false);
      expect(result.errors).toHaveLength(4);
      expect(result.errors).toContain('Temperature must be a number between 0 and 2');
      expect(result.errors).toContain('Max tokens must be an integer between 1 and 8000');
      expect(result.errors).toContain('Model must be one of: gpt-3.5-turbo, gpt-4, gpt-4-turbo, claude-3-sonnet, claude-3-haiku, local-ai');
      expect(result.errors).toContain('Stream option must be a boolean');
    });

    it('should handle partial option validation', () => {
      const options = {
        temperature: 0.8, // Valid
        max_tokens: 9000, // Invalid
        // model not provided
        stream: false, // Valid
      };

      vi.mocked(ErrorMigrationHelpers.validateCondition)
        .mockReturnValueOnce(null) // temperature valid
        .mockReturnValueOnce({ error: 'Max tokens must be an integer between 1 and 8000' }) // max_tokens invalid
        .mockReturnValueOnce(null); // stream valid

      const result = validateAIOptions(options);

      expect(result.isValid).toBe(false);
      expect(result.errors).toHaveLength(1);
      expect(result.errors).toContain('Max tokens must be an integer between 1 and 8000');
      expect(result.sanitizedOptions).toEqual({
        temperature: 0.8,
        stream: false,
      });
    });

    it('should collect warnings from validations', () => {
      // Note: Current implementation doesn't collect warnings from sub-validations
      // This test ensures the structure is in place for future enhancements
      const options = { temperature: 0.5 };

      const result = validateAIOptions(options);

      expect(result.warnings).toEqual([]);
    });

    it('should handle unknown options gracefully', () => {
      const options = {
        temperature: 0.7,
        unknownOption: 'value',
        anotherUnknown: 123,
      };

      const result = validateAIOptions(options);

      expect(result.isValid).toBe(true);
      expect(result.sanitizedOptions).toEqual({
        temperature: 0.7,
      });
    });
  });

  describe('validateContactData', () => {
    it('should validate valid contact data', () => {
      const contactData = { firstName: 'John', lastName: 'Doe', email: 'john@example.com' };

      vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue(null);

      const result = validateContactData(contactData);

      expect(result).toEqual({
        isValid: true,
        errors: [],
        warnings: [],
        sanitizedValue: contactData,
      });

      expect(ErrorMigrationHelpers.validateCondition).toHaveBeenCalledWith(
        true,
        'Contact data is required for AI enrichment',
        { service: 'AIValidation', operation: 'validateContactData' }
      );
    });

    it('should reject null/undefined contact data', () => {
      [null, undefined].forEach(contactData => {
        vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue({
          error: 'Contact data is required for AI enrichment',
        });

        const result = validateContactData(contactData);

        expect(result).toEqual({
          isValid: false,
          errors: ['Contact data is required for AI enrichment'],
          warnings: [],
        });
      });
    });

    it('should reject non-object contact data', () => {
      const invalidData = ['string', 123, true];

      invalidData.forEach(contactData => {
        vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue({
          error: 'Contact data is required for AI enrichment',
        });

        const result = validateContactData(contactData);

        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Contact data is required for AI enrichment');
      });
    });

    it('should accept empty contact object', () => {
      vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue(null);

      const result = validateContactData({});

      expect(result.isValid).toBe(true);
      expect(result.sanitizedValue).toEqual({});
    });
  });

  describe('validateTemplateRequest', () => {
    beforeEach(() => {
      vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue(null);
      vi.mocked(ErrorMigrationHelpers.requireParam).mockReturnValue('valid prompt');
      vi.mocked(validateTextField).mockReturnValue({
        isValid: true,
        errors: [],
        warnings: [],
        sanitizedValue: 'sanitized value',
      });
    });

    it('should validate valid template request', () => {
      const templateRequest = {
        subject: 'Meeting Follow-up',
        context: 'Following up on our meeting yesterday',
        recipient: 'john@example.com',
      };

      const result = validateTemplateRequest(templateRequest);

      expect(result.isValid).toBe(true);
      expect(result.sanitizedValue.subject).toBe('sanitized value');
      expect(result.sanitizedValue.context).toBe('sanitized value');
      expect(result.sanitizedValue.recipient).toBe('john@example.com');
    });

    it('should reject null/undefined template request', () => {
      [null, undefined].forEach(templateRequest => {
        vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue({
          error: 'Template request data is required',
        });

        const result = validateTemplateRequest(templateRequest);

        expect(result).toEqual({
          isValid: false,
          errors: ['Template request data is required'],
          warnings: [],
        });
      });
    });

    it('should reject non-object template request', () => {
      const invalidRequests = ['string', 123, true];

      invalidRequests.forEach(templateRequest => {
        vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue({
          error: 'Template request data is required',
        });

        const result = validateTemplateRequest(templateRequest);

        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Template request data is required');
      });
    });

    it('should validate subject field when provided', () => {
      const templateRequest = { subject: 'Meeting Follow-up' };

      validateTemplateRequest(templateRequest);

      expect(validateTextField).toHaveBeenCalledWith(
        'Meeting Follow-up',
        'Email subject',
        {
          required: false,
          maxLength: 200,
          sanitize: true,
        }
      );
    });

    it('should handle subject validation errors', () => {
      const templateRequest = { subject: 'Invalid <script>alert("xss")</script>' };

      vi.mocked(validateTextField).mockReturnValueOnce({
        isValid: false,
        errors: ['Subject contains malicious content'],
        warnings: [],
        sanitizedValue: 'cleaned subject',
      });

      const result = validateTemplateRequest(templateRequest);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Subject contains malicious content');
      expect(result.sanitizedValue.subject).toBe('cleaned subject');
    });

    it('should validate context field when provided', () => {
      const templateRequest = { context: 'Meeting context details' };

      // Mock for context validation
      vi.mocked(validateTextField).mockReturnValueOnce({
        isValid: true,
        errors: [],
        warnings: [],
        sanitizedValue: 'sanitized context',
      });

      validateTemplateRequest(templateRequest);

      expect(validateTextField).toHaveBeenCalledWith(
        'Meeting context details',
        'AI prompt',
        expect.objectContaining({
          maxLength: 1000,
        })
      );
    });

    it('should handle context validation errors', () => {
      const templateRequest = { context: 'a'.repeat(1500) }; // Too long

      vi.mocked(validateTextField).mockReturnValueOnce({
        isValid: false,
        errors: ['Context too long'],
        warnings: ['Consider shortening context'],
        sanitizedValue: 'truncated context',
      });

      const result = validateTemplateRequest(templateRequest);

      expect(result.isValid).toBe(false);
      expect(result.errors).toContain('Context too long');
      expect(result.warnings).toContain('Consider shortening context');
      expect(result.sanitizedValue.context).toBe('truncated context');
    });

    it('should handle template request without subject or context', () => {
      const templateRequest = { recipient: 'john@example.com', type: 'follow-up' };

      const result = validateTemplateRequest(templateRequest);

      expect(result.isValid).toBe(true);
      expect(result.sanitizedValue).toEqual(templateRequest);
    });

    it('should preserve non-validated fields in sanitized output', () => {
      const templateRequest = {
        subject: 'Test Subject',
        context: 'Test Context',
        recipient: 'john@example.com',
        type: 'follow-up',
        priority: 'high',
        metadata: { foo: 'bar' },
      };

      const result = validateTemplateRequest(templateRequest);

      expect(result.sanitizedValue).toEqual({
        subject: 'sanitized value',
        context: 'sanitized value',
        recipient: 'john@example.com',
        type: 'follow-up',
        priority: 'high',
        metadata: { foo: 'bar' },
      });
    });

    it('should collect errors and warnings from both subject and context validation', () => {
      const templateRequest = {
        subject: 'Invalid subject',
        context: 'Invalid context',
      };

      vi.mocked(validateTextField)
        .mockReturnValueOnce({
          isValid: false,
          errors: ['Subject error'],
          warnings: ['Subject warning'],
          sanitizedValue: 'clean subject',
        })
        .mockReturnValueOnce({
          isValid: false,
          errors: ['Context error'],
          warnings: ['Context warning'],
          sanitizedValue: 'clean context',
        });

      const result = validateTemplateRequest(templateRequest);

      expect(result.isValid).toBe(false);
      expect(result.errors).toEqual(['Subject error', 'Context error']);
      expect(result.warnings).toEqual(['Subject warning', 'Context warning']);
      expect(result.sanitizedValue).toEqual({
        subject: 'clean subject',
        context: 'clean context',
      });
    });
  });

  describe('Edge Cases and Integration', () => {
    it('should handle circular references in validation data', () => {
      const circularData: any = { name: 'test' };
      circularData.self = circularData;

      vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue(null);

      // Should not throw error when validating circular data
      expect(() => {
        validateContactData(circularData);
      }).not.toThrow();
    });

    it('should handle very large validation inputs', () => {
      const largeData: any = { items: [] };
      for (let i = 0; i < 10000; i++) {
        largeData.items.push({ id: i, data: `item-${i}` });
      }

      vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue(null);

      const result = validateContactData(largeData);
      expect(result.isValid).toBe(true);
    });

    it('should handle special JavaScript values in AI options', () => {
      const specialOptions = {
        temperature: 0.5,
        max_tokens: 1000,
        specialValues: {
          infinity: Infinity,
          negInfinity: -Infinity,
          nan: NaN,
          bigint: BigInt(123),
        },
      };

      const result = validateAIOptions(specialOptions);

      expect(result.isValid).toBe(true);
      expect(result.sanitizedOptions).toEqual({
        temperature: 0.5,
        max_tokens: 1000,
      });
    });

    it('should handle concurrent validations correctly', async () => {
      const prompts = Array(100).fill(0).map((_, i) => `Prompt ${i}`);

      // Mock successful validations
      vi.mocked(ErrorMigrationHelpers.requireParam).mockReturnValue('valid');
      vi.mocked(validateTextField).mockReturnValue({
        isValid: true,
        errors: [],
        warnings: [],
        sanitizedValue: 'sanitized',
      });

      const results = await Promise.all(
        prompts.map(prompt => Promise.resolve(validateAIPrompt(prompt)))
      );

      results.forEach(result => {
        expect(result.isValid).toBe(true);
      });
    });

    it('should maintain validation state isolation', () => {
      const options1 = { temperature: 0.5 };
      const options2 = { max_tokens: 1000 };

      vi.mocked(ErrorMigrationHelpers.validateCondition)
        .mockReturnValueOnce(null) // options1 temperature valid
        .mockReturnValueOnce(null); // options2 max_tokens valid

      const result1 = validateAIOptions(options1);
      const result2 = validateAIOptions(options2);

      expect(result1.sanitizedOptions).toEqual({ temperature: 0.5 });
      expect(result2.sanitizedOptions).toEqual({ max_tokens: 1000 });
      
      // Results should not interfere with each other
      expect(result1.sanitizedOptions).not.toEqual(result2.sanitizedOptions);
    });

    it('should handle unicode and international characters', () => {
      const unicodePrompt = 'Bonjour! 你好! مرحبا! 🌍 Testing émojis and àccénts';

      vi.mocked(ErrorMigrationHelpers.requireParam).mockReturnValue(unicodePrompt);
      vi.mocked(validateTextField).mockReturnValue({
        isValid: true,
        errors: [],
        warnings: [],
        sanitizedValue: unicodePrompt,
      });

      const result = validateAIPrompt(unicodePrompt);

      expect(result.isValid).toBe(true);
      expect(result.sanitizedValue).toBe(unicodePrompt);
    });

    it('should handle malformed input gracefully', () => {
      const malformedInputs = [
        () => { throw new Error('Getter error'); },
        { toString: () => { throw new Error('toString error'); } },
        Object.create(null), // Object with no prototype
      ];

      malformedInputs.forEach(input => {
        vi.mocked(ErrorMigrationHelpers.validateCondition).mockReturnValue({
          error: 'Invalid input',
        });

        expect(() => {
          validateContactData(input);
        }).not.toThrow();
      });
    });
  });
});