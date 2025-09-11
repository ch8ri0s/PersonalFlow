/**
 * Comprehensive tests for AIPromptUtils
 * Tests all prompt processing functions with various scenarios and edge cases
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  sanitizePromptForLog,
  replaceTemplateVariables,
  enrichPromptWithContext,
  truncatePrompt,
  extractPromptMetadata,
  processPrompt,
  processTextGenerationPrompt,
  processSummarizationContent,
  processTemplateContext,
  logAIOperation,
  logAIOperationComplete,
  type PromptConfig,
  type PromptContext,
  type ProcessedPrompt,
} from '../../../../src/electron/handlers/utils/AIPromptUtils';

// Mock dependencies
vi.mock('../../../../src/utils/piiSanitizer', () => ({
  sanitizeForLog: vi.fn(),
}));

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// Import mocked functions
import { sanitizeForLog } from '../../../../src/utils/piiSanitizer';
import { logger } from '../../../../src/utils/logger';

describe('AIPromptUtils', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    
    // Default mock for sanitizeForLog
    vi.mocked(sanitizeForLog).mockImplementation((input: string) => `[SANITIZED: ${input}]`);
  });

  describe('sanitizePromptForLog', () => {
    it('should use piiSanitizer to sanitize prompt', () => {
      const prompt = 'This contains sensitive data like john@email.com';
      
      const result = sanitizePromptForLog(prompt);
      
      expect(sanitizeForLog).toHaveBeenCalledWith(prompt);
      expect(result).toBe('[SANITIZED: This contains sensitive data like john@email.com]');
    });

    it('should handle empty string', () => {
      const result = sanitizePromptForLog('');
      
      expect(sanitizeForLog).toHaveBeenCalledWith('');
      expect(result).toBe('[SANITIZED: ]');
    });

    it('should handle special characters and unicode', () => {
      const prompt = 'Special chars: äöü 🚀 <script>alert("xss")</script>';
      
      sanitizePromptForLog(prompt);
      
      expect(sanitizeForLog).toHaveBeenCalledWith(prompt);
    });
  });

  describe('replaceTemplateVariables', () => {
    it('should replace simple template variables', () => {
      const prompt = 'Hello {{name}}, welcome to {{company}}!';
      const variables = { name: 'John', company: 'Acme Corp' };
      
      const result = replaceTemplateVariables(prompt, variables);
      
      expect(result).toBe('Hello John, welcome to Acme Corp!');
    });

    it('should handle variables with whitespace', () => {
      const prompt = 'Hello {{ name }}, welcome to {{  company  }}!';
      const variables = { name: 'John', company: 'Acme Corp' };
      
      const result = replaceTemplateVariables(prompt, variables);
      
      expect(result).toBe('Hello John, welcome to Acme Corp!');
    });

    it('should preserve unreplaceable variables', () => {
      const prompt = 'Hello {{name}}, welcome to {{company}}! Your {{status}} is pending.';
      const variables = { name: 'John', company: 'Acme Corp' };
      
      const result = replaceTemplateVariables(prompt, variables);
      
      expect(result).toBe('Hello John, welcome to Acme Corp! Your {{status}} is pending.');
    });

    it('should handle empty variables object', () => {
      const prompt = 'Hello {{name}}, welcome to {{company}}!';
      const variables = {};
      
      const result = replaceTemplateVariables(prompt, variables);
      
      expect(result).toBe('Hello {{name}}, welcome to {{company}}!');
    });

    it('should handle non-string variable values', () => {
      const prompt = 'Count: {{count}}, Price: ${{price}}, Active: {{active}}';
      const variables = { 
        count: 42, 
        price: 99.99, 
        active: true,
        data: { nested: 'object' },
        list: [1, 2, 3],
      };
      
      const result = replaceTemplateVariables(prompt, variables);
      
      expect(result).toBe('Count: 42, Price: $99.99, Active: true');
    });

    it('should handle prompt without template variables', () => {
      const prompt = 'This is a regular prompt without any variables.';
      const variables = { name: 'John' };
      
      const result = replaceTemplateVariables(prompt, variables);
      
      expect(result).toBe(prompt);
    });

    it('should handle nested curly braces', () => {
      const prompt = 'JSON: {{json}}, CSS: .class { color: red; }';
      const variables = { json: '{"key": "value"}' };
      
      const result = replaceTemplateVariables(prompt, variables);
      
      expect(result).toBe('JSON: {"key": "value"}, CSS: .class { color: red; }');
    });

    it('should handle malformed template syntax', () => {
      const prompt = 'Hello {name}, {{incomplete, {{{triple}}} {{normal}}';
      const variables = { name: 'John', normal: 'replaced' };
      
      const result = replaceTemplateVariables(prompt, variables);
      
      expect(result).toBe('Hello {name}, {{incomplete, {{{triple}}} replaced');
    });

    it('should handle special characters in variable names', () => {
      const prompt = 'User: {{user_name}}, ID: {{user-id}}';
      const variables = { 'user_name': 'John', 'user-id': '123' };
      
      const result = replaceTemplateVariables(prompt, variables);
      
      expect(result).toBe('User: John, ID: 123');
    });

    it('should handle null and undefined variable values', () => {
      const prompt = 'Name: {{name}}, Age: {{age}}, Status: {{status}}';
      const variables = { name: 'John', age: null, status: undefined };
      
      const result = replaceTemplateVariables(prompt, variables);
      
      expect(result).toBe('Name: John, Age: null, Status: undefined');
    });
  });

  describe('enrichPromptWithContext', () => {
    it('should add system and user context to prompt', () => {
      const prompt = 'Generate a summary';
      const context: PromptContext = {
        operation: 'summarization',
        systemContext: { model: 'gpt-4', version: '1.0' },
        userContext: { preferences: 'concise', language: 'en' },
      };
      
      const result = enrichPromptWithContext(prompt, context);
      
      const expected = [
        'System Context: {"model":"gpt-4","version":"1.0"}',
        'User Context: {"preferences":"concise","language":"en"}',
        'Operation: summarization',
        '',
        'Request: Generate a summary'
      ].join('\n');
      
      expect(result).toBe(expected);
    });

    it('should handle context with only system context', () => {
      const prompt = 'Generate text';
      const context: PromptContext = {
        operation: 'text_generation',
        systemContext: { temperature: 0.7 },
      };
      
      const result = enrichPromptWithContext(prompt, context);
      
      const expected = [
        'System Context: {"temperature":0.7}',
        'Operation: text_generation',
        '',
        'Request: Generate text'
      ].join('\n');
      
      expect(result).toBe(expected);
    });

    it('should handle context with only user context', () => {
      const prompt = 'Create email';
      const context: PromptContext = {
        operation: 'email_generation',
        userContext: { tone: 'professional', length: 'short' },
      };
      
      const result = enrichPromptWithContext(prompt, context);
      
      const expected = [
        'User Context: {"tone":"professional","length":"short"}',
        'Operation: email_generation',
        '',
        'Request: Create email'
      ].join('\n');
      
      expect(result).toBe(expected);
    });

    it('should handle context with only operation', () => {
      const prompt = 'Process request';
      const context: PromptContext = {
        operation: 'processing',
      };
      
      const result = enrichPromptWithContext(prompt, context);
      
      const expected = [
        'Operation: processing',
        '',
        'Request: Process request'
      ].join('\n');
      
      expect(result).toBe(expected);
    });

    it('should return original prompt when no context to add', () => {
      const prompt = 'Simple prompt';
      const context: PromptContext = {
        operation: 'test',
      };
      
      const result = enrichPromptWithContext(prompt, context);
      
      // Only operation is added, which is always added
      expect(result).toBe('Operation: test\n\nRequest: Simple prompt');
    });

    it('should handle complex nested context objects', () => {
      const prompt = 'Complex request';
      const context: PromptContext = {
        operation: 'complex',
        systemContext: {
          nested: { deep: { value: 'test' } },
          array: [1, 2, 3],
          boolean: true,
        },
        userContext: {
          settings: { theme: 'dark', notifications: false },
        },
      };
      
      const result = enrichPromptWithContext(prompt, context);
      
      expect(result).toContain('System Context: {"nested":{"deep":{"value":"test"}},"array":[1,2,3],"boolean":true}');
      expect(result).toContain('User Context: {"settings":{"theme":"dark","notifications":false}}');
      expect(result).toContain('Operation: complex');
      expect(result).toContain('Request: Complex request');
    });

    it('should handle empty context objects', () => {
      const prompt = 'Test prompt';
      const context: PromptContext = {
        operation: 'test',
        systemContext: {},
        userContext: {},
      };
      
      const result = enrichPromptWithContext(prompt, context);
      
      expect(result).toContain('System Context: {}');
      expect(result).toContain('User Context: {}');
    });
  });

  describe('truncatePrompt', () => {
    it('should return original prompt when under max length', () => {
      const prompt = 'Short prompt';
      const maxLength = 100;
      
      const result = truncatePrompt(prompt, maxLength);
      
      expect(result).toBe(prompt);
    });

    it('should truncate prompt when over max length', () => {
      const prompt = 'This is a very long prompt that needs to be truncated because it exceeds the maximum allowed length for processing by the AI model';
      const maxLength = 50;
      
      const result = truncatePrompt(prompt, maxLength);
      
      expect(result.length).toBeLessThanOrEqual(maxLength);
      expect(result).toContain('...');
      expect(result).toContain('[truncated]');
      expect(result.startsWith('This is a very')).toBe(true);
      expect(result.endsWith('the AI model')).toBe(true);
    });

    it('should handle very short max length', () => {
      const prompt = 'This is a test prompt';
      const maxLength = 20;
      
      const result = truncatePrompt(prompt, maxLength);
      
      expect(result.length).toBeLessThanOrEqual(maxLength);
      // For maxLength=20, function uses [truncated] instead of ...
      expect(result).toContain('[truncated]');
    });

    it('should handle max length equal to prompt length', () => {
      const prompt = 'Test';
      const maxLength = 4;
      
      const result = truncatePrompt(prompt, maxLength);
      
      expect(result).toBe('Test');
    });

    it('should handle max length slightly larger than prompt', () => {
      const prompt = 'Test';
      const maxLength = 10;
      
      const result = truncatePrompt(prompt, maxLength);
      
      expect(result).toBe('Test');
    });

    it('should handle empty prompt', () => {
      const prompt = '';
      const maxLength = 100;
      
      const result = truncatePrompt(prompt, maxLength);
      
      expect(result).toBe('');
    });

    it('should preserve structure with balanced truncation', () => {
      const longPrompt = 'A'.repeat(100) + 'MIDDLE' + 'Z'.repeat(100);
      const maxLength = 50;
      
      const result = truncatePrompt(longPrompt, maxLength);
      
      expect(result).toMatch(/^A+.*\[truncated\].*Z+$/);
      expect(result.length).toBeLessThanOrEqual(maxLength);
    });

    it('should handle unicode characters correctly', () => {
      const prompt = '🚀'.repeat(30) + 'MIDDLE' + '🎯'.repeat(30);
      const maxLength = 20;
      
      const result = truncatePrompt(prompt, maxLength);
      
      expect(result.length).toBeLessThanOrEqual(maxLength);
      expect(result).toContain('[truncated]');
    });
  });

  describe('extractPromptMetadata', () => {
    it('should extract basic metadata from prompt', () => {
      const prompt = 'This is a test prompt with several words.\nIt has multiple lines.';
      
      const metadata = extractPromptMetadata(prompt);
      
      expect(metadata).toEqual({
        length: prompt.length,
        wordCount: 12,
        hasTemplateVars: false,
        lineCount: 2,
        type: 'general_text_generation',
      });
    });

    it('should detect template variables', () => {
      const prompt = 'Hello {{name}}, this is a {{type}} prompt';
      
      const metadata = extractPromptMetadata(prompt);
      
      expect(metadata.hasTemplateVars).toBe(true);
      expect(metadata.wordCount).toBe(7);
    });

    it('should detect summarization type', () => {
      const prompts = [
        'Please summarize this text',
        'Create a summary of the following',
        'Generate a SUMMARY for this content',
      ];
      
      prompts.forEach(prompt => {
        const metadata = extractPromptMetadata(prompt);
        expect(metadata.type).toBe('summarization');
      });
    });

    it('should detect template generation type', () => {
      const prompts = [
        'Generate an email template',
        'Create a TEMPLATE for newsletters',
        'This is about email composition',
      ];
      
      prompts.forEach(prompt => {
        const metadata = extractPromptMetadata(prompt);
        expect(metadata.type).toBe('template_generation');
      });
    });

    it('should detect contact enrichment type', () => {
      const prompts = [
        'Enrich this contact information',
        'Process contact details and add information',
        'ENRICH the following contact data',
      ];
      
      prompts.forEach(prompt => {
        const metadata = extractPromptMetadata(prompt);
        expect(metadata.type).toBe('contact_enrichment');
      });
    });

    it('should handle empty prompt', () => {
      const prompt = '';
      
      const metadata = extractPromptMetadata(prompt);
      
      expect(metadata).toEqual({
        length: 0,
        wordCount: 0,
        hasTemplateVars: false,
        lineCount: 1,
        type: 'general_text_generation',
      });
    });

    it('should handle whitespace-only prompt', () => {
      const prompt = '   \n\t   \n   ';
      
      const metadata = extractPromptMetadata(prompt);
      
      expect(metadata.wordCount).toBe(0);
      expect(metadata.lineCount).toBe(3);
      expect(metadata.length).toBe(prompt.length);
    });

    it('should count words correctly with various separators', () => {
      const prompt = 'word1\tword2\nword3 word4,word5;word6.word7!word8?word9';
      
      const metadata = extractPromptMetadata(prompt);
      
      expect(metadata.wordCount).toBe(9);
    });

    it('should handle unicode and special characters', () => {
      const prompt = 'Hello 世界! 🚀 Testing émojis and àccénts {{variable}}';
      
      const metadata = extractPromptMetadata(prompt);
      
      expect(metadata.wordCount).toBe(8);
      expect(metadata.hasTemplateVars).toBe(true);
      expect(metadata.length).toBeGreaterThan(0);
    });

    it('should prioritize more specific types over general', () => {
      const prompt = 'Please summarize this email template for contact enrichment';
      
      const metadata = extractPromptMetadata(prompt);
      
      // Should detect the first matching type (summarization)
      expect(metadata.type).toBe('summarization');
    });
  });

  describe('processPrompt', () => {
    it('should process prompt with all features enabled', () => {
      const prompt = 'Hello {{name}}, please {{action}}!';
      const config: PromptConfig = {
        templateVars: { name: 'John', action: 'summarize' },
        addContext: true,
        maxLength: 100,
        sanitizeForLogging: true,
      };
      const context: PromptContext = {
        operation: 'test',
        userContext: { preference: 'concise' },
      };

      const result = processPrompt(prompt, config, context);

      expect(result.originalPrompt).toBe(prompt);
      expect(result.processedPrompt).toContain('Hello John, please summarize!');
      expect(result.processedPrompt).toContain('User Context:');
      expect(result.processedPrompt).toContain('Operation: test');
      expect(result.sanitizedForLog).toContain('[SANITIZED:');
      expect(result.metadata.type).toBe('summarization');
      expect(result.metadata.hasTemplateVars).toBe(false); // After replacement
    });

    it('should process prompt with minimal config', () => {
      const prompt = 'Simple prompt';
      const config: PromptConfig = {};

      const result = processPrompt(prompt, config);

      expect(result.originalPrompt).toBe(prompt);
      expect(result.processedPrompt).toBe(prompt);
      expect(result.sanitizedForLog).toBe('[SANITIZED: Simple prompt]');
      expect(result.metadata.type).toBe('general_text_generation');
    });

    it('should handle template variable replacement only', () => {
      const prompt = 'Welcome {{user}} to {{app}}!';
      const config: PromptConfig = {
        templateVars: { user: 'Alice', app: 'TestApp' },
      };

      const result = processPrompt(prompt, config);

      expect(result.processedPrompt).toBe('Welcome Alice to TestApp!');
      expect(result.originalPrompt).toBe(prompt);
    });

    it('should truncate when exceeding max length', () => {
      const longPrompt = 'A'.repeat(200);
      const config: PromptConfig = {
        maxLength: 50,
      };

      const result = processPrompt(longPrompt, config);

      expect(result.processedPrompt.length).toBeLessThanOrEqual(50);
      expect(result.processedPrompt).toContain('[truncated]');
    });

    it('should handle context enrichment without template variables', () => {
      const prompt = 'Generate content';
      const config: PromptConfig = {
        addContext: true,
      };
      const context: PromptContext = {
        operation: 'content_generation',
        systemContext: { model: 'gpt-4' },
      };

      const result = processPrompt(prompt, config, context);

      expect(result.processedPrompt).toContain('System Context:');
      expect(result.processedPrompt).toContain('Operation: content_generation');
      expect(result.processedPrompt).toContain('Request: Generate content');
    });

    it('should disable sanitization when requested', () => {
      const prompt = 'Sensitive data: user@email.com';
      const config: PromptConfig = {
        sanitizeForLogging: false,
      };

      const result = processPrompt(prompt, config);

      expect(result.sanitizedForLog).toBe(prompt);
    });

    it('should handle empty template variables object', () => {
      const prompt = 'Hello {{name}}!';
      const config: PromptConfig = {
        templateVars: {},
      };

      const result = processPrompt(prompt, config);

      expect(result.processedPrompt).toBe('Hello {{name}}!');
    });

    it('should handle processing steps in correct order', () => {
      const prompt = 'Short {{type}}';
      const config: PromptConfig = {
        templateVars: { type: 'prompt that becomes longer after replacement' },
        maxLength: 30,
        addContext: true,
      };
      const context: PromptContext = {
        operation: 'test',
      };

      const result = processPrompt(prompt, config, context);

      // Should: 1) Replace variables, 2) Add context, 3) Truncate if needed
      expect(result.originalPrompt).toBe(prompt);
      expect(result.processedPrompt.length).toBeLessThanOrEqual(30);
      expect(result.processedPrompt).toContain('[truncated]');
    });
  });

  describe('processTextGenerationPrompt', () => {
    it('should use appropriate defaults for text generation', () => {
      const prompt = 'Generate some text content';

      const result = processTextGenerationPrompt(prompt);

      expect(result.originalPrompt).toBe(prompt);
      expect(result.processedPrompt).toBe(prompt);
      expect(result.sanitizedForLog).toBe('[SANITIZED: Generate some text content]');
      expect(result.metadata.maxLength).toBeUndefined();
    });

    it('should truncate very long text generation prompts', () => {
      const longPrompt = 'Generate text. ' + 'A'.repeat(3000);

      const result = processTextGenerationPrompt(longPrompt);

      expect(result.processedPrompt.length).toBeLessThanOrEqual(2000);
      expect(result.processedPrompt).toContain('[truncated]');
    });

    it('should pass context when provided', () => {
      const prompt = 'Generate content';
      const context: PromptContext = {
        operation: 'text_generation',
        userContext: { style: 'formal' },
      };

      const result = processTextGenerationPrompt(prompt, context);

      // Context should be processed but not added (addContext defaults to false)
      expect(result.processedPrompt).toBe(prompt);
      expect(result.metadata.type).toBe('general_text_generation');
    });
  });

  describe('processSummarizationContent', () => {
    it('should allow longer content for summarization', () => {
      const longContent = 'Content to summarize. ' + 'A'.repeat(15000);

      const result = processSummarizationContent(longContent);

      expect(result.processedPrompt.length).toBeLessThanOrEqual(10000);
      if (longContent.length > 10000) {
        expect(result.processedPrompt).toContain('[truncated]');
      }
    });

    it('should handle normal-length content without truncation', () => {
      const content = 'This is content that needs to be summarized for the user.';

      const result = processSummarizationContent(content);

      expect(result.processedPrompt).toBe(content);
      expect(result.originalPrompt).toBe(content);
      expect(result.sanitizedForLog).toBe('[SANITIZED: This is content that needs to be summarized for the user.]');
    });

    it('should detect summarization type in metadata', () => {
      const content = 'Please summarize this long document content...';

      const result = processSummarizationContent(content);

      expect(result.metadata.type).toBe('summarization');
    });
  });

  describe('processTemplateContext', () => {
    it('should process template request with subject and context', () => {
      const templateRequest = {
        subject: 'Meeting {{type}}',
        context: 'Follow up on {{topic}} discussion',
        recipient: 'john@example.com',
      };
      const context: PromptContext = {
        operation: 'template_generation',
      };

      const result = processTemplateContext(templateRequest, context);

      expect(result.processedRequest.subject).toBe('Meeting {{type}}'); // No variables provided
      expect(result.processedRequest.context).toBe('Follow up on {{topic}} discussion');
      expect(result.processedRequest.recipient).toBe('john@example.com');
      expect(result.sanitizedForLog).toBe('[SANITIZED: [object Object]]');
    });

    it('should handle template request with only subject', () => {
      const templateRequest = {
        subject: 'Important Update',
        recipient: 'alice@example.com',
      };

      const result = processTemplateContext(templateRequest);

      expect(result.processedRequest.subject).toBe('Important Update');
      expect(result.processedRequest.context).toBeUndefined();
      expect(result.processedRequest.recipient).toBe('alice@example.com');
    });

    it('should handle template request with only context', () => {
      const templateRequest = {
        context: 'Please prepare a quarterly report summary',
        type: 'business',
      };

      const result = processTemplateContext(templateRequest);

      expect(result.processedRequest.subject).toBeUndefined();
      expect(result.processedRequest.context).toBe('Please prepare a quarterly report summary');
      expect(result.processedRequest.type).toBe('business');
    });

    it('should handle empty template request', () => {
      const templateRequest = {};

      const result = processTemplateContext(templateRequest);

      expect(result.processedRequest).toEqual({});
      expect(result.sanitizedForLog).toBe('[SANITIZED: [object Object]]');
    });

    it('should truncate long subject lines', () => {
      const templateRequest = {
        subject: 'A'.repeat(300), // Longer than 200 char limit
      };

      const result = processTemplateContext(templateRequest);

      expect(result.processedRequest.subject.length).toBeLessThanOrEqual(200);
      expect(result.processedRequest.subject).toContain('[truncated]');
    });

    it('should truncate long context', () => {
      const templateRequest = {
        context: 'B'.repeat(1500), // Longer than 1000 char limit
      };

      const result = processTemplateContext(templateRequest);

      expect(result.processedRequest.context.length).toBeLessThanOrEqual(1000);
      expect(result.processedRequest.context).toContain('[truncated]');
    });

    it('should preserve other properties unchanged', () => {
      const templateRequest = {
        subject: 'Test Subject',
        context: 'Test Context',
        recipient: 'test@example.com',
        priority: 'high',
        metadata: { foo: 'bar' },
        nested: { deep: { value: 'test' } },
      };

      const result = processTemplateContext(templateRequest);

      expect(result.processedRequest).toEqual({
        subject: 'Test Subject',
        context: 'Test Context',
        recipient: 'test@example.com',
        priority: 'high',
        metadata: { foo: 'bar' },
        nested: { deep: { value: 'test' } },
      });
    });
  });

  describe('logAIOperation', () => {
    it('should log AI operation with processed prompt data', () => {
      const operation = 'text_generation';
      const processedPrompt: ProcessedPrompt = {
        originalPrompt: 'Original prompt',
        processedPrompt: 'Processed prompt',
        sanitizedForLog: 'Sanitized prompt',
        metadata: {
          type: 'general_text_generation',
          length: 15,
          wordCount: 2,
          hasTemplateVars: false,
          lineCount: 1,
        },
      };
      const additionalData = { model: 'gpt-4', temperature: 0.7 };

      logAIOperation(operation, processedPrompt, additionalData);

      expect(logger.info).toHaveBeenCalledWith('AI text_generation request:', {
        promptType: 'general_text_generation',
        promptLength: 15,
        wordCount: 2,
        hasTemplateVars: false,
        prompt: 'Sanitized prompt',
        model: 'gpt-4',
        temperature: 0.7,
      });
    });

    it('should log AI operation without additional data', () => {
      const operation = 'summarization';
      const processedPrompt: ProcessedPrompt = {
        originalPrompt: 'Summarize this',
        processedPrompt: 'Summarize this',
        sanitizedForLog: '[SANITIZED: Summarize this]',
        metadata: {
          type: 'summarization',
          length: 14,
          wordCount: 2,
          hasTemplateVars: false,
          lineCount: 1,
        },
      };

      logAIOperation(operation, processedPrompt);

      expect(logger.info).toHaveBeenCalledWith('AI summarization request:', {
        promptType: 'summarization',
        promptLength: 14,
        wordCount: 2,
        hasTemplateVars: false,
        prompt: '[SANITIZED: Summarize this]',
      });
    });

    it('should handle complex metadata', () => {
      const operation = 'template_generation';
      const processedPrompt: ProcessedPrompt = {
        originalPrompt: 'Generate {{type}} template',
        processedPrompt: 'Generate email template',
        sanitizedForLog: 'Generate [TYPE] template',
        metadata: {
          type: 'template_generation',
          length: 23,
          wordCount: 3,
          hasTemplateVars: true,
          lineCount: 1,
          customField: 'custom value', // Additional metadata
        },
      };

      logAIOperation(operation, processedPrompt, { userId: 'user123' });

      expect(logger.info).toHaveBeenCalledWith('AI template_generation request:', {
        promptType: 'template_generation',
        promptLength: 23,
        wordCount: 3,
        hasTemplateVars: true,
        prompt: 'Generate [TYPE] template',
        userId: 'user123',
      });
    });
  });

  describe('logAIOperationComplete', () => {
    it('should log successful operation with text result', () => {
      const operation = 'text_generation';
      const processedPrompt: ProcessedPrompt = {
        originalPrompt: 'Generate text',
        processedPrompt: 'Generate text',
        sanitizedForLog: '[SANITIZED]',
        metadata: {
          type: 'general_text_generation',
          length: 13,
          wordCount: 2,
          hasTemplateVars: false,
          lineCount: 1,
        },
      };
      const result = {
        text: 'Generated text response from AI model',
        success: true,
      };

      logAIOperationComplete(operation, processedPrompt, result);

      expect(logger.info).toHaveBeenCalledWith('AI text_generation completed:', {
        success: true,
        promptType: 'general_text_generation',
        originalLength: 13,
        responseLength: 37,
        hasResult: true,
      });
    });

    it('should log completion with summary result', () => {
      const operation = 'summarization';
      const processedPrompt: ProcessedPrompt = {
        originalPrompt: 'Summarize content',
        processedPrompt: 'Summarize content',
        sanitizedForLog: '[SANITIZED]',
        metadata: {
          type: 'summarization',
          length: 17,
          wordCount: 2,
          hasTemplateVars: false,
          lineCount: 1,
        },
      };
      const result = {
        summary: 'Brief summary of the content',
      };

      logAIOperationComplete(operation, processedPrompt, result);

      expect(logger.info).toHaveBeenCalledWith('AI summarization completed:', {
        success: true,
        promptType: 'summarization',
        originalLength: 17,
        responseLength: 28,
        hasResult: true,
      });
    });

    it('should log completion with template result', () => {
      const operation = 'template_generation';
      const processedPrompt: ProcessedPrompt = {
        originalPrompt: 'Generate template',
        processedPrompt: 'Generate template',
        sanitizedForLog: '[SANITIZED]',
        metadata: {
          type: 'template_generation',
          length: 17,
          wordCount: 2,
          hasTemplateVars: false,
          lineCount: 1,
        },
      };
      const result = {
        template: 'Generated email template content',
      };

      logAIOperationComplete(operation, processedPrompt, result, { model: 'gpt-4' });

      expect(logger.info).toHaveBeenCalledWith('AI template_generation completed:', {
        success: true,
        promptType: 'template_generation',
        originalLength: 17,
        responseLength: 32,
        hasResult: true,
        model: 'gpt-4',
      });
    });

    it('should handle result without recognized length fields', () => {
      const operation = 'custom_operation';
      const processedPrompt: ProcessedPrompt = {
        originalPrompt: 'Custom prompt',
        processedPrompt: 'Custom prompt',
        sanitizedForLog: '[SANITIZED]',
        metadata: {
          type: 'general_text_generation',
          length: 13,
          wordCount: 2,
          hasTemplateVars: false,
          lineCount: 1,
        },
      };
      const result = {
        data: 'Some response data',
        status: 'completed',
      };

      logAIOperationComplete(operation, processedPrompt, result);

      expect(logger.info).toHaveBeenCalledWith('AI custom_operation completed:', {
        success: true,
        promptType: 'general_text_generation',
        originalLength: 13,
        responseLength: 0, // No recognized length fields
        hasResult: true,
      });
    });

    it('should handle null/undefined result', () => {
      const operation = 'failed_operation';
      const processedPrompt: ProcessedPrompt = {
        originalPrompt: 'Failed prompt',
        processedPrompt: 'Failed prompt',
        sanitizedForLog: '[SANITIZED]',
        metadata: {
          type: 'general_text_generation',
          length: 13,
          wordCount: 2,
          hasTemplateVars: false,
          lineCount: 1,
        },
      };

      logAIOperationComplete(operation, processedPrompt, null);

      expect(logger.info).toHaveBeenCalledWith('AI failed_operation completed:', {
        success: true,
        promptType: 'general_text_generation',
        originalLength: 13,
        responseLength: 0,
        hasResult: false,
      });
    });
  });

  describe('Edge Cases and Integration', () => {
    it('should handle very large prompts efficiently', () => {
      const largePrompt = 'A'.repeat(100000);
      
      const startTime = Date.now();
      const result = processPrompt(largePrompt, { maxLength: 5000 });
      const duration = Date.now() - startTime;
      
      expect(result.processedPrompt.length).toBeLessThanOrEqual(5000);
      expect(duration).toBeLessThan(100); // Should be fast
    });

    it('should handle circular references in context', () => {
      const circularContext: any = { operation: 'test' };
      circularContext.self = circularContext;

      const prompt = 'Test prompt';
      const config: PromptConfig = { addContext: true };

      // Should not throw error
      expect(() => {
        processPrompt(prompt, config, circularContext);
      }).not.toThrow();
    });

    it('should handle special characters in all processing steps', () => {
      const prompt = 'Special: 你好 🚀 {{name}} <script>alert("xss")</script>';
      const config: PromptConfig = {
        templateVars: { name: 'Test & User' },
        maxLength: 100,
        sanitizeForLogging: true,
      };

      const result = processPrompt(prompt, config);

      expect(result.originalPrompt).toBe(prompt);
      expect(result.processedPrompt).toContain('Test & User');
      expect(result.sanitizedForLog).toContain('[SANITIZED:');
    });

    it('should maintain consistent metadata across processing steps', () => {
      const prompt = 'Summarize {{content}}';
      const config: PromptConfig = {
        templateVars: { content: 'this important content' },
      };

      const result = processPrompt(prompt, config);

      expect(result.metadata.type).toBe('summarization');
      expect(result.metadata.hasTemplateVars).toBe(false); // After replacement
      expect(result.metadata.length).toBeGreaterThan(prompt.length); // After replacement
    });

    it('should handle concurrent processing correctly', async () => {
      const prompts = Array(100).fill(0).map((_, i) => `Prompt ${i} with {{var}}`);
      const config: PromptConfig = {
        templateVars: { var: 'value' },
        sanitizeForLogging: true,
      };

      const results = await Promise.all(
        prompts.map(prompt => Promise.resolve(processPrompt(prompt, config)))
      );

      results.forEach((result, i) => {
        expect(result.originalPrompt).toBe(`Prompt ${i} with {{var}}`);
        expect(result.processedPrompt).toBe(`Prompt ${i} with value`);
        expect(result.sanitizedForLog).toBe(`[SANITIZED: Prompt ${i} with value]`);
      });
    });

    it('should handle malformed template variables gracefully', () => {
      const prompt = 'Test {{{malformed}} {{incomplete} {{valid}}';
      const config: PromptConfig = {
        templateVars: { valid: 'replaced' },
      };

      const result = processPrompt(prompt, config);

      expect(result.processedPrompt).toBe('Test {{{malformed}} {{incomplete} replaced');
      expect(result.metadata.hasTemplateVars).toBe(true); // Still has incomplete template vars
    });
  });
});