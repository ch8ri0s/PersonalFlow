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
import {
  rateLimiterManager,
  createRateLimitMiddleware,
} from '../../utils/rateLimiter';
import { sanitizeForLog } from '../../utils/piiSanitizer';
import { ValidationResult, validateTextField } from '../../utils/validation';
import {
  ErrorMigrationHelpers,
  safeExecute,
} from '../../utils/modernErrorHandling';
// Note: sanitizeContactForLog function should be implemented in utils when needed

// Initialize rate limiters if not already done
if (!rateLimiterManager.getAllStats()['ai_requests']) {
  rateLimiterManager.initializePredefinedLimiters();
}

// Rate limiting middleware for AI operations
const _aiRequestsRateLimit = createRateLimitMiddleware('ai_requests');

/**
 * Enhanced AI prompt validation with modern error handling
 */
function validateAIPrompt(
  prompt: string,
  maxLength: number = 2000
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // Use ErrorMigrationHelpers for parameter validation
  const promptCheck = ErrorMigrationHelpers.requireParam(prompt, 'AI prompt', {
    service: 'AIHandlers',
    operation: 'validateAIPrompt',
  });
  if (typeof promptCheck === 'object' && 'error' in promptCheck) {
    return {
      isValid: false,
      errors: [promptCheck.error!],
      warnings: [],
    };
  }

  const trimmedPrompt = prompt.trim();

  // Length validation using ErrorMigrationHelpers
  const lengthValidation = ErrorMigrationHelpers.validateCondition(
    trimmedPrompt.length > 0 && trimmedPrompt.length <= maxLength,
    trimmedPrompt.length === 0
      ? 'AI prompt cannot be empty'
      : `AI prompt too long (max ${maxLength} characters)`,
    { service: 'AIHandlers', operation: 'validateAIPrompt' }
  );
  if (lengthValidation && 'error' in lengthValidation) {
    errors.push(lengthValidation.error!);
  }

  // Basic text field validation for XSS protection
  const textValidation = validateTextField(trimmedPrompt, 'AI prompt', {
    required: true,
    maxLength: maxLength,
    sanitize: true,
  });

  errors.push(...textValidation.errors);
  warnings.push(...textValidation.warnings);

  // Additional AI-specific validation
  if (trimmedPrompt.length < 10) {
    warnings.push('AI prompt is very short, response quality may be limited');
  }

  // Check for potentially sensitive information
  const sensitivePatterns = [
    /password/i,
    /api[_\s]?key/i,
    /secret/i,
    /token/i,
    /private[_\s]?key/i,
    /credit[_\s]?card/i,
    /ssn|social[_\s]?security/i,
  ];

  for (const pattern of sensitivePatterns) {
    if (pattern.test(trimmedPrompt)) {
      warnings.push('Prompt may contain sensitive information');
      break;
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue: textValidation.sanitizedValue || trimmedPrompt,
  };
}

/**
 * Enhanced AI request options validation with modern error handling
 */
function validateAIOptions(options: any): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!options || typeof options !== 'object') {
    return {
      isValid: true,
      errors: [],
      warnings: [],
      sanitizedValue: {}, // Default empty options
    };
  }

  const sanitizedOptions: any = {};

  // Validate temperature if provided using ErrorMigrationHelpers
  if ('temperature' in options) {
    const tempValidation = ErrorMigrationHelpers.validateCondition(
      typeof options.temperature === 'number' &&
        options.temperature >= 0 &&
        options.temperature <= 2,
      'Temperature must be a number between 0 and 2',
      { service: 'AIHandlers', operation: 'validateAIOptions' }
    );
    if (tempValidation && 'error' in tempValidation) {
      errors.push(tempValidation.error!);
    } else {
      sanitizedOptions.temperature = options.temperature;
    }
  }

  // Validate max_tokens if provided using ErrorMigrationHelpers
  if ('max_tokens' in options) {
    const tokensValidation = ErrorMigrationHelpers.validateCondition(
      typeof options.max_tokens === 'number' &&
        options.max_tokens >= 1 &&
        options.max_tokens <= 8000,
      'Max tokens must be a number between 1 and 8000',
      { service: 'AIHandlers', operation: 'validateAIOptions' }
    );
    if (tokensValidation && 'error' in tokensValidation) {
      errors.push(tokensValidation.error!);
    } else {
      sanitizedOptions.max_tokens = options.max_tokens;
    }
  }

  // Validate model if provided using ErrorMigrationHelpers
  if ('model' in options) {
    const allowedModels = [
      'gpt-3.5-turbo',
      'gpt-4',
      'gpt-4-turbo',
      'claude-3-sonnet',
      'claude-3-haiku',
      'mistral-7b',
      'local-ai',
    ];

    const modelValidation = ErrorMigrationHelpers.validateCondition(
      typeof options.model === 'string' &&
        allowedModels.includes(options.model),
      `Model must be one of: ${allowedModels.join(', ')}`,
      { service: 'AIHandlers', operation: 'validateAIOptions' }
    );
    if (modelValidation && 'error' in modelValidation) {
      errors.push(modelValidation.error!);
    } else {
      sanitizedOptions.model = options.model;
    }
  }

  // Validate stream if provided using ErrorMigrationHelpers
  if ('stream' in options) {
    const streamValidation = ErrorMigrationHelpers.validateCondition(
      typeof options.stream === 'boolean',
      'Stream option must be a boolean',
      { service: 'AIHandlers', operation: 'validateAIOptions' }
    );
    if (streamValidation && 'error' in streamValidation) {
      errors.push(streamValidation.error!);
    } else {
      sanitizedOptions.stream = options.stream;
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue: sanitizedOptions,
  };
}

