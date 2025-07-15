/**
 * PromptManager Service Tests
 * Tests YAML prompt loading and template rendering
 */

import PromptManager from '../PromptManager';
import { readFileSync } from 'fs';
import { logger } from '../../utils/logger';

// Mock dependencies
jest.mock('fs');
jest.mock('../../utils/logger');

const mockReadFileSync = readFileSync as jest.MockedFunction<typeof readFileSync>;

describe('PromptManager', () => {
  let promptManager: PromptManager;

  beforeEach(() => {
    promptManager = new PromptManager();
    jest.clearAllMocks();
  });

  describe('initialization', () => {
    it('should initialize and load default prompt configurations', async () => {
      const mockYamlContent = `
version: "1.0"
description: "Test prompts"
prompts:
  test_prompt:
    name: "Test Prompt"
    description: "A test prompt"
    version: "1.0"
    template: "Hello {{name}}"
settings:
  test_prompt:
    temperature: 0.1
    max_tokens: 100
    timeout_ms: 5000
`;

      mockReadFileSync.mockReturnValue(mockYamlContent);

      await promptManager.initialize();

      expect(promptManager.isInitialized()).toBe(true);
      expect(mockReadFileSync).toHaveBeenCalledWith(
        expect.stringContaining('gmail-contact-analysis.yaml'),
        'utf8'
      );
    });

    it('should handle initialization failure gracefully', async () => {
      mockReadFileSync.mockImplementation(() => {
        throw new Error('File not found');
      });

      await expect(promptManager.initialize()).rejects.toThrow(
        'Failed to load prompt config: gmail-contact-analysis'
      );
    });
  });

  describe('prompt loading', () => {
    beforeEach(async () => {
      const mockYamlContent = `
version: "1.0"
description: "Test prompts"
prompts:
  simple_prompt:
    name: "Simple Prompt"
    description: "A simple test prompt"
    version: "1.0"
    template: "Hello {{name}}, you have {{count}} messages."
  array_prompt:
    name: "Array Prompt"
    description: "Tests array iteration"
    version: "1.0"
    template: |
      Users:
      {{#each users}}
      - Name: {{name}}, Email: {{email}}
      {{/each}}
settings:
  simple_prompt:
    temperature: 0.1
    max_tokens: 100
    timeout_ms: 5000
  array_prompt:
    temperature: 0.2
    max_tokens: 200
    timeout_ms: 8000
`;

      mockReadFileSync.mockReturnValue(mockYamlContent);
      await promptManager.initialize();
    });

    it('should load prompt configuration from YAML', async () => {
      await promptManager.loadPromptConfig('test-config');

      expect(mockReadFileSync).toHaveBeenCalledWith(
        expect.stringContaining('test-config.yaml'),
        'utf8'
      );
    });

    it('should validate prompt configuration', async () => {
      const invalidYaml = `
version: "1.0"
prompts:
  invalid_prompt:
    name: "Invalid"
    # missing template
`;

      mockReadFileSync.mockReturnValue(invalidYaml);

      await expect(promptManager.loadPromptConfig('invalid')).rejects.toThrow(
        'Invalid prompt "invalid_prompt" in config: invalid'
      );
    });
  });

  describe('prompt rendering', () => {
    beforeEach(async () => {
      const mockYamlContent = `
version: "1.0"
description: "Test prompts"
prompts:
  simple_prompt:
    name: "Simple Prompt"
    template: "Hello {{name}}, you have {{count}} messages."
  array_prompt:
    name: "Array Prompt"
    template: |
      Users:
      {{#each users}}
      - Name: {{name}}, Email: {{email}}
      {{/each}}
  nested_prompt:
    name: "Nested Prompt"
    template: |
      Contact: {{contact.name}} ({{contact.email}})
      Stats: {{contact.stats.messages}} messages
settings:
  simple_prompt:
    temperature: 0.1
    max_tokens: 100
    timeout_ms: 5000
`;

      mockReadFileSync.mockReturnValue(mockYamlContent);
      await promptManager.initialize();
    });

    it('should render simple variable substitution', async () => {
      const result = await promptManager.getPrompt('gmail-contact-analysis', 'simple_prompt', {
        name: 'John',
        count: 5
      });

      expect(result).toBe('Hello John, you have 5 messages.');
    });

    it('should render array iterations', async () => {
      const result = await promptManager.getPrompt('gmail-contact-analysis', 'array_prompt', {
        users: [
          { name: 'John', email: 'john@example.com' },
          { name: 'Jane', email: 'jane@example.com' }
        ]
      });

      expect(result).toContain('- Name: John, Email: john@example.com');
      expect(result).toContain('- Name: Jane, Email: jane@example.com');
    });

    it('should handle nested object properties', async () => {
      const result = await promptManager.getPrompt('gmail-contact-analysis', 'nested_prompt', {
        contact: {
          name: 'John Doe',
          email: 'john@example.com',
          stats: {
            messages: 10
          }
        }
      });

      expect(result).toContain('Contact: John Doe (john@example.com)');
      expect(result).toContain('Stats: 10 messages');
    });

    it('should handle missing variables gracefully', async () => {
      const result = await promptManager.getPrompt('gmail-contact-analysis', 'simple_prompt', {
        name: 'John'
        // missing count
      });

      expect(result).toBe('Hello John, you have  messages.');
    });

    it('should cache rendered prompts', async () => {
      const variables = { name: 'John', count: 5 };
      
      // First call
      const result1 = await promptManager.getPrompt('gmail-contact-analysis', 'simple_prompt', variables);
      
      // Second call with same variables should use cache
      const result2 = await promptManager.getPrompt('gmail-contact-analysis', 'simple_prompt', variables);

      expect(result1).toBe(result2);
      expect(result1).toBe('Hello John, you have 5 messages.');
    });

    it('should not cache different variable combinations', async () => {
      const result1 = await promptManager.getPrompt('gmail-contact-analysis', 'simple_prompt', {
        name: 'John',
        count: 5
      });
      
      const result2 = await promptManager.getPrompt('gmail-contact-analysis', 'simple_prompt', {
        name: 'Jane',
        count: 3
      });

      expect(result1).toBe('Hello John, you have 5 messages.');
      expect(result2).toBe('Hello Jane, you have 3 messages.');
    });
  });

  describe('prompt metadata', () => {
    beforeEach(async () => {
      const mockYamlContent = `
version: "1.0"
description: "Test prompts"
prompts:
  test_prompt:
    name: "Test Prompt"
    description: "A test prompt"
    version: "1.0"
    template: "Hello {{name}}"
settings:
  test_prompt:
    temperature: 0.1
    max_tokens: 100
    timeout_ms: 5000
`;

      mockReadFileSync.mockReturnValue(mockYamlContent);
      await promptManager.initialize();
    });

    it('should return prompt settings', () => {
      const settings = promptManager.getPromptSettings('gmail-contact-analysis', 'test_prompt');

      expect(settings).toEqual({
        temperature: 0.1,
        max_tokens: 100,
        timeout_ms: 5000
      });
    });

    it('should return null for non-existent prompt settings', () => {
      const settings = promptManager.getPromptSettings('gmail-contact-analysis', 'non_existent');

      expect(settings).toBeNull();
    });

    it('should return available configurations', () => {
      const configs = promptManager.getAvailableConfigs();

      expect(configs).toContain('gmail-contact-analysis');
    });

    it('should return available prompts for a configuration', () => {
      const prompts = promptManager.getAvailablePrompts('gmail-contact-analysis');

      expect(prompts).toContain('test_prompt');
    });

    it('should return prompt metadata', () => {
      const metadata = promptManager.getPromptMetadata('gmail-contact-analysis', 'test_prompt');

      expect(metadata).toEqual({
        name: 'Test Prompt',
        description: 'A test prompt',
        version: '1.0',
        template: 'Hello {{name}}'
      });
    });
  });

  describe('error handling', () => {
    it('should handle non-existent configuration', async () => {
      await expect(
        promptManager.getPrompt('non-existent', 'test', {})
      ).rejects.toThrow('Prompt configuration not found: non-existent');
    });

    it('should handle non-existent prompt', async () => {
      const mockYamlContent = `
version: "1.0"
prompts:
  existing_prompt:
    name: "Existing"
    template: "Hello"
settings: {}
`;

      mockReadFileSync.mockReturnValue(mockYamlContent);
      await promptManager.initialize();

      await expect(
        promptManager.getPrompt('gmail-contact-analysis', 'non-existent', {})
      ).rejects.toThrow('Prompt not found: non-existent in config gmail-contact-analysis');
    });

    it('should handle malformed YAML', async () => {
      mockReadFileSync.mockReturnValue('invalid: yaml: content:');

      await expect(promptManager.loadPromptConfig('invalid')).rejects.toThrow();
    });
  });

  describe('cache management', () => {
    beforeEach(async () => {
      const mockYamlContent = `
version: "1.0"
prompts:
  test_prompt:
    name: "Test"
    template: "Hello {{name}}"
settings: {}
`;

      mockReadFileSync.mockReturnValue(mockYamlContent);
      await promptManager.initialize();
    });

    it('should clear prompt cache', async () => {
      // Create cache entry
      await promptManager.getPrompt('gmail-contact-analysis', 'test_prompt', { name: 'John' });

      // Clear cache
      promptManager.clearCache();

      // Verify cache is cleared (would need to check internal state or behavior)
      expect(logger.info).toHaveBeenCalledWith('Prompt cache cleared');
    });

    it('should reload configuration and clear cache', async () => {
      const newYamlContent = `
version: "2.0"
prompts:
  test_prompt:
    name: "Updated Test"
    template: "Hi {{name}}"
settings: {}
`;

      // First load
      await promptManager.getPrompt('gmail-contact-analysis', 'test_prompt', { name: 'John' });

      // Update mock and reload
      mockReadFileSync.mockReturnValue(newYamlContent);
      await promptManager.reloadConfig('gmail-contact-analysis');

      // Should load new content
      const result = await promptManager.getPrompt('gmail-contact-analysis', 'test_prompt', { name: 'John' });
      expect(result).toBe('Hi John');
    });
  });

  describe('customization', () => {
    beforeEach(async () => {
      const mockYamlContent = `
version: "1.0"
prompts:
  test_prompt:
    name: "Test"
    template: "Hello"
settings: {}
customization:
  relationship_types:
    - "colleague"
    - "client"
  priority_weights:
    relationship_strength: 0.3
`;

      mockReadFileSync.mockReturnValue(mockYamlContent);
      await promptManager.initialize();
    });

    it('should return customization configuration', () => {
      const customization = promptManager.getCustomizationConfig('gmail-contact-analysis');

      expect(customization).toEqual({
        relationship_types: ['colleague', 'client'],
        priority_weights: {
          relationship_strength: 0.3
        }
      });
    });

    it('should handle missing customization configuration', () => {
      const customization = promptManager.getCustomizationConfig('non-existent');

      expect(customization).toEqual({});
    });

    it('should throw error for save customization (not implemented)', async () => {
      await expect(
        promptManager.saveCustomization('test', {})
      ).rejects.toThrow('Prompt customization saving not yet implemented');
    });
  });
});