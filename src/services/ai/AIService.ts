/**
 * AI Service - Refactored with Decomposed Modules
 *
 * Main service orchestrator that uses the decomposed modules for
 * maintainability while preserving backward compatibility.
 */

import { logger } from '../../utils/logger';
import type { Contact } from '../../types/database';
import type { SettingsService } from '../../types/services';
import { ServiceResult } from '../../types/services';
import { TransformersService } from './TransformersService';
import { EnhancementResult, Relationship } from '../../types/database';
import { OpikService } from '../observability/OpikService';
import { getDeduplicationConfig } from '../../config/deduplication.config';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';

// Import decomposed modules
import {
  AIProvider,
  AIGenerationOptions,
  AIResponse,
  EmailTemplateRequest,
  SummaryRequest,
  Note,
  AIProviderClient,
  AIMetricsEvent,
} from './types';
import { AIProviderManager } from './AIProviderManager';
import { OpenAIClient } from './OpenAIClient';
import { AnthropicClient } from './AnthropicClient';
import { AIPromptBuilder } from './AIPromptBuilder';
import { AIResponseParser } from './AIResponseParser';
import { AIMetricsTracker } from './AIMetricsTracker';

/**
 * Local AI provider implementation using TransformersService
 */
class LocalAIProvider implements AIProviderClient {
  constructor(private transformersService: TransformersService | null) {}

  getProvider(): AIProvider {
    return AIProvider.LOCAL;
  }

  getModelName(): string {
    return 'local-transformers';
  }

  async validateConfiguration(): Promise<boolean> {
    return this.transformersService?.initialized || false;
  }

  async generate(
    prompt: string,
    options?: AIGenerationOptions
  ): Promise<ServiceResult<AIResponse>> {
    if (!this.transformersService?.initialized) {
      return ServiceResultBuilder.error('Local AI models not initialized');
    }

    try {
      await this.transformersService.ensureModelLoaded();
      const response = await this.transformersService.generateText(prompt, options);

      return ServiceResultBuilder.success({
        response,
        metadata: {
          model: 'local-transformers',
          provider: AIProvider.LOCAL,
          latencyMs: 0,
          tokenUsage: { input: 0, output: 0, total: 0 },
          cost: 0,
        },
      });
    } catch (error) {
      return ServiceResultBuilder.error(
        error instanceof Error ? error.message : 'Local generation failed'
      );
    }
  }
}

/**
 * AIService handles AI operations with different providers
 *
 * This refactored version uses decomposed modules for better maintainability
 * while preserving the same public API for backward compatibility.
 */
export class AIService {
  private settingsService: SettingsService | null;
  private transformersService: TransformersService | null;
  private opikService: OpikService | null = null;
  private initialized = false;

  // Decomposed modules
  private providerManager: AIProviderManager;
  private promptBuilder: AIPromptBuilder;
  private responseParser: AIResponseParser;
  private metricsTracker: AIMetricsTracker;

  constructor(
    settingsService: SettingsService | null,
    transformersService: TransformersService | null,
    opikService?: OpikService | null
  ) {
    this.settingsService = settingsService || null;
    this.transformersService = transformersService || null;
    this.opikService = opikService || null;

    // Initialize decomposed modules
    this.providerManager = new AIProviderManager();
    this.promptBuilder = new AIPromptBuilder();
    this.responseParser = new AIResponseParser();
    this.metricsTracker = new AIMetricsTracker(opikService);

    // Set settings service for provider manager if available
    if (settingsService) {
      this.providerManager.setSettingsService(settingsService);
    }
  }

