/**
 * Prompt Manager Service
 * Handles loading, parsing, and managing LLM prompts from YAML files
 * Supports user customization and prompt versioning
 */

import { readFileSync } from 'fs';
import { join } from 'path';
import * as yaml from 'js-yaml';
import { logger } from '../../utils/logger';
import { BaseService } from '../BaseService';

export interface PromptTemplate {
  name: string;
  description: string;
  version: string;
  template: string;
}

export interface PromptSettings {
  temperature: number;
  max_tokens: number;
  timeout_ms: number;
}

export interface PromptConfig {
  version: string;
  description: string;
  prompts: Record<string, PromptTemplate>;
  settings: Record<string, PromptSettings>;
  customization?: any;
}

export interface PromptVariables {
  [key: string]: any;
}

export class PromptManager extends BaseService {
  private loadedConfigs: Map<string, PromptConfig> = new Map();
  private promptCache: Map<string, string> = new Map();

  constructor() {
    super('PromptManager');
  }

  protected async initializeService(): Promise<void> {
    // Load all available prompt configurations
    logger.info('Starting PromptManager initialization...');
    
    try {
      await this.loadPromptConfig('gmail-contact-analysis');
      logger.info('gmail-contact-analysis loaded successfully');
    } catch (error) {
      logger.error('Failed to load gmail-contact-analysis:', { error });
    }
    
    try {
      await this.loadPromptConfig('company-analysis');
      logger.info('company-analysis loaded successfully');
    } catch (error) {
      logger.error('Failed to load company-analysis:', { error });
    }
    
    try {
      await this.loadPromptConfig('contact-deduplication');
      logger.info('contact-deduplication loaded successfully');
    } catch (error) {
      logger.error('Failed to load contact-deduplication:', { error });
    }
    
    logger.info('PromptManager initialized with available prompt configs');
  }

  /**
   * Load a prompt configuration from YAML file
   */
  async loadPromptConfig(configName: string): Promise<void> {
    try {
      let configPath: string;
      let configContent: string;
      
      // Try different path resolutions for development vs production
      const possiblePaths = [
        join(__dirname, '..', 'prompts', `${configName}.yaml`),
        join(process.resourcesPath || '', 'app.asar.unpacked', 'src', 'prompts', `${configName}.yaml`),
        join(process.cwd(), 'src', 'prompts', `${configName}.yaml`)
      ];
      
      let lastError: Error | null = null;
      
      for (const path of possiblePaths) {
        try {
          configPath = path;
          configContent = readFileSync(configPath, 'utf8');
          break; // Successfully read file
        } catch (error) {
          lastError = error as Error;
          continue; // Try next path
        }
      }
      
      if (!configContent!) {
        throw lastError || new Error(`No valid path found for ${configName}.yaml`);
      }
      
      const config = yaml.load(configContent) as PromptConfig;
      
      // Validate configuration
      this.validatePromptConfig(config, configName);
      
      this.loadedConfigs.set(configName, config);
      logger.info('Prompt configuration loaded', { 
        configName, 
        version: config.version,
        promptCount: Object.keys(config.prompts).length,
        loadedFrom: configPath!
      });
    } catch (error) {
      logger.error('Failed to load prompt configuration', { 
        configName, 
        error: error instanceof Error ? error.message : String(error),
        __dirname,
        cwd: process.cwd(),
        resourcesPath: process.resourcesPath,
        attemptedPaths: [
          join(__dirname, '..', 'prompts', `${configName}.yaml`),
          join(process.resourcesPath || 'no-resources', 'app.asar.unpacked', 'src', 'prompts', `${configName}.yaml`),
          join(process.cwd(), 'src', 'prompts', `${configName}.yaml`)
        ]
      });
      throw new Error(`Failed to load prompt config: ${configName}`);
    }
  }

  /**
   * Get a rendered prompt with variables substituted
   */
  async getPrompt(
    configName: string, 
    promptKey: string, 
    variables: PromptVariables = {}
  ): Promise<string> {
    await this.ensureInitialized();
    
    const cacheKey = `${configName}:${promptKey}:${JSON.stringify(variables)}`;
    
    // Check cache first
    if (this.promptCache.has(cacheKey)) {
      return this.promptCache.get(cacheKey)!;
    }

    const config = this.loadedConfigs.get(configName);
    if (!config) {
      throw new Error(`Prompt configuration not found: ${configName}`);
    }

    const promptTemplate = config.prompts[promptKey];
    if (!promptTemplate) {
      throw new Error(`Prompt not found: ${promptKey} in config ${configName}`);
    }

    // Render the template with variables
    const renderedPrompt = this.renderTemplate(promptTemplate.template, variables);
    
    // Cache the rendered prompt
    this.promptCache.set(cacheKey, renderedPrompt);
    
    logger.debug('Prompt rendered', { 
      configName, 
      promptKey, 
      variableCount: Object.keys(variables).length,
      promptLength: renderedPrompt.length 
    });

    return renderedPrompt;
  }

