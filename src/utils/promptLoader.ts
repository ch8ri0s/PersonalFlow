// SPDX-License-Identifier: EUPL-1.2
/**
 * Prompt Loader Utility
 *
 * Loads and processes YAML prompt files for consistent AI prompting
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as yaml from 'js-yaml';
import { logger } from './logger';

// ESM-native __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface PromptTemplate {
  name: string;
  description: string;
  version: string;
  template: string;
}

interface PromptSettings {
  temperature: number;
  max_tokens: number;
  timeout_ms: number;
}

interface PromptConfig {
  version: string;
  description: string;
  prompts: { [key: string]: PromptTemplate };
  settings: { [key: string]: PromptSettings };
}

export class PromptLoader {
  private static promptsCache: { [filename: string]: PromptConfig } = {};

  /**
   * Load prompt configuration from YAML file
   */
  static async loadPrompts(filename: string): Promise<PromptConfig> {
    const cacheKey = filename;

    // Return cached version if available
    if (this.promptsCache[cacheKey]) {
      return this.promptsCache[cacheKey];
    }

    try {
      const promptsDir = path.join(__dirname, '..', 'prompts');
      const filePath = path.join(promptsDir, `${filename}.yaml`);

      if (!fs.existsSync(filePath)) {
        throw new Error(`Prompt file not found: ${filePath}`);
      }

      const fileContent = fs.readFileSync(filePath, 'utf8');
      const config = yaml.load(fileContent) as PromptConfig;

      // Cache the configuration
      this.promptsCache[cacheKey] = config;

      logger.debug(`Loaded prompt configuration from ${filename}.yaml`, {
        version: config.version,
        promptCount: Object.keys(config.prompts).length,
      });

      return config;
    } catch (error) {
      logger.error(
        `Failed to load prompt configuration from ${filename}.yaml:`,
        error as Record<string, any>
      );
      throw error;
    }
  }

  /**
   * Get a specific prompt template from YAML files.
   *
   * NOTE: A custom-prompts-from-database branch existed here but was dead from
   * both ends — the read called a non-existent method (`getSettings(category,
   * keys[])`) which threw at runtime and silently fell through to YAML, AND
   * the renderer writes `customPrompts` under a different key (`ai.customPrompts`)
   * than the read attempted. Removed during Epic A3b (typed-accessor migration)
   * after the typed `SettingsServiceFacade` surface confirmed `getSettings` was
   * never available. To restore database-backed custom prompts, wire reads via
   * `settingsService.getSetting('ai.customPrompts')` in a follow-up.
   */
  static async getPrompt(
    filename: string,
    promptName: string
  ): Promise<PromptTemplate> {
    const config = await this.loadPrompts(filename);

    if (!config.prompts[promptName]) {
      throw new Error(`Prompt '${promptName}' not found in ${filename}.yaml`);
    }

    return config.prompts[promptName];
  }

  /**
   * Get prompt settings for a specific prompt
   */
  static async getPromptSettings(
    filename: string,
    promptName: string
  ): Promise<PromptSettings> {
    const config = await this.loadPrompts(filename);

    if (!config.settings[promptName]) {
      // Return default settings if not found
      return {
        temperature: 0.3,
        max_tokens: 1000,
        timeout_ms: 15000,
      };
    }

    return config.settings[promptName];
  }

  /**
   * Render a prompt template with variables
   */
  static renderTemplate(
    template: string,
    variables: { [key: string]: any }
  ): string {
    let rendered = template;

    // Simple variable substitution with {{variable}} syntax
    for (const [key, value] of Object.entries(variables)) {
      const regex = new RegExp(`\\{\\{${key}\\}\\}`, 'g');
      rendered = rendered.replace(regex, String(value));
    }

    return rendered;
  }

  /**
   * Get a rendered prompt with variables substituted (uses database-backed prompts)
   */
  static async getRenderedPrompt(
    filename: string,
    promptName: string,
    variables: { [key: string]: any }
  ): Promise<string> {
    const prompt = await this.getPrompt(filename, promptName);
    return this.renderTemplate(prompt.template, variables);
  }

  /**
   * Clear the prompt cache (useful for development)
   */
  static clearCache(): void {
    this.promptsCache = {};
    logger.debug('Prompt cache cleared');
  }
}

export default PromptLoader;