  /**
   * Initialize the AI service
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      // Load settings and API keys
      let settings: any = {};
      if (this.settingsService) {
        settings = await this.settingsService.getAll();
      } else {
        logger.warn(
          'AIService initialized without settingsService - API keys will not be available'
        );
      }

      // Update provider manager with API keys
      this.providerManager.updateApiKeys({
        openai: settings.openaiApiKey || null,
        anthropic: settings.anthropicApiKey || null,
      });

      // Register provider clients
      this.providerManager.registerProvider(
        AIProvider.OPENAI,
        new OpenAIClient(settings.openaiApiKey || null)
      );
      this.providerManager.registerProvider(
        AIProvider.ANTHROPIC,
        new AnthropicClient(settings.anthropicApiKey || null)
      );
      this.providerManager.registerProvider(
        AIProvider.LOCAL,
        new LocalAIProvider(this.transformersService)
      );

      // Load YAML configurations
      await this.promptBuilder.loadConfigurations();

      this.initialized = true;
      logger.info('AI service initialized successfully');
    } catch (error) {
      const err = error as Error;
      logger.error('Failed to initialize AI service:', {
        message: err.message,
      });
      throw error;
    }
  }

  async shutdown(): Promise<void> {
    this.initialized = false;
    logger.info('AI service shut down');
  }

  async clearModelCache(): Promise<void> {
    try {
      await this.transformersService?.clearCache();
      logger.info('AI model cache cleared');
    } catch (error) {
      const err = error as Error;
      logger.error('Failed to clear model cache:', { message: err.message });
      throw error;
    }
  }

  /**
   * Get AI model loading status
   */
  getModelLoadingStatus(): Map<string, any> | null {
    return this.transformersService?.getLoadingStatus() || null;
  }

  /**
   * Get AI model cache information
   */
  getModelCacheInfo(): Array<{
    modelId: string;
    size: number;
    lastAccessed: Date;
  }> | null {
    return this.transformersService?.getCacheInfo() || null;
  }

  /**
   * Preload AI models in background
   */
  async preloadModels(modelIds: string[]): Promise<void> {
    try {
      await this.transformersService?.preloadModels(modelIds);
      logger.info(
        `Started preloading ${modelIds.length} AI models in background`
      );
    } catch (error) {
      const err = error as Error;
      logger.error('Failed to preload AI models:', { message: err.message });
      throw error;
    }
  }

  /**
   * Generate outreach template for a contact
   */
  async generateOutreachTemplate(
    contact: Contact,
    purpose: string
  ): Promise<string> {
    try {
      const prompt = this.promptBuilder.buildOutreachPrompt(contact, purpose);
      const result = await this.generateResponse(prompt, {
        feature: 'outreach-template',
        temperature: 0.7,
        maxTokens: 1000,
      });

      if (result.success && result.data) {
        return this.responseParser.parseEmailTemplate(result.data.response);
      }

      return this.promptBuilder.getFallbackTemplate({
        contact,
        purpose,
      } as EmailTemplateRequest);
    } catch (error) {
      logger.error('Error generating outreach template:', { error });
      return this.promptBuilder.getFallbackTemplate({
        contact,
        purpose,
      } as EmailTemplateRequest);
    }
  }

  /**
   * Summarize notes for a contact
   */
  async summarizeNotes(contact: Contact, notes: Note[]): Promise<string> {
    try {
      const prompt = this.promptBuilder.buildSummaryPrompt(contact, notes);
      const result = await this.generateResponse(prompt, {
        feature: 'notes-summary',
        temperature: 0.5,
        maxTokens: 800,
      });

      if (result.success && result.data) {
        return this.responseParser.parseSummary(result.data.response);
      }

      return this.promptBuilder.getFallbackSummary({
        contact,
        notes,
      } as SummaryRequest);
    } catch (error) {
      logger.error('Error generating notes summary:', { error });
      return this.promptBuilder.getFallbackSummary({
        contact,
        notes,
      } as SummaryRequest);
    }
  }

