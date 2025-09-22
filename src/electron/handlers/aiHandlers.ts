/**
 * AI-related IPC handlers
 * Handles all IPC requests related to AI services, including outreach templates,
 * note summarization, and local AI models using HandlerFactory pattern
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';
import { getServices } from '../serviceManager';
import { withAIRequestsRateLimit } from './middlewares/sharedMiddlewares';
import { z } from 'zod';
import {
  AI_EVENTS,
  GenTextInputSchema,
  SummarizeInputSchema,
  EnrichContactInputSchema,
  // EmailTemplateInputSchema, // Currently unused - commented for future use
} from '../../contracts/ai';
import { safeExecute } from '../../utils/modernErrorHandling';

// Import AI-specific utilities
import {
  validateAIPrompt,
  validateAIOptions,
  validateContactData,
  validateTemplateRequest,
} from './utils/AIValidation';
import {
  processTextGenerationPrompt,
  processSummarizationContent,
  processTemplateContext,
  logAIOperation,
  logAIOperationComplete,
} from './utils/AIPromptUtils';
import {
  executeAIOperation,
  createAIRateLimitConfig,
  validateAIPrerequisites,
} from './utils/AIErrorHandling';
import { rateLimiterManager } from '../../utils/rateLimiter';

// Tuple schemas to match handler arg lists, using contracts
const genTextTupleSchema = z.tuple([
  GenTextInputSchema.shape.prompt,
  GenTextInputSchema.shape.options.optional(),
]);
const summarizeTupleSchema = z.tuple([
  SummarizeInputSchema.shape.text,
  SummarizeInputSchema.shape.options.optional(),
]);
const enrichContactTupleSchema = z.tuple([
  EnrichContactInputSchema.shape.contact,
  EnrichContactInputSchema.shape.options.optional(),
]);
// Email template schema temporarily disabled due to validation complexity
// const emailTemplateTupleSchema = z.tuple([
//   EmailTemplateInputSchema.shape.context,
// ]);

// Initialize rate limiters if not already done
if (!rateLimiterManager.getAllStats()['ai_requests']) {
  rateLimiterManager.initializePredefinedLimiters();
}

/**
 * Register AI text generation handlers
 */
function registerTextGenerationHandlers(ipcMain: IpcMain): string[] {
  const events: string[] = [];

  events.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      AI_EVENTS.genText,
      withAIRequestsRateLimit(
        async (prompt: string, options: any = {}): Promise<ServiceResult<any>> => {
          return safeExecute(
            async () => {
              // Validate inputs using AI validation utilities
              const promptValidation = validateAIPrompt(prompt);
              if (!promptValidation.isValid) {
                throw new Error(`Prompt validation failed: ${promptValidation.errors.join('; ')}`);
              }

              const optionsValidation = validateAIOptions(options);
              if (!optionsValidation.isValid) {
                throw new Error(`Options validation failed: ${optionsValidation.errors.join('; ')}`);
              }

              const services = getServices();

              // Validate AI service prerequisites
              const prerequisiteError = validateAIPrerequisites(services.aiService, {
                operation: 'generateText',
                service: 'AIHandlers',
                prompt,
                options,
              });
              if (prerequisiteError) {
                throw new Error(prerequisiteError.error || 'Service unavailable');
              }

              // Process prompt and log operation
              const processedPrompt = processTextGenerationPrompt(prompt, {
                operation: 'generateText',
              });
              
              logAIOperation('text generation', processedPrompt, optionsValidation.sanitizedOptions);

              const sanitizedPrompt = typeof promptValidation.sanitizedValue === 'string'
                ? promptValidation.sanitizedValue
                : prompt;

              const result = await services.aiService!.generateText(
                sanitizedPrompt,
                optionsValidation.sanitizedOptions
              );

              logAIOperationComplete('text generation', processedPrompt, result);

              return { success: true, data: result };
            },
            { service: 'AIHandlers', operation: 'generateText' }
          );
        }
      ),
      {
        context: 'AI Handler',
        operation: 'Generate Text',
        requiredParams: ['prompt'],
        schema: genTextTupleSchema,
      }
    )
  );

  return events;
}

/**
 * Register AI summarization handlers
 */
function registerSummarizationHandlers(ipcMain: IpcMain): string[] {
  const events: string[] = [];

  events.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      AI_EVENTS.summarize,
      async (content: string, options: any = {}): Promise<ServiceResult<any>> => {
        const rateLimitConfig = createAIRateLimitConfig('summarize');
        
        return executeAIOperation(
          async () => {
            // Validate content using AI validation utilities
            const contentValidation = validateAIPrompt(content, { 
              maxPromptLength: 10000 // Allow longer content for summarization
            });
            if (!contentValidation.isValid) {
              throw new Error(`Content validation failed: ${contentValidation.errors.join('; ')}`);
            }

            const optionsValidation = validateAIOptions(options);
            if (!optionsValidation.isValid) {
              throw new Error(`Options validation failed: ${optionsValidation.errors.join('; ')}`);
            }

            const services = getServices();

            // Process content and log operation
            const processedContent = processSummarizationContent(content, {
              operation: 'summarize',
            });

            logAIOperation('summarization', processedContent, optionsValidation.sanitizedOptions);

            const sanitizedContent = typeof contentValidation.sanitizedValue === 'string'
              ? contentValidation.sanitizedValue
              : content;

            const result = await services.aiService!.summarize(
              sanitizedContent,
              optionsValidation.sanitizedOptions
            );

            logAIOperationComplete('summarization', processedContent, result);

            return result;
          },
          {
            operation: 'summarize',
            service: 'AIHandlers',
            prompt: content,
            options,
          },
          rateLimitConfig
        );
      },
      {
        context: 'AI Handler',
        operation: 'Summarize Content',
        requiredParams: ['content'],
        schema: summarizeTupleSchema,
      }
    )
  );

  return events;
}