  /**
   * Get prompt settings for a specific prompt
   */
  getPromptSettings(configName: string, promptKey: string): PromptSettings | null {
    const config = this.loadedConfigs.get(configName);
    if (!config) {
      return null;
    }

    return config.settings[promptKey] || null;
  }

  /**
   * Get available prompt configurations
   */
  getAvailableConfigs(): string[] {
    return Array.from(this.loadedConfigs.keys());
  }

  /**
   * Get available prompts for a configuration
   */
  getAvailablePrompts(configName: string): string[] {
    const config = this.loadedConfigs.get(configName);
    return config ? Object.keys(config.prompts) : [];
  }

  /**
   * Get prompt metadata
   */
  getPromptMetadata(configName: string, promptKey: string): PromptTemplate | null {
    const config = this.loadedConfigs.get(configName);
    if (!config) {
      return null;
    }

    return config.prompts[promptKey] || null;
  }

  /**
   * Clear prompt cache
   */
  clearCache(): void {
    this.promptCache.clear();
    logger.info('Prompt cache cleared');
  }

  /**
   * Render a template with variables using simple handlebars-like syntax
   */
  private renderTemplate(template: string, variables: PromptVariables): string {
    let rendered = template;

    // Handle simple variable substitution {{variableName}}
    rendered = rendered.replace(/\{\{(\w+)\}\}/g, (match, variableName) => {
      return variables[variableName] || '';
    });

    // Handle array iteration {{#each arrayName}} ... {{/each}}
    rendered = rendered.replace(
      /\{\{#each (\w+)\}\}([\s\S]*?)\{\{\/each\}\}/g,
      (match, arrayName, itemTemplate) => {
        const array = variables[arrayName];
        if (!Array.isArray(array)) {
          return '';
        }

        return array.map(item => {
          let itemRendered = itemTemplate;
          
          // Handle object properties {{property}}
          if (typeof item === 'object' && item !== null) {
            Object.keys(item).forEach(key => {
              const regex = new RegExp(`\\{\\{${key}\\}\\}`, 'g');
              itemRendered = itemRendered.replace(regex, String(item[key] || ''));
            });
          } else {
            // Handle primitive values {{this}}
            itemRendered = itemRendered.replace(/\{\{this\}\}/g, String(item));
          }
          
          return itemRendered;
        }).join('');
      }
    );

    return rendered.trim();
  }

  /**
   * Validate prompt configuration structure
   */
  private validatePromptConfig(config: PromptConfig, configName: string): void {
    if (!config.version) {
      throw new Error(`Missing version in prompt config: ${configName}`);
    }

    if (!config.prompts || Object.keys(config.prompts).length === 0) {
      throw new Error(`No prompts defined in config: ${configName}`);
    }

    // Validate each prompt
    Object.entries(config.prompts).forEach(([key, prompt]) => {
      if (!prompt.name || !prompt.template) {
        throw new Error(`Invalid prompt "${key}" in config: ${configName}`);
      }
    });

    if (!config.settings) {
      logger.warn('No settings defined in prompt config', { configName });
    }
  }

  /**
   * Reload a specific prompt configuration
   */
  async reloadConfig(configName: string): Promise<void> {
    this.loadedConfigs.delete(configName);
    this.clearCache(); // Clear cache to ensure fresh renders
    await this.loadPromptConfig(configName);
  }

  /**
   * Get configuration for user customization
   */
  getCustomizationConfig(configName: string): any {
    const config = this.loadedConfigs.get(configName);
    return config?.customization || {};
  }

  /**
   * Save user customizations (for future implementation)
   */
  async saveCustomization(
    configName: string, 
    customizations: any
  ): Promise<void> {
    // TODO: Implement user customization persistence
    // This would save user-modified prompts to a separate user config file
    logger.info('Saving prompt customizations', { configName, customizations });
    throw new Error('Prompt customization saving not yet implemented');
  }
}

export default PromptManager;