/**
 * AI-related IPC handlers
 * Handles all IPC requests related to AI services, including outreach templates,
 * note summarization, and local AI models using HandlerFactory pattern
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { withErrorHandling, createErrorResult, createSuccessResult, IpcErrorCode } from '../../utils/ipcErrorHandler';
import { 
  sanitizeContactForLog, 
  sanitizeForLog 
} from '../../utils/piiSanitizer';
import { 
  validateTextField,
  ValidationResult 
} from '../../utils/validation';
import { 
  rateLimiterManager,
  createRateLimitMiddleware 
} from '../../utils/rateLimiter';

// Initialize rate limiters if not already done
if (!rateLimiterManager.getAllStats()['ai_requests']) {
  rateLimiterManager.initializePredefinedLimiters();
}

// Rate limiting middleware for AI operations
const aiRequestsRateLimit = createRateLimitMiddleware('ai_requests');

/**
 * Enhanced AI prompt validation
 */
function validateAIPrompt(prompt: string, maxLength: number = 2000): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!prompt || typeof prompt !== 'string') {
    return { 
      isValid: false, 
      errors: ['AI prompt is required'], 
      warnings: [] 
    };
  }

  const trimmedPrompt = prompt.trim();
  
  // Length validation
  if (trimmedPrompt.length === 0) {
    errors.push('AI prompt cannot be empty');
  }
  
  if (trimmedPrompt.length > maxLength) {
    errors.push(`AI prompt too long (max ${maxLength} characters)`);
  }

  // Basic text field validation for XSS protection
  const textValidation = validateTextField(trimmedPrompt, 'AI prompt', {
    required: true,
    maxLength: maxLength,
    sanitize: true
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
    /ssn|social[_\s]?security/i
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
    sanitizedValue: textValidation.sanitizedValue || trimmedPrompt
  };
}

/**
 * Enhanced AI request options validation
 */
function validateAIOptions(options: any): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!options || typeof options !== 'object') {
    return { 
      isValid: true, 
      errors: [], 
      warnings: [],
      sanitizedValue: {} // Default empty options
    };
  }

  const sanitizedOptions: any = {};

  // Validate temperature if provided
  if ('temperature' in options) {
    if (typeof options.temperature !== 'number' || options.temperature < 0 || options.temperature > 2) {
      errors.push('Temperature must be a number between 0 and 2');
    } else {
      sanitizedOptions.temperature = options.temperature;
    }
  }

  // Validate max_tokens if provided
  if ('max_tokens' in options) {
    if (typeof options.max_tokens !== 'number' || options.max_tokens < 1 || options.max_tokens > 8000) {
      errors.push('Max tokens must be a number between 1 and 8000');
    } else {
      sanitizedOptions.max_tokens = options.max_tokens;
    }
  }

  // Validate model if provided
  if ('model' in options) {
    const allowedModels = [
      'gpt-3.5-turbo', 'gpt-4', 'gpt-4-turbo', 'claude-3-sonnet', 'claude-3-haiku',
      'mistral-7b', 'local-ai'
    ];
    
    if (typeof options.model !== 'string' || !allowedModels.includes(options.model)) {
      errors.push(`Model must be one of: ${allowedModels.join(', ')}`);
    } else {
      sanitizedOptions.model = options.model;
    }
  }

  // Validate stream if provided
  if ('stream' in options) {
    if (typeof options.stream !== 'boolean') {
      errors.push('Stream option must be a boolean');
    } else {
      sanitizedOptions.stream = options.stream;
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue: sanitizedOptions
  };
}