/**
 * Register AI contact enrichment handlers
 */
function registerContactEnrichmentHandlers(ipcMain: IpcMain): string[] {
  const events: string[] = [];

  events.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      AI_EVENTS.enrichContact,
      withAIRequestsRateLimit(
        async (contactData: any, options: any = {}): Promise<ServiceResult<any>> => {
          return safeExecute(
            async () => {
              // Validate inputs using AI validation utilities
              const contactValidation = validateContactData(contactData);
              if (!contactValidation.isValid) {
                throw new Error(`Contact validation failed: ${contactValidation.errors.join('; ')}`);
              }

              const optionsValidation = validateAIOptions(options);
              if (!optionsValidation.isValid) {
                throw new Error(`Options validation failed: ${optionsValidation.errors.join('; ')}`);
              }

              const services = getServices();

              // Validate AI service prerequisites
              const prerequisiteError = validateAIPrerequisites(services.aiService, {
                operation: 'enrichContact',
                service: 'AIHandlers',
                options,
              });
              if (prerequisiteError) {
                throw new Error(prerequisiteError.error || 'Service unavailable');
              }

              logger.info('AI contact enrichment request:', {
                contact: { id: contactData.id, hasData: !!contactData },
                options: optionsValidation.sanitizedOptions,
              });

              const result = await services.aiService!.enrichContact(
                contactData,
                optionsValidation.sanitizedOptions
              );

              logger.info('AI contact enrichment completed:', {
                success: true,
                contactId: contactData.id,
                hasEnrichmentData: !!(result as any)?.enrichedData,
              });

              return { success: true, data: result };
            },
            { service: 'AIHandlers', operation: 'enrichContact' }
          );
        }
      ),
      {
        context: 'AI Handler',
        operation: 'Enrich Contact',
        requiredParams: ['contactData'],
        schema: enrichContactTupleSchema,
      }
    )
  );

  return events;
}

/**
 * Register AI template generation handlers
 */
function registerTemplateHandlers(ipcMain: IpcMain): string[] {
  const events: string[] = [];

  events.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      AI_EVENTS.emailTemplate,
      async (context: any): Promise<ServiceResult<any>> => {
        const rateLimitConfig = createAIRateLimitConfig('generateEmailTemplate');

        return executeAIOperation(
          async () => {
            // Validate template request using AI validation utilities
            const requestValidation = validateTemplateRequest(context);
            if (!requestValidation.isValid) {
              throw new Error(`Template request validation failed: ${requestValidation.errors.join('; ')}`);
            }

            const services = getServices();

            // Process template context and log operation
            const { processedRequest, sanitizedForLog } = processTemplateContext(
              requestValidation.sanitizedValue,
              { operation: 'generateEmailTemplate' }
            );

            logger.info('AI email template generation request:', {
              request: sanitizedForLog,
            });

            const result = await services.aiService!.generateEmailTemplate(processedRequest);

            logger.info('AI email template generation completed:', {
              success: true,
              hasTemplate: !!result?.template,
              templateLength: result?.template?.length || 0,
            });

            return result;
          },
          {
            operation: 'generateEmailTemplate',
            service: 'AIHandlers',
            options: context,
          },
          rateLimitConfig
        );
      },
      {
        context: 'AI Handler',
        operation: 'Generate Email Template',
        requiredParams: [],
        // TODO: Fix schema validation for email templates
        // schema: emailTemplateTupleSchema,
      }
    )
  );

  return events;
}

/**
 * Register AI model management and utility handlers
 */
function registerModelManagementHandlers(ipcMain: IpcMain): string[] {
  const events: string[] = [];

  events.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'ai:getRateLimitStats',
      async (): Promise<ServiceResult<any>> => {
        return safeExecute(
          async () => {
            const stats = rateLimiterManager.getAllStats();
            const aiStats = {
              ai_requests: stats['ai_requests'] || null,
              linkedin_enrichment: stats['linkedin_enrichment'] || null,
              search_operations: stats['search_operations'] || null,
            };

            logger.debug('AI rate limit statistics requested:', aiStats);

            return { success: true, data: aiStats };
          },
          { service: 'AIHandlers', operation: 'getRateLimitStats' }
        );
      },
      {
        context: 'AI Handler',
        operation: 'Get Rate Limit Stats',
      }
    )
  );

  return events;
}

/**
 * Main registration function that orchestrates all AI handler registrations
 */
export function registerAIHandlers(ipcMain: IpcMain): string[] {
  const registeredEvents: string[] = [];

  // Register each category of handlers
  registeredEvents.push(...registerTextGenerationHandlers(ipcMain));
  registeredEvents.push(...registerSummarizationHandlers(ipcMain));
  registeredEvents.push(...registerContactEnrichmentHandlers(ipcMain));
  registeredEvents.push(...registerTemplateHandlers(ipcMain));
  registeredEvents.push(...registerModelManagementHandlers(ipcMain));

  logger.info('AI handlers registered successfully:', {
    handlersCount: registeredEvents.length,
    handlers: registeredEvents,
  });

  return registeredEvents;
}