export function registerAIHandlers(ipcMain: IpcMain): string[] {
  const registeredEvents: string[] = [];

  // Enhanced AI text generation with rate limiting and modern error handling
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'ai:generateText',
      async (
        prompt: string,
        options: any = {}
      ): Promise<ServiceResult<any>> => {
        return safeExecute(
          async () => {
            // Apply rate limiting for AI requests
            const rateLimitResult = rateLimiterManager.checkLimit(
              'ai_requests',
              { userId: 'default' }
            );

            const rateLimitValidation = ErrorMigrationHelpers.validateCondition(
              rateLimitResult.allowed,
              `AI request rate limit exceeded. Please wait ${rateLimitResult.retryAfter || 60} seconds before making another request.`,
              { service: 'AIHandlers', operation: 'generateText' }
            );
            if (rateLimitValidation && 'error' in rateLimitValidation) {
              logger.warn('AI request rate limit exceeded:', {
                remainingRequests: rateLimitResult.remainingRequests,
                resetTime: rateLimitResult.resetTime,
                retryAfter: rateLimitResult.retryAfter,
              });
              rateLimiterManager.recordResult(
                'ai_requests',
                { userId: 'default' },
                false
              );
              throw new Error(rateLimitValidation.error!);
            }

            // Validate prompt
            const promptValidation = validateAIPrompt(prompt);
            if (!promptValidation.isValid) {
              rateLimiterManager.recordResult(
                'ai_requests',
                { userId: 'default' },
                false
              );
              throw new Error(
                `Prompt validation failed: ${promptValidation.errors.join('; ')}`
              );
            }

            // Validate options
            const optionsValidation = validateAIOptions(options);
            if (!optionsValidation.isValid) {
              rateLimiterManager.recordResult(
                'ai_requests',
                { userId: 'default' },
                false
              );
              throw new Error(
                `Options validation failed: ${optionsValidation.errors.join('; ')}`
              );
            }

            const services = getServices();

            // Validate AI service availability using ErrorMigrationHelpers
            const serviceCheck = ErrorMigrationHelpers.requireService(
              services.aiService,
              'AIService',
              { service: 'AIHandlers', operation: 'generateText' }
            );
            if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
              rateLimiterManager.recordResult(
                'ai_requests',
                { userId: 'default' },
                false
              );
              throw new Error(serviceCheck.error!);
            }

            const result = await services.aiService!.generateText(
              promptValidation.sanitizedValue || prompt,
              optionsValidation.sanitizedValue
            );

            // Record successful rate limit usage
            rateLimiterManager.recordResult(
              'ai_requests',
              { userId: 'default' },
              true
            );

            logger.info('AI text generation completed:', {
              success: true,
              prompt: promptValidation.sanitizedValue || prompt,
              responseLength: result?.text?.length || 0,
            });

            return { success: true, data: result };
          },
          {
            service: 'AIHandlers',
            operation: 'generateText',
          }
        );
      },
      {
        context: 'AI Handler',
        operation: 'Generate Text',
        requiredParams: ['prompt'],
      }
    )
  );

  // Enhanced AI contact enrichment with rate limiting and modern error handling
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'ai:enrichContact',
      async (
        contactData: any,
        options: any = {}
      ): Promise<ServiceResult<any>> => {
        return safeExecute(
          async () => {
            // Apply rate limiting for AI requests
            const rateLimitResult = rateLimiterManager.checkLimit(
              'ai_requests',
              { userId: 'default' }
            );

            const rateLimitValidation = ErrorMigrationHelpers.validateCondition(
              rateLimitResult.allowed,
              `AI enrichment rate limit exceeded. Please wait ${rateLimitResult.retryAfter || 60} seconds.`,
              { service: 'AIHandlers', operation: 'enrichContact' }
            );
            if (rateLimitValidation && 'error' in rateLimitValidation) {
              rateLimiterManager.recordResult(
                'ai_requests',
                { userId: 'default' },
                false
              );
              throw new Error(rateLimitValidation.error!);
            }

            // Validate contact data using ErrorMigrationHelpers
            const contactValidation = ErrorMigrationHelpers.validateCondition(
              contactData && typeof contactData === 'object',
              'Contact data is required for AI enrichment',
              { service: 'AIHandlers', operation: 'enrichContact' }
            );
            if (contactValidation && 'error' in contactValidation) {
              rateLimiterManager.recordResult(
                'ai_requests',
                { userId: 'default' },
                false
              );
              throw new Error(contactValidation.error!);
            }

            // Validate options
            const optionsValidation = validateAIOptions(options);
            if (!optionsValidation.isValid) {
              rateLimiterManager.recordResult(
                'ai_requests',
                { userId: 'default' },
                false
              );
              throw new Error(
                `Options validation failed: ${optionsValidation.errors.join('; ')}`
              );
            }

            logger.info('AI contact enrichment request:', {
              contact: { id: contactData.id, hasData: !!contactData },
              options: optionsValidation.sanitizedValue,
              remainingRequests: rateLimitResult.remainingRequests,
            });

            const services = getServices();

            // Validate AI service availability using ErrorMigrationHelpers
            const serviceCheck = ErrorMigrationHelpers.requireService(
              services.aiService,
              'AIService',
              { service: 'AIHandlers', operation: 'enrichContact' }
            );
            if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
              rateLimiterManager.recordResult(
                'ai_requests',
                { userId: 'default' },
                false
              );
              throw new Error(serviceCheck.error!);
            }

            const result = await services.aiService!.enrichContact(
              contactData,
              optionsValidation.sanitizedValue
            );

            // Record successful rate limit usage
            rateLimiterManager.recordResult(
              'ai_requests',
              { userId: 'default' },
              true
            );

            logger.info('AI contact enrichment completed:', {
              success: true,
              contact: sanitizeForLog(contactData),
              hasEnrichmentData: !!result.enrichedData,
            });

            return { success: true, data: result };
          },
          {
            service: 'AIHandlers',
            operation: 'enrichContact',
          }
        );
      },
      {
        context: 'AI Handler',
        operation: 'Enrich Contact',
        requiredParams: ['contactData'],
      }
    )
  );

  // Enhanced AI email template generation with rate limiting and modern error handling
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'ai:generateEmailTemplate',
      async (templateRequest: any): Promise<ServiceResult<any>> => {
        return safeExecute(
          async () => {
            // Apply rate limiting for AI requests
            const rateLimitResult = rateLimiterManager.checkLimit(
              'ai_requests',
              { userId: 'default' }
            );

            const rateLimitValidation = ErrorMigrationHelpers.validateCondition(
              rateLimitResult.allowed,
              `AI template generation rate limit exceeded. Please wait ${rateLimitResult.retryAfter || 60} seconds.`,
              { service: 'AIHandlers', operation: 'generateEmailTemplate' }
            );
            if (rateLimitValidation && 'error' in rateLimitValidation) {
              rateLimiterManager.recordResult(
                'ai_requests',
                { userId: 'default' },
                false
              );
              throw new Error(rateLimitValidation.error!);
            }

            // Validate template request using ErrorMigrationHelpers
            const requestValidation = ErrorMigrationHelpers.validateCondition(
              templateRequest && typeof templateRequest === 'object',
              'Template request data is required',
              { service: 'AIHandlers', operation: 'generateEmailTemplate' }
            );
            if (requestValidation && 'error' in requestValidation) {
              rateLimiterManager.recordResult(
                'ai_requests',
                { userId: 'default' },
                false
              );
              throw new Error(requestValidation.error!);
            }

            // Validate subject if provided
            if (templateRequest.subject) {
              const subjectValidation = validateTextField(
                templateRequest.subject,
                'Email subject',
                {
                  required: false,
                  maxLength: 200,
                  sanitize: true,
                }
              );

              if (!subjectValidation.isValid) {
                rateLimiterManager.recordResult(
                  'ai_requests',
                  { userId: 'default' },
                  false
                );
                throw new Error(
                  `Subject validation failed: ${subjectValidation.errors.join('; ')}`
                );
              }
              templateRequest.subject = subjectValidation.sanitizedValue;
            }

            // Validate context/instructions if provided
            if (templateRequest.context) {
              const contextValidation = validateAIPrompt(
                templateRequest.context,
                1000
              );
              if (!contextValidation.isValid) {
                rateLimiterManager.recordResult(
                  'ai_requests',
                  { userId: 'default' },
                  false
                );
                throw new Error(
                  `Context validation failed: ${contextValidation.errors.join('; ')}`
                );
              }
              templateRequest.context = contextValidation.sanitizedValue;
            }

            const sanitizedRequest = sanitizeForLog(templateRequest);
            logger.info('AI email template generation request:', {
              request: sanitizedRequest,
              remainingRequests: rateLimitResult.remainingRequests,
            });

            const services = getServices();

            // Validate AI service availability using ErrorMigrationHelpers
            const serviceCheck = ErrorMigrationHelpers.requireService(
              services.aiService,
              'AIService',
              { service: 'AIHandlers', operation: 'generateEmailTemplate' }
            );
            if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
              rateLimiterManager.recordResult(
                'ai_requests',
                { userId: 'default' },
                false
              );
              throw new Error(serviceCheck.error!);
            }

            const result =
              await services.aiService!.generateEmailTemplate(templateRequest);

            // Record successful rate limit usage
            rateLimiterManager.recordResult(
              'ai_requests',
              { userId: 'default' },
              true
            );

            logger.info('AI email template generation completed:', {
              success: true,
              hasTemplate: !!result?.template,
              templateLength: result?.template?.length || 0,
            });

            return { success: true, data: result };
          },
          {
            service: 'AIHandlers',
            operation: 'generateEmailTemplate',
          }
        );
      },
      {
        context: 'AI Handler',
        operation: 'Generate Email Template',
        requiredParams: ['templateRequest'],
      }
    )
  );

  // Enhanced AI summarization with rate limiting and modern error handling
  registeredEvents.push(
    HandlerFactory.createCustomHandler(
      ipcMain,
      'ai:summarize',
      async (
        content: string,
        options: any = {}
      ): Promise<ServiceResult<any>> => {
        return safeExecute(
          async () => {
            // Apply rate limiting for AI requests
            const rateLimitResult = rateLimiterManager.checkLimit(
              'ai_requests',
              { userId: 'default' }
            );

            const rateLimitValidation = ErrorMigrationHelpers.validateCondition(
              rateLimitResult.allowed,
              `AI summarization rate limit exceeded. Please wait ${rateLimitResult.retryAfter || 60} seconds.`,
              { service: 'AIHandlers', operation: 'summarize' }
            );
            if (rateLimitValidation && 'error' in rateLimitValidation) {
              rateLimiterManager.recordResult(
                'ai_requests',
                { userId: 'default' },
                false
              );
              throw new Error(rateLimitValidation.error!);
            }

            // Validate content to summarize
            const contentValidation = validateAIPrompt(content, 10000); // Allow longer content for summarization
            if (!contentValidation.isValid) {
              rateLimiterManager.recordResult(
                'ai_requests',
                { userId: 'default' },
                false
              );
              throw new Error(
                `Content validation failed: ${contentValidation.errors.join('; ')}`
              );
            }

            // Validate options
            const optionsValidation = validateAIOptions(options);
            if (!optionsValidation.isValid) {
              rateLimiterManager.recordResult(
                'ai_requests',
                { userId: 'default' },
                false
              );
              throw new Error(
                `Options validation failed: ${optionsValidation.errors.join('; ')}`
              );
            }

            const _sanitizedContent = sanitizeForLog(
              contentValidation.sanitizedValue || content
            );
            logger.info('AI summarization request:', {
              contentLength: (contentValidation.sanitizedValue || content)
                .length,
              options: optionsValidation.sanitizedValue,
              remainingRequests: rateLimitResult.remainingRequests,
            });

            const services = getServices();

            // Validate AI service availability using ErrorMigrationHelpers
            const serviceCheck = ErrorMigrationHelpers.requireService(
              services.aiService,
              'AIService',
              { service: 'AIHandlers', operation: 'summarize' }
            );
            if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
              rateLimiterManager.recordResult(
                'ai_requests',
                { userId: 'default' },
                false
              );
              throw new Error(serviceCheck.error!);
            }

            const result = await services.aiService!.summarize(
              contentValidation.sanitizedValue || content,
              optionsValidation.sanitizedValue
            );

            // Record successful rate limit usage
            rateLimiterManager.recordResult(
              'ai_requests',
              { userId: 'default' },
              true
            );

            logger.info('AI summarization completed:', {
              success: true,
              originalLength: (contentValidation.sanitizedValue || content)
                .length,
              summaryLength: result?.summary?.length || 0,
            });

            return { success: true, data: result };
          },
          {
            service: 'AIHandlers',
            operation: 'summarize',
          }
        );
      },
      {
        context: 'AI Handler',
        operation: 'Summarize Content',
        requiredParams: ['content'],
      }
    )
  );

  // AI rate limit statistics handler with modern error handling
  registeredEvents.push(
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
          {
            service: 'AIHandlers',
            operation: 'getRateLimitStats',
          }
        );
      },
      {
        context: 'AI Handler',
        operation: 'Get Rate Limit Stats',
      }
    )
  );

  logger.info('AI handlers registered successfully with rate limiting:', {
    handlersCount: registeredEvents.length,
    handlers: registeredEvents,
  });

  return registeredEvents;
}