export function registerAIHandlers(ipcMain: IpcMain, services: Services): string[] {
  const registeredEvents: string[] = [];

  // Enhanced AI text generation with rate limiting
  ipcMain.handle('ai:generateText', withErrorHandling(async (event, prompt: string, options: any = {}) => {
    // Apply rate limiting for AI requests
    const rateLimitResult = rateLimiterManager.checkLimit('ai_requests', { userId: 'default' });
    
    if (!rateLimitResult.allowed) {
      logger.warn('AI request rate limit exceeded:', {
        remainingRequests: rateLimitResult.remainingRequests,
        resetTime: rateLimitResult.resetTime,
        retryAfter: rateLimitResult.retryAfter
      });
      
      return createErrorResult(
        `AI request rate limit exceeded. Please wait ${rateLimitResult.retryAfter || 60} seconds before making another request.`,
        IpcErrorCode.RATE_LIMIT_EXCEEDED,
        'AI Text Generation'
      );
    }

    // Validate prompt
    const promptValidation = validateAIPrompt(prompt);
    if (!promptValidation.isValid) {
      rateLimiterManager.recordResult('ai_requests', { userId: 'default' }, false);
      return createErrorResult(
        `Prompt validation failed: ${promptValidation.errors.join('; ')}`,
        IpcErrorCode.VALIDATION_ERROR,
        'AI Text Generation'
      );
    }

    // Validate options
    const optionsValidation = validateAIOptions(options);
    if (!optionsValidation.isValid) {
      rateLimiterManager.recordResult('ai_requests', { userId: 'default' }, false);
      return createErrorResult(
        `Options validation failed: ${optionsValidation.errors.join('; ')}`,
        IpcErrorCode.VALIDATION_ERROR,
        'AI Text Generation'
      );
    }

    try {
      // Validate AI service availability
      if (!services.aiService) {
        return createErrorResult(
          'AI service is not available',
          IpcErrorCode.SERVICE_UNAVAILABLE
        );
      }

      const result = await services.aiService.generateText(
        promptValidation.sanitizedValue || prompt,
        optionsValidation.sanitizedValue
      );
      
      // Record successful rate limit usage
      rateLimiterManager.recordResult('ai_requests', { userId: 'default' }, true);
      
      logger.info('AI text generation completed:', {
        success: true,
        prompt: promptValidation.sanitizedValue || prompt,
        responseLength: result?.text?.length || 0
      });

      return createSuccessResult(result);
    } catch (error) {
      // Record failed rate limit usage
      rateLimiterManager.recordResult('ai_requests', { userId: 'default' }, false);
      
      const errorMessage = error instanceof Error ? error.message : 'Unknown AI error';
      logger.error('AI text generation failed:', {
        prompt: promptValidation.sanitizedValue || prompt,
        error: errorMessage
      });
      throw error;
    }
  }, {
    context: 'AI Handler',
    operation: 'Generate Text'
  }));
  registeredEvents.push('ai:generateText');

  // Enhanced AI contact enrichment with rate limiting
  ipcMain.handle('ai:enrichContact', withErrorHandling(async (event, contactData: any, options: any = {}) => {
    // Apply rate limiting for AI requests
    const rateLimitResult = rateLimiterManager.checkLimit('ai_requests', { userId: 'default' });
    
    if (!rateLimitResult.allowed) {
      return createErrorResult(
        `AI enrichment rate limit exceeded. Please wait ${rateLimitResult.retryAfter || 60} seconds.`,
        IpcErrorCode.RATE_LIMIT_EXCEEDED,
        'AI Contact Enrichment'
      );
    }

    // Validate contact data
    if (!contactData || typeof contactData !== 'object') {
      rateLimiterManager.recordResult('ai_requests', { userId: 'default' }, false);
      return createErrorResult(
        'Contact data is required for AI enrichment',
        IpcErrorCode.VALIDATION_ERROR,
        'AI Contact Enrichment'
      );
    }

    // Validate options
    const optionsValidation = validateAIOptions(options);
    if (!optionsValidation.isValid) {
      rateLimiterManager.recordResult('ai_requests', { userId: 'default' }, false);
      return createErrorResult(
        `Options validation failed: ${optionsValidation.errors.join('; ')}`,
        IpcErrorCode.VALIDATION_ERROR,
        'AI Contact Enrichment'
      );
    }

    const sanitizedContact = sanitizeContactForLog(contactData);
    logger.info('AI contact enrichment request:', {
      contact: sanitizedContact,
      options: optionsValidation.sanitizedValue,
      remainingRequests: rateLimitResult.remainingRequests
    });

    try {
      // Validate AI service availability
      if (!services.aiService) {
        return createErrorResult(
          'AI service is not available',
          IpcErrorCode.SERVICE_UNAVAILABLE
        );
      }

      const result = await services.aiService.enrichContact(contactData, optionsValidation.sanitizedValue);
      
      // Record successful rate limit usage
      rateLimiterManager.recordResult('ai_requests', { userId: 'default' }, true);
      
      logger.info('AI contact enrichment completed:', {
        success: true,
        contact: sanitizedContact,
        hasEnrichmentData: !!(result.enrichedData)
      });

      return createSuccessResult(result);
    } catch (error) {
      // Record failed rate limit usage
      rateLimiterManager.recordResult('ai_requests', { userId: 'default' }, false);
      
      const errorMessage = error instanceof Error ? error.message : 'Unknown AI error';
      logger.error('AI contact enrichment failed:', {
        contact: sanitizedContact,
        error: errorMessage
      });
      throw error;
    }
  }, {
    context: 'AI Handler',
    operation: 'Enrich Contact'
  }));
  registeredEvents.push('ai:enrichContact');

  // Enhanced AI email template generation with rate limiting
  ipcMain.handle('ai:generateEmailTemplate', withErrorHandling(async (event, templateRequest: any) => {
    // Apply rate limiting for AI requests
    const rateLimitResult = rateLimiterManager.checkLimit('ai_requests', { userId: 'default' });
    
    if (!rateLimitResult.allowed) {
      return createErrorResult(
        `AI template generation rate limit exceeded. Please wait ${rateLimitResult.retryAfter || 60} seconds.`,
        IpcErrorCode.RATE_LIMIT_EXCEEDED,
        'AI Email Template'
      );
    }

    // Validate template request
    if (!templateRequest || typeof templateRequest !== 'object') {
      rateLimiterManager.recordResult('ai_requests', { userId: 'default' }, false);
      return createErrorResult(
        'Template request data is required',
        IpcErrorCode.VALIDATION_ERROR,
        'AI Email Template'
      );
    }

    // Validate subject if provided
    if (templateRequest.subject) {
      const subjectValidation = validateTextField(templateRequest.subject, 'Email subject', {
        required: false,
        maxLength: 200,
        sanitize: true
      });
      
      if (!subjectValidation.isValid) {
        rateLimiterManager.recordResult('ai_requests', { userId: 'default' }, false);
        return createErrorResult(
          `Subject validation failed: ${subjectValidation.errors.join('; ')}`,
          IpcErrorCode.VALIDATION_ERROR,
          'AI Email Template'
        );
      }
      templateRequest.subject = subjectValidation.sanitizedValue;
    }

    // Validate context/instructions if provided
    if (templateRequest.context) {
      const contextValidation = validateAIPrompt(templateRequest.context, 1000);
      if (!contextValidation.isValid) {
        rateLimiterManager.recordResult('ai_requests', { userId: 'default' }, false);
        return createErrorResult(
          `Context validation failed: ${contextValidation.errors.join('; ')}`,
          IpcErrorCode.VALIDATION_ERROR,
          'AI Email Template'
        );
      }
      templateRequest.context = contextValidation.sanitizedValue;
    }

    const sanitizedRequest = sanitizeForLog(templateRequest);
    logger.info('AI email template generation request:', {
      request: sanitizedRequest,
      remainingRequests: rateLimitResult.remainingRequests
    });

    try {
      // Validate AI service availability
      if (!services.aiService) {
        return createErrorResult(
          'AI service is not available',
          IpcErrorCode.SERVICE_UNAVAILABLE
        );
      }

      const result = await services.aiService.generateEmailTemplate(templateRequest);
      
      // Record successful rate limit usage
      rateLimiterManager.recordResult('ai_requests', { userId: 'default' }, true);
      
      logger.info('AI email template generation completed:', {
        success: true,
        hasTemplate: !!(result?.template),
        templateLength: result?.template?.length || 0
      });

      return createSuccessResult(result);
    } catch (error) {
      // Record failed rate limit usage
      rateLimiterManager.recordResult('ai_requests', { userId: 'default' }, false);
      
      const errorMessage = error instanceof Error ? error.message : 'Unknown AI error';
      logger.error('AI email template generation failed:', {
        request: sanitizedRequest,
        error: errorMessage
      });
      throw error;
    }
  }, {
    context: 'AI Handler',
    operation: 'Generate Email Template'
  }));
  registeredEvents.push('ai:generateEmailTemplate');

  // Enhanced AI summarization with rate limiting
  ipcMain.handle('ai:summarize', withErrorHandling(async (event, content: string, options: any = {}) => {
    // Apply rate limiting for AI requests
    const rateLimitResult = rateLimiterManager.checkLimit('ai_requests', { userId: 'default' });
    
    if (!rateLimitResult.allowed) {
      return createErrorResult(
        `AI summarization rate limit exceeded. Please wait ${rateLimitResult.retryAfter || 60} seconds.`,
        IpcErrorCode.RATE_LIMIT_EXCEEDED,
        'AI Summarization'
      );
    }

    // Validate content to summarize
    const contentValidation = validateAIPrompt(content, 10000); // Allow longer content for summarization
    if (!contentValidation.isValid) {
      rateLimiterManager.recordResult('ai_requests', { userId: 'default' }, false);
      return createErrorResult(
        `Content validation failed: ${contentValidation.errors.join('; ')}`,
        IpcErrorCode.VALIDATION_ERROR,
        'AI Summarization'
      );
    }

    // Validate options
    const optionsValidation = validateAIOptions(options);
    if (!optionsValidation.isValid) {
      rateLimiterManager.recordResult('ai_requests', { userId: 'default' }, false);
      return createErrorResult(
        `Options validation failed: ${optionsValidation.errors.join('; ')}`,
        IpcErrorCode.VALIDATION_ERROR,
        'AI Summarization'
      );
    }

    const sanitizedContent = sanitizeForLog(contentValidation.sanitizedValue || content);
    logger.info('AI summarization request:', {
      contentLength: (contentValidation.sanitizedValue || content).length,
      options: optionsValidation.sanitizedValue,
      remainingRequests: rateLimitResult.remainingRequests
    });

    try {
      // Validate AI service availability
      if (!services.aiService) {
        return createErrorResult(
          'AI service is not available',
          IpcErrorCode.SERVICE_UNAVAILABLE
        );
      }

      const result = await services.aiService.summarize(
        contentValidation.sanitizedValue || content,
        optionsValidation.sanitizedValue
      );
      
      // Record successful rate limit usage
      rateLimiterManager.recordResult('ai_requests', { userId: 'default' }, true);
      
      logger.info('AI summarization completed:', {
        success: true,
        originalLength: (contentValidation.sanitizedValue || content).length,
        summaryLength: result?.summary?.length || 0
      });

      return createSuccessResult(result);
    } catch (error) {
      // Record failed rate limit usage
      rateLimiterManager.recordResult('ai_requests', { userId: 'default' }, false);
      
      const errorMessage = error instanceof Error ? error.message : 'Unknown AI error';
      logger.error('AI summarization failed:', {
        contentLength: (contentValidation.sanitizedValue || content).length,
        error: errorMessage
      });
      throw error;
    }
  }, {
    context: 'AI Handler',
    operation: 'Summarize Content'
  }));
  registeredEvents.push('ai:summarize');

  // AI rate limit statistics handler
  ipcMain.handle('ai:getRateLimitStats', withErrorHandling(async (event) => {
    const stats = rateLimiterManager.getAllStats();
    const aiStats = {
      ai_requests: stats['ai_requests'] || null,
      linkedin_enrichment: stats['linkedin_enrichment'] || null,
      search_operations: stats['search_operations'] || null
    };
    
    logger.debug('AI rate limit statistics requested:', aiStats);
    
    return createSuccessResult(aiStats);
  }, {
    context: 'AI Handler',
    operation: 'Get Rate Limit Stats'
  }));
  registeredEvents.push('ai:getRateLimitStats');

  logger.info('AI handlers registered successfully with rate limiting:', {
    handlersCount: registeredEvents.length,
    handlers: registeredEvents
  });

  return registeredEvents;
}