  /**
   * Enrich contact using agent and YAML config
   */
  async enrichContactWithAgent(contact: Contact): Promise<any> {
    try {
      const prompt = this.promptBuilder.buildEnrichmentPromptWithConfig(contact);
      const result = await this.generateResponse(prompt, {
        feature: 'contact-enrichment-agent',
      });

      if (result.success && result.data) {
        return { raw: result.data.response };
      }

      return { error: 'Failed to enrich contact' };
    } catch (error) {
      logger.error('Error in enrichContactWithAgent', { error });
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * Track company by domain using agent and YAML config
   */
  async trackCompanyByDomain(email: string): Promise<any> {
    try {
      const prompt = this.promptBuilder.buildCompanyTrackingPrompt(email);
      const result = await this.generateResponse(prompt, {
        feature: 'company-tracking',
      });

      if (result.success && result.data) {
        return { raw: result.data.response };
      }

      return { error: 'Failed to track company' };
    } catch (error) {
      logger.error('Error in trackCompanyByDomain', { error });
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * Enhance contact information
   */
  async enhanceContact(contact: Contact): Promise<{
    contact: Contact;
    changes: EnhancementResult[];
    relationships: Relationship[];
    rawOutput: string;
  }> {
    try {
      if (!this.initialized) {
        throw new Error('AI service not initialized');
      }

      const prompt = this.promptBuilder.buildEnhancementPrompt(contact);
      const config = getDeduplicationConfig();

      const response = await this.generateResponse(prompt, {
        temperature: config.llm.defaultTemperature,
        maxTokens: config.llm.defaultMaxTokens,
        useLocal: true,
        metadata: {
          contactId: contact.id,
          contactEmail: contact.email,
          feature: 'contact_enhancement',
          operation: 'enhance_contact',
          hasCompany: !!contact.company,
          hasJobTitle: !!contact.job_title,
        },
        tags: ['contact-enhancement', 'ai-analysis', 'data-enrichment'],
      });

      const rawOutput = response.success ? response.data?.response || '' : '';
      const parsed = this.responseParser.parseEnhancementOutput(rawOutput, contact);

      return {
        contact: parsed.enhancedContact,
        changes: parsed.changes,
        relationships: parsed.relationships,
        rawOutput,
      };
    } catch (error) {
      const err = error as Error;
      logger.error('Failed to enhance contact:', { message: err.message });
      throw error;
    }
  }

  /**
   * Set OpikService for observability
   */
  setOpikService(opikService: OpikService | null): void {
    this.opikService = opikService;
    this.metricsTracker.setOpikService(opikService);
    logger.info('OpikService set for AI observability', {
      enabled: !!opikService,
    });
  }

  /**
   * Generate response with tracing
   */
  async generateResponse(
    prompt: string,
    options: AIGenerationOptions = {}
  ): Promise<ServiceResult<AIResponse>> {
    const startTime = Date.now();
    let traceId: string | null = null;

    try {
      // Create trace if metrics tracking enabled
      traceId = await this.metricsTracker.createTracedGeneration(
        options.feature || 'general',
        prompt,
        options.metadata
      );

      // Route to appropriate provider
      const result = await this.providerManager.routeGeneration(prompt, options);

      if (result.success && result.data) {
        // Track metrics
        const metricsEvent: AIMetricsEvent = {
          provider: result.data.metadata.provider,
          model: result.data.metadata.model,
          feature: options.feature || 'general',
          latencyMs: Date.now() - startTime,
          tokenUsage: result.data.metadata.tokenUsage,
          cost: result.data.metadata.cost,
          success: true,
          metadata: options.metadata,
        };

        await this.metricsTracker.trackGeneration(metricsEvent);

        // Complete trace
        if (traceId) {
          await this.metricsTracker.completeTracedGeneration(
            traceId,
            result.data.response,
            metricsEvent
          );
        }
      }

      return result;
    } catch (error) {
      const latencyMs = Date.now() - startTime;

      // Track failure metrics
      const metricsEvent: AIMetricsEvent = {
        provider: options.provider || AIProvider.LOCAL,
        model: 'unknown',
        feature: options.feature || 'general',
        latencyMs,
        tokenUsage: { input: 0, output: 0, total: 0 },
        cost: 0,
        success: false,
        error: error instanceof Error ? error.message : String(error),
        metadata: options.metadata,
      };

      await this.metricsTracker.trackGeneration(metricsEvent);

      logger.error('Error generating AI response:', {
        error,
        prompt: prompt.substring(0, 100),
      });

      return ServiceResultBuilder.error(
        error instanceof Error
          ? error.message
          : 'AI response generation failed'
      );
    }
  }

  /**
   * Check for duplicates using LLM for borderline cases
   */
  async checkForDuplicates(
    newContactData: any,
    potentialDuplicates: any[]
  ): Promise<any> {
    try {
      logger.info('AIService: Checking for duplicates with LLM', {
        newContact: `${newContactData.firstName} ${newContactData.lastName}`,
        candidatesCount: potentialDuplicates.length
      });

      const prompt = this.promptBuilder.buildDuplicateCheckPrompt(
        newContactData,
        potentialDuplicates
      );

      const config = getDeduplicationConfig();
      const result = await this.generateResponse(prompt, {
        feature: 'contact-deduplication-llm',
        temperature: config.llm.deduplicationTemperature,
        maxTokens: config.llm.deduplicationMaxTokens
      });

      if (result.success && result.data) {
        return this.responseParser.parseDuplicateCheckResponse(
          result.data.response,
          potentialDuplicates
        );
      }

      return {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: 'Failed to check duplicates'
      };
    } catch (error) {
      logger.error('AIService: Error checking duplicates with LLM', { error });
      return {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: 'Error occurred during LLM duplicate check'
      };
    }
  }

  // ==========================================
  // Backward Compatibility Methods
  // ==========================================

  /**
   * Generate text using AI - wrapper for backward compatibility
   */
  async generateText(
    prompt: string,
    options: any = {}
  ): Promise<{ text: string }> {
    try {
      const result = await this.generateResponse(prompt, options);
      if (result.success && result.data) {
        return { text: result.data.response };
      }
      throw new Error(result.error || 'Generation failed');
    } catch (error) {
      logger.error('Error generating text:', { error });
      throw error;
    }
  }

  /**
   * Enrich contact - wrapper for backward compatibility
   */
  async enrichContact(contactData: any, options: any = {}): Promise<any> {
    try {
      return await this.enhanceContact(contactData);
    } catch (error) {
      logger.error('Error enriching contact:', { error });
      throw error;
    }
  }

  /**
   * Generate email template - wrapper for backward compatibility
   */
  async generateEmailTemplate(
    templateRequest: any
  ): Promise<{ template: string }> {
    try {
      const { contact, purpose } = templateRequest;
      const template = await this.generateOutreachTemplate(
        contact,
        purpose || 'general outreach'
      );
      return { template };
    } catch (error) {
      logger.error('Error generating email template:', { error });
      throw error;
    }
  }

  /**
   * Summarize - wrapper for backward compatibility
   */
  async summarize(
    content: string,
    options: any = {}
  ): Promise<{ summary: string }> {
    try {
      let summary: string;

      if (options.contact && options.notes) {
        summary = await this.summarizeNotes(options.contact, options.notes);
      } else {
        const prompt = `Please provide a concise summary of the following content:\n\n${content}`;
        const result = await this.generateText(prompt);
        summary = result.text;
      }

      return { summary };
    } catch (error) {
      logger.error('Error summarizing:', { error });
      throw error;
    }
  }

  /**
   * Get provider health status (new method)
   */
  getProviderHealth(): Record<string, any> {
    return this.providerManager.getProviderHealth();
  }

  /**
   * Get metrics summary (new method)
   */
  getMetricsSummary(): Record<string, any> {
    return this.metricsTracker.getMetricsSummary();
  }
}

export default AIService;