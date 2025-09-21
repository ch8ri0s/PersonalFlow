// @ts-nocheck
import { logger } from '../utils/logger';
import type { Contact } from '../types/database';
import type { SettingsService } from '../types/services';
import { ServiceResult } from '../types/services';
import fs from 'fs';
import yaml from 'js-yaml';
import type {
  ContactEnrichmentConfig,
  CompanyTrackingConfig,
} from '../types/yaml-config';
import { TransformersService } from './TransformersService';
import { EnhancementResult, Relationship } from '../types/database';
import { OpikService } from './OpikService';
import {
  withApiErrorHandling,
  createErrorContext,
} from '../utils/errorHandling';
import { ErrorMigrationHelpers } from '../utils/modernErrorHandling';
import { getDeduplicationConfig } from '../config/deduplication.config';

// Define the response types to avoid any
interface OpenAIResponse {
  choices: Array<{ message: { content: string } }>;
  error?: { message: string };
}

interface AnthropicResponse {
  content: Array<{ text: string }>;
  error?: { message: string };
}

// Define a Note interface since it's not available in the types
interface Note {
  id: string;
  contact_id: string;
  content: string;
  created_at: string;
  updated_at: string;
}

/**
 * AIService handles AI operations with different providers
 */
export class AIService {
  private settingsService: SettingsService | null;
  private apiKeys: {
    openai: string | null;
    anthropic: string | null;
  };
  private modelMap: {
    openai: string;
    anthropic: string;
  };
  private contactEnrichmentConfig: ContactEnrichmentConfig | null = null;
  private companyTrackingConfig: CompanyTrackingConfig | null = null;
  private transformersService: TransformersService | null;
  private initialized = false;
  private opikService: OpikService | null = null;

  constructor(
    settingsService: SettingsService | null,
    transformersService: TransformersService | null,
    opikService?: OpikService | null
  ) {
    this.settingsService = settingsService;
    this.apiKeys = {
      openai: null,
      anthropic: null,
    };

    this.modelMap = {
      openai: 'gpt-4',
      anthropic: 'claude-3-haiku-20240307',
    };

    this.transformersService = transformersService || null;
    this.opikService = opikService || null;
  }

  /**
   * Initialize the AI service
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      // Load API keys from settings (if settingsService is available)
      let settings: any = {};
      if (this.settingsService) {
        settings = await this.settingsService.getAll();
      } else {
        logger.warn(
          'AIService initialized without settingsService - API keys will not be available'
        );
      }
      this.apiKeys = {
        openai: settings.openaiApiKey || null,
        anthropic: settings.anthropicApiKey || null,
      };

      // Load YAML configs
      this.contactEnrichmentConfig = this.loadContactEnrichmentConfig();
      this.companyTrackingConfig = this.loadCompanyTrackingConfig();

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

  /**
   * Check if the AI service is initialized
   */
  isInitialized(): boolean {
    return this.initialized;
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
   * @param contact - Contact data
   * @param purpose - Purpose of the outreach
   * @returns Generated template
   */
  async generateOutreachTemplate(
    contact: Contact,
    purpose: string
  ): Promise<string> {
    try {
      // Get AI model from settings (if available)
      let aiModel = 'local';
      if (this.settingsService) {
        const settings = await this.settingsService.getAll();
        aiModel = settings.aiModel || 'local';
      }

      // Generate prompt
      const prompt = this.createOutreachPrompt(contact, purpose);

      // Generate template based on model
      switch (aiModel) {
        case 'openai':
          return await this.generateWithOpenAI(prompt);
        case 'anthropic':
          return await this.generateWithAnthropic(prompt);
        case 'local':
        default:
          // For local models, return fallback
          return this.getFallbackTemplate(contact, purpose);
      }
    } catch (error) {
      logger.error('Error generating outreach template:', { error });
      return this.getFallbackTemplate(contact, purpose);
    }
  }

  /**
   * Summarize notes for a contact
   * @param contact - Contact data
   * @param notes - Notes to summarize
   * @returns Generated summary
   */
  async summarizeNotes(contact: Contact, notes: Note[]): Promise<string> {
    try {
      // Get AI model from settings (if available)
      let aiModel = 'local';
      if (this.settingsService) {
        const settings = await this.settingsService.getAll();
        aiModel = settings.aiModel || 'local';
      }

      // Generate prompt
      const prompt = this.createSummaryPrompt(contact, notes);

      // Generate summary based on model
      switch (aiModel) {
        case 'openai':
          return await this.generateWithOpenAI(prompt);
        case 'anthropic':
          return await this.generateWithAnthropic(prompt);
        case 'local':
        default:
          // For local models, return fallback
          return this.getFallbackSummary(contact, notes);
      }
    } catch (error) {
      logger.error('Error generating notes summary:', { error });
      return this.getFallbackSummary(contact, notes);
    }
  }

  /**
   * Create prompt for outreach template
   * @param contact - Contact data
   * @param purpose - Purpose of the outreach
   * @returns Formatted prompt
   */
  private createOutreachPrompt(contact: Contact, purpose: string): string {
    const contactName = `${contact.first_name || ''} ${
      contact.last_name || ''
    }`.trim();
    return `
      You are a professional email writer. 
      Generate a personalized outreach email template for the following person:
      
      Name: ${contactName}
      Company: ${contact.company || 'Not specified'}
      Job Title: ${contact.title || 'Not specified'}
      
      Purpose of outreach: ${purpose}
      
      The email should be concise, professional, and conversational. 
      Include a clear call to action and a professional signature.
      
      Format the output as a ready-to-use email template with Subject line and Body.
    `;
  }

  /**
   * Create prompt for notes summary
   * @param contact - Contact data
   * @param notes - Notes to summarize
   * @returns Formatted prompt
   */
  private createSummaryPrompt(contact: Contact, notes: Note[]): string {
    const contactName = `${contact.first_name || ''} ${
      contact.last_name || ''
    }`.trim();
    return `
      You are an assistant summarizing meeting notes.
      Provide a concise summary of the following notes for ${contactName} (${
        contact.title || 'No title'
      } at ${contact.company || 'Unknown company'}):
      
      ${notes
        .map(
          (note) =>
            `- ${note.content} (${new Date(note.created_at).toDateString()})`
        )
        .join('\n')}
      
      The summary should:
      1. Highlight key points discussed
      2. List any action items or follow-ups
      3. Identify important dates or deadlines mentioned
      4. Be concise and well-structured
    `;
  }

  /**
   * Generate text with OpenAI
   * @param prompt - Input prompt
   * @returns Generated text
   */
  private async generateWithOpenAI(prompt: string): Promise<string> {
    if (!this.apiKeys.openai) {
      const openaiKeyCheck = ErrorMigrationHelpers.validateCondition(
        false,
        'OpenAI API key not configured',
        { service: 'AIService', operation: 'generateTextWithOpenAI' }
      );
      if (openaiKeyCheck && 'error' in openaiKeyCheck) {
        throw new Error(openaiKeyCheck.error!);
      }
    }

    const result = await withApiErrorHandling(
      async () => {
        const response = await fetch(
          'https://api.openai.com/v1/chat/completions',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${this.apiKeys.openai}`,
            },
            body: JSON.stringify({
              model: this.modelMap.openai,
              messages: [
                { role: 'system', content: 'You are a helpful assistant.' },
                { role: 'user', content: prompt },
              ],
              temperature: 0.7,
              max_tokens: 1000,
            }),
          }
        );

        const data = (await response.json()) as OpenAIResponse;

        if (!response.ok) {
          const openaiErrorCheck = ErrorMigrationHelpers.validateCondition(
            response.ok,
            `OpenAI API error: ${data.error?.message || response.statusText}`,
            { service: 'AIService', operation: 'generateTextWithOpenAI' }
          );
          if (openaiErrorCheck && 'error' in openaiErrorCheck) {
            throw new Error(openaiErrorCheck.error!);
          }
        }

        return data.choices[0].message.content;
      },
      createErrorContext('generate text with OpenAI', 'AIService', {
        model: this.modelMap.openai,
        promptLength: prompt.length,
      }),
      'OpenAI API'
    );

    if (!result.success) {
      const resultCheck = ErrorMigrationHelpers.validateCondition(
        result.success,
        result.error || 'Failed to generate text with OpenAI',
        { service: 'AIService', operation: 'generateTextWithOpenAI' }
      );
      if (resultCheck && 'error' in resultCheck) {
        throw new Error(resultCheck.error!);
      }
    }

    return result.data || '';
  }

  /**
   * Generate text with Anthropic
   * @param prompt - Input prompt
   * @returns Generated text
   */
  private async generateWithAnthropic(prompt: string): Promise<string> {
    if (!this.apiKeys.anthropic) {
      const anthropicKeyCheck = ErrorMigrationHelpers.validateCondition(
        false,
        'Anthropic API key not configured',
        { service: 'AIService', operation: 'generateWithAnthropic' }
      );
      if (anthropicKeyCheck && 'error' in anthropicKeyCheck) {
        throw new Error(anthropicKeyCheck.error!);
      }
    }

    const result = await withApiErrorHandling(
      async () => {
        const response = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': this.apiKeys.anthropic!,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: this.modelMap.anthropic,
            messages: [{ role: 'user', content: prompt }],
            max_tokens: 1000,
          }),
        });

        const data = (await response.json()) as AnthropicResponse;

        if (!response.ok) {
          const anthropicErrorCheck = ErrorMigrationHelpers.validateCondition(
            response.ok,
            `Anthropic API error: ${data.error?.message || response.statusText}`,
            { service: 'AIService', operation: 'generateWithAnthropic' }
          );
          if (anthropicErrorCheck && 'error' in anthropicErrorCheck) {
            throw new Error(anthropicErrorCheck.error!);
          }
        }

        return data.content[0].text;
      },
      createErrorContext('generate text with Anthropic', 'AIService', {
        model: this.modelMap.anthropic,
        promptLength: prompt.length,
      }),
      'Anthropic API'
    );

    if (!result.success) {
      const anthropicResultCheck = ErrorMigrationHelpers.validateCondition(
        result.success,
        result.error || 'Failed to generate text with Anthropic',
        { service: 'AIService', operation: 'generateWithAnthropic' }
      );
      if (anthropicResultCheck && 'error' in anthropicResultCheck) {
        throw new Error(anthropicResultCheck.error!);
      }
    }

    return result.data || '';
  }

  /**
   * Get fallback template when AI generation fails
   * @param contact - Contact data
   * @param purpose - Purpose of the outreach
   * @returns Fallback template
   */
  private getFallbackTemplate(contact: Contact, purpose: string): string {
    const contactName = `${contact.first_name || ''} ${
      contact.last_name || ''
    }`.trim();

    const templates = {
      introduction: `Subject: Introduction - ${contactName}

Dear ${contactName},

I hope this email finds you well. My name is [Your Name] from [Your Company], and I recently came across your profile. I was impressed by your work at ${
        contact.company || 'your company'
      } as ${contact.title || 'a professional in your field'}.

I'd love to connect and explore potential synergies between our work. Would you be available for a brief 15-minute call next week to discuss?

Looking forward to your response.

Best regards,
[Your Name]
[Your Contact Information]`,

      followUp: `Subject: Following up - ${contactName}

Dear ${contactName},

I hope you've been well since our last communication. I'm following up regarding [previous discussion topic].

[Brief recap of previous interaction and reason for follow-up]

I'd appreciate your thoughts on this when you have a moment.

Best regards,
[Your Name]
[Your Contact Information]`,

      meeting: `Subject: Meeting Request - ${contactName}

Dear ${contactName},

I hope this email finds you well. I'm reaching out to schedule a meeting to discuss [topic of meeting].

Would you be available for a [duration] meeting on [suggest 2-3 date/time options]? We can use [platform] for the call.

Looking forward to our conversation.

Best regards,
[Your Name]
[Your Contact Information]`,

      proposal: `Subject: Proposal for ${
        contact.company || 'Your Consideration'
      }

Dear ${contactName},

I hope this email finds you well. I'm writing to present a proposal regarding [brief description].

[2-3 sentences summarizing the value proposition]

I've attached the full proposal for your review. I'd welcome the opportunity to discuss this further at your convenience.

Best regards,
[Your Name]
[Your Contact Information]`,
    };

    // Try to match purpose to a template
    let template = '';
    if (
      purpose.toLowerCase().includes('introduce') ||
      purpose.toLowerCase().includes('introduction')
    ) {
      template = templates.introduction;
    } else if (
      purpose.toLowerCase().includes('follow') ||
      purpose.toLowerCase().includes('followup')
    ) {
      template = templates.followUp;
    } else if (
      purpose.toLowerCase().includes('meet') ||
      purpose.toLowerCase().includes('appointment')
    ) {
      template = templates.meeting;
    } else if (
      purpose.toLowerCase().includes('proposal') ||
      purpose.toLowerCase().includes('offer')
    ) {
      template = templates.proposal;
    } else {
      // Default to introduction template
      template = templates.introduction;
    }

    logger.info('Using fallback template for contact:', { contactName });
    return template;
  }

  /**
   * Get fallback summary when AI generation fails
   * @param contact - Contact data
   * @param notes - Notes to summarize
   * @returns Fallback summary
   */
  private getFallbackSummary(contact: Contact, notes: Note[]): string {
    const contactName = `${contact.first_name || ''} ${
      contact.last_name || ''
    }`.trim();

    // Create a basic summary from the notes
    let summary = `## Summary of Notes for ${contactName}\n\n`;

    // Add a chronological list of notes
    if (notes && notes.length > 0) {
      summary += '### Chronological Notes:\n\n';

      notes.sort(
        (a, b) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );

      notes.forEach((note) => {
        const date = new Date(note.created_at).toLocaleDateString();
        summary += `* ${date}: ${note.content.substring(0, 100)}${
          note.content.length > 100 ? '...' : ''
        }\n`;
      });

      // Add a basic action items section
      summary += '\n### Possible Action Items:\n\n';
      summary += '* Review the full notes for specific action items\n';
      summary += '* Schedule follow-up if needed\n';

      // Add most recent note in full
      if (notes.length > 0) {
        const mostRecent = notes[notes.length - 1];
        summary += '\n### Most Recent Note in Full:\n\n';
        summary += mostRecent.content + '\n';
        summary += `(Recorded on ${new Date(
          mostRecent.created_at
        ).toLocaleDateString()})\n`;
      }
    } else {
      summary += 'No notes available for this contact.';
    }

    logger.info('Using fallback summary for contact:', { contactName });
    return summary;
  }

  /**
   * Load YAML config for contact enrichment
   */
  private loadContactEnrichmentConfig(): ContactEnrichmentConfig | null {
    try {
      const configPath = 'agent_configs/contact_enrichment.yaml';
      if (fs.existsSync(configPath)) {
        const file = fs.readFileSync(configPath, 'utf8');
        return yaml.load(file) as ContactEnrichmentConfig;
      }
    } catch (error) {
      logger.error('Failed to load contact enrichment YAML config', { error });
    }
    return null;
  }

  /**
   * Load YAML config for company tracking
   */
  private loadCompanyTrackingConfig(): CompanyTrackingConfig | null {
    try {
      const configPath = 'agent_configs/company_tracking.yaml';
      if (fs.existsSync(configPath)) {
        const file = fs.readFileSync(configPath, 'utf8');
        return yaml.load(file) as CompanyTrackingConfig;
      }
    } catch (error) {
      logger.error('Failed to load company tracking YAML config', { error });
    }
    return null;
  }

  /**
   * Enrich contact using agent and YAML config
   */
  async enrichContactWithAgent(contact: Contact): Promise<any> {
    try {
      if (!this.contactEnrichmentConfig) {
        this.contactEnrichmentConfig = this.loadContactEnrichmentConfig();
      }
      const config = this.contactEnrichmentConfig;
      const configCheck = ErrorMigrationHelpers.validateCondition(
        !!config,
        'Contact enrichment config not loaded',
        { service: 'AIService', operation: 'enrichContact' }
      );
      if (configCheck && 'error' in configCheck) {
        throw new Error(configCheck.error!);
      }

      // Build prompt from YAML template (placeholder logic)
      const prompt = config.prompt_template.replace(
        '{contact_info}',
        JSON.stringify(contact)
      );

      // Call LLM (use available provider)
      const result = await this.generateText(prompt, {});
      const resultText = result.text || '';
      // TODO: Parse and return structured enrichment result
      return { raw: resultText };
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
      if (!this.companyTrackingConfig) {
        this.companyTrackingConfig = this.loadCompanyTrackingConfig();
      }
      const config = this.companyTrackingConfig;
      const companyConfigCheck = ErrorMigrationHelpers.validateCondition(
        !!config,
        'Company tracking config not loaded',
        { service: 'AIService', operation: 'trackCompany' }
      );
      if (companyConfigCheck && 'error' in companyConfigCheck) {
        throw new Error(companyConfigCheck.error!);
      }

      // Extract domain from email (simple placeholder)
      const domain = email.split('@')[1] || email;
      const prompt = config.prompt_template.replace('{domain}', domain);

      // Call LLM (use available provider)
      const result = await this.generateText(prompt, {});
      const resultText = result.text || '';
      // TODO: Parse and return structured company tracking result
      return { raw: resultText };
    } catch (error) {
      logger.error('Error in trackCompanyByDomain', { error });
      return { error: error instanceof Error ? error.message : String(error) };
    }
  }

  async enhanceContact(contact: Contact): Promise<{
    contact: Contact;
    changes: EnhancementResult[];
    relationships: Relationship[];
    rawOutput: string;
  }> {
    try {
      if (!this.initialized) {
        const initCheck = ErrorMigrationHelpers.validateCondition(
          this.initialized,
          'AI service not initialized',
          { service: 'AIService', operation: 'generateText' }
        );
        if (initCheck && 'error' in initCheck) {
          throw new Error(initCheck.error!);
        }
      }

      // Prepare the prompt
      const prompt = this.buildEnhancementPrompt(contact);

      // Generate enhancement suggestions using traced generateResponse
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

      // Parse the output
      const { enhancedContact, changes, relationships } =
        this.parseEnhancementOutput(rawOutput, contact);

      return {
        contact: enhancedContact,
        changes,
        relationships,
        rawOutput,
      };
    } catch (error) {
      const err = error as Error;
      logger.error('Failed to enhance contact:', { message: err.message });
      throw error;
    }
  }

  private buildEnhancementPrompt(contact: Contact): string {
    // Build a prompt for the AI model to enhance the contact
    return `Analyze and enhance the following contact information:
Name: ${contact.first_name} ${contact.last_name}
Email: ${contact.email || 'N/A'}
Company: ${contact.company || 'N/A'}
Job Title: ${contact.job_title || 'N/A'}
Notes: ${contact.notes || 'N/A'}

Please suggest:
1. Additional professional details
2. Potential relationships or connections
3. Follow-up opportunities
4. Missing information to collect`;
  }

  private parseEnhancementOutput(
    output: string,
    originalContact: Contact
  ): {
    enhancedContact: Contact;
    changes: EnhancementResult[];
    relationships: Relationship[];
  } {
    // Parse the AI output and extract structured information
    // This is a placeholder implementation
    return {
      enhancedContact: originalContact,
      changes: [],
      relationships: [],
    };
  }

  /**
   * Set OpikService for observability
   */
  setOpikService(opikService: OpikService | null): void {
    this.opikService = opikService;
    logger.info('OpikService set for AI observability', {
      enabled: !!opikService,
    });
  }

  /**
   * Generate response with tracing
   */
  async generateResponse(
    prompt: string,
    options: any = {}
  ): Promise<ServiceResult<any>> {
    const startTime = Date.now();
    let traceId: string | null = null;

    try {
      // Create Opik trace if available
      if (this.opikService?.isEnabled()) {
        const traceResult = await this.opikService.createTrace(
          'ai-generate-response',
          { prompt, options },
          {
            feature: options.feature || 'general',
            temperature: options.temperature,
            maxTokens: options.maxTokens,
            useLocal: options.useLocal,
          },
          ['ai-service', 'generate-response']
        );
        if (traceResult.success) {
          traceId = traceResult.data;
        }
      }

      // Get AI model from settings or options (if available)
      let aiModel = 'local';
      if (this.settingsService) {
        const settings = await this.settingsService.getAll();
        aiModel = options.useLocal ? 'local' : settings.aiModel || 'local';
      } else {
        aiModel = options.useLocal ? 'local' : 'local';
      }
      const latencyStart = Date.now();

      let response: string;
      let tokenUsage = { input: 0, output: 0, total: 0 };
      let cost = 0;
      let provider = '';

      // Generate based on model
      switch (aiModel) {
        case 'openai':
          provider = 'openai';
          response = await this.generateWithOpenAI(prompt);
          break;
        case 'anthropic':
          provider = 'anthropic';
          response = await this.generateWithAnthropic(prompt);
          break;
        case 'local':
        default:
          provider = 'local';
          if (this.transformersService?.initialized) {
            // Ensure model is loaded before generating
            await this.transformersService.ensureModelLoaded();
            response = await this.transformersService.generateText(
              prompt,
              options
            );
          } else {
            response = this.getFallbackResponse(prompt);
          }
          break;
      }

      const latencyMs = Date.now() - latencyStart;

      // Log to Opik if available
      if (this.opikService?.isEnabled()) {
        await this.opikService.logLLMCall(aiModel, provider, prompt, response, {
          temperature: options.temperature,
          maxTokens: options.maxTokens,
          inputTokens: tokenUsage.input,
          outputTokens: tokenUsage.output,
          totalTokens: tokenUsage.total,
          cost,
          latencyMs,
          feature: options.feature,
          contactId: options.contactId,
        });

        // Complete trace
        if (traceId) {
          await this.opikService.completeTrace(
            traceId,
            { response },
            {
              latencyMs,
              provider,
              model: aiModel,
              success: true,
            }
          );
        }
      }

      return {
        success: true,
        data: {
          response,
          metadata: {
            model: aiModel,
            provider,
            latencyMs,
            tokenUsage,
            cost,
          },
        },
      };
    } catch (error) {
      const latencyMs = Date.now() - startTime;

      // Log error to Opik if available
      if (this.opikService?.isEnabled() && traceId) {
        await this.opikService.completeTrace(
          traceId,
          { error: error instanceof Error ? error.message : String(error) },
          {
            latencyMs,
            success: false,
            error: error instanceof Error ? error.message : String(error),
          }
        );
      }

      logger.error('Error generating AI response:', {
        error,
        prompt: prompt.substring(0, 100),
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'AI response generation failed',
      };
    }
  }

  private getFallbackResponse(_prompt: string): string {
    return `I apologize, but I'm unable to process your request at the moment. The AI service is not properly configured. Please check your AI settings and ensure you have valid API keys or local models configured.`;
  }

  /**
   * Generate text using AI - wrapper for backward compatibility
   */
  async generateText(
    _prompt: string,
    _options: any = {}
  ): Promise<{ text: string }> {
    try {
      const provider = this.settingsService
        ? (await this.settingsService.getSettings()).aiModel || 'openai'
        : 'local';

      let text: string;
      switch (provider) {
        case 'openai':
          text = await this.generateWithOpenAI(_prompt);
          break;
        case 'anthropic':
          text = await this.generateWithAnthropic(_prompt);
          break;
        default:
          text = await this.generateWithOpenAI(_prompt);
          break;
      }

      return { text };
    } catch (error) {
      logger.error('Error generating text:', { error });
      throw error;
    }
  }

  /**
   * Enrich contact - wrapper for backward compatibility
   */
  async enrichContact(contactData: any, _options: any = {}): Promise<any> {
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
    _options: any = {}
  ): Promise<{ summary: string }> {
    try {
      let summary: string;

      // If we have a contact and notes structure, use the specific method
      if (_options.contact && _options.notes) {
        summary = await this.summarizeNotes(_options.contact, _options.notes);
      } else {
        // Otherwise, use general text generation
        const _prompt = `Please provide a concise summary of the following content:\n\n${content}`;
        const result = await this.generateText(_prompt);
        summary = result.text;
      }

      return { summary };
    } catch (error) {
      logger.error('Error summarizing:', { error });
      throw error;
    }
  }

  /**
   * Check for duplicates using LLM for borderline cases
   * Used by ContactVectorDeduplicationService for 70-85% similarity matches
   */
  // eslint-disable-next-line complexity
  async checkForDuplicates(
    newContactData: any,
    potentialDuplicates: any[]
  ): Promise<any> {
    try {
      logger.info('AIService: Checking for duplicates with LLM', {
        newContact: `${newContactData.firstName} ${newContactData.lastName}`,
        candidatesCount: potentialDuplicates.length
      });

      // Build a prompt for the LLM to analyze potential duplicates
      const prompt = `You are a contact deduplication expert. Analyze if the new contact is a duplicate of any existing contacts.

New Contact:
- Name: ${newContactData.firstName || ''} ${newContactData.lastName || ''}
- Email: ${newContactData.emails?.map((e: any) => e.value).join(', ') || 'N/A'}
- Phone: ${newContactData.phones?.map((p: any) => p.value).join(', ') || 'N/A'}
- Company: ${newContactData.company || 'N/A'}
- Job Title: ${newContactData.jobTitle || 'N/A'}

Potential Duplicates:
${potentialDuplicates.map((contact, idx) => `
${idx + 1}. ${contact.first_name} ${contact.last_name}
   - Email: ${contact.email || 'N/A'}
   - Phone: ${contact.phone || 'N/A'}
   - Company: ${contact.company || 'N/A'}
`).join('')}

Consider typos, nicknames, and minor variations. Are any of these the same person?
If yes, identify which one(s) and explain why. If no, explain why they're different people.
Respond in JSON format: { "isDuplicate": boolean, "duplicateIndex": number or null, "confidence": 0-100, "reasoning": "explanation" }`;

      // Generate response with tracing
      const config = getDeduplicationConfig();
      const result = await this.generateResponse(prompt, {
        feature: 'contact-deduplication-llm',
        temperature: config.llm.deduplicationTemperature, // From config for consistent decisions
        maxTokens: config.llm.deduplicationMaxTokens
      });

      // Parse LLM response
      let llmDecision;
      try {
        // Extract JSON from the response (handle various formats)
        const jsonMatch = result.data.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          llmDecision = JSON.parse(jsonMatch[0]);
        } else {
          throw new Error('No JSON found in response');
        }
      } catch (parseError) {
        logger.warn('AIService: Failed to parse LLM response, treating as no duplicate', {
          error: parseError,
          response: result.data
        });
        llmDecision = {
          isDuplicate: false,
          confidence: 0,
          reasoning: 'Could not parse LLM response'
        };
      }

      // Convert to expected format
      const duplicateResult = {
        hasDuplicates: llmDecision.isDuplicate === true,
        confidence: llmDecision.confidence || 0,
        possibleDuplicates: [],
        reasoning: llmDecision.reasoning || 'LLM analysis completed'
      };

      // If duplicate found, add it to possibleDuplicates
      if (llmDecision.isDuplicate && llmDecision.duplicateIndex != null) {
        const dupIdx = llmDecision.duplicateIndex - 1; // Convert to 0-based index
        if (dupIdx >= 0 && dupIdx < potentialDuplicates.length) {
          const duplicate = potentialDuplicates[dupIdx];
          duplicateResult.possibleDuplicates = [{
            id: duplicate.id,
            name: `${duplicate.first_name || ''} ${duplicate.last_name || ''}`.trim(),
            email: duplicate.email || '',
            phone: duplicate.phone || '',
            company: duplicate.company || '',
            confidence: llmDecision.confidence,
            matchingFields: ['llm-verified']
          }];
        }
      }

      logger.info('AIService: LLM duplicate check completed', {
        hasDuplicates: duplicateResult.hasDuplicates,
        confidence: duplicateResult.confidence
      });

      return duplicateResult;
    } catch (error) {
      logger.error('AIService: Error checking duplicates with LLM', { error });
      // Return safe default - no duplicates found
      return {
        hasDuplicates: false,
        confidence: 0,
        possibleDuplicates: [],
        reasoning: 'Error occurred during LLM duplicate check'
      };
    }
     
  }
}

export default AIService;
