/**
 * AI prompt utilities for handler operations
 * 
 * Extracts prompt processing logic to reduce complexity
 * and provide reusable prompt handling functionality.
 */

import { sanitizeForLog } from '../../../utils/piiSanitizer';
import { logger } from '../../../utils/logger';

/**
 * Prompt processing configuration
 */
export interface PromptConfig {
  maxLength?: number;
  sanitizeForLogging?: boolean;
  addContext?: boolean;
  templateVars?: Record<string, any>;
}

/**
 * Prompt template context
 */
export interface PromptContext {
  operation: string;
  userContext?: any;
  systemContext?: any;
  metadata?: Record<string, any>;
}

/**
 * Processed prompt result
 */
export interface ProcessedPrompt {
  originalPrompt: string;
  processedPrompt: string;
  sanitizedForLog: string;
  metadata: Record<string, any>;
}

/**
 * Template variable replacement patterns
 */
const TEMPLATE_VAR_PATTERN = /\{\{([^}]+)\}\}/g;

/**
 * Sanitize prompt for logging while preserving structure
 */
export function sanitizePromptForLog(prompt: string): string {
  return sanitizeForLog(prompt);
}

/**
 * Replace template variables in prompt
 */
export function replaceTemplateVariables(
  prompt: string,
  variables: Record<string, any>
): string {
  return prompt.replace(TEMPLATE_VAR_PATTERN, (match, varName) => {
    const trimmedName = varName.trim();
    if (trimmedName in variables) {
      const value = variables[trimmedName];
      return typeof value === 'string' ? value : String(value);
    }
    return match; // Keep original if variable not found
  });
}

/**
 * Add contextual information to prompt
 */
export function enrichPromptWithContext(
  prompt: string,
  context: PromptContext
): string {
  const contextParts: string[] = [];

  // Add system context if available
  if (context.systemContext) {
    contextParts.push(`System Context: ${JSON.stringify(context.systemContext)}`);
  }

  // Add user context if available
  if (context.userContext) {
    contextParts.push(`User Context: ${JSON.stringify(context.userContext)}`);
  }

  // Add operation context
  contextParts.push(`Operation: ${context.operation}`);

  if (contextParts.length === 0) {
    return prompt;
  }

  return `${contextParts.join('\n')}\n\nRequest: ${prompt}`;
}

/**
 * Truncate prompt to maximum length while preserving important parts
 */
export function truncatePrompt(prompt: string, maxLength: number): string {
  if (prompt.length <= maxLength) {
    return prompt;
  }

  const ellipsis = '... [truncated] ...';
  const ellipsisLength = ellipsis.length;
  const shortEllipsis = '[truncated]';
  const shortEllipsisLength = shortEllipsis.length;
  
  // If maxLength is too short for full ellipsis, try shorter ellipsis
  if (maxLength <= ellipsisLength) {
    if (maxLength <= shortEllipsisLength) {
      if (maxLength <= 3) {
        return prompt.slice(0, maxLength);
      }
      return prompt.slice(0, maxLength - 3) + '...';
    } else {
      // Use shorter ellipsis if it fits, with Unicode-safe truncation
      const availableLength = maxLength - shortEllipsisLength;
      const promptChars = Array.from(prompt);
      let truncatedContent = promptChars.slice(0, Math.floor(availableLength / 2)).join('');
      let result = truncatedContent + shortEllipsis;
      
      // If still too long due to multi-byte characters, keep trimming
      while (result.length > maxLength && Array.from(truncatedContent).length > 0) {
        const chars = Array.from(truncatedContent);
        truncatedContent = chars.slice(0, -1).join('');
        result = truncatedContent + shortEllipsis;
      }
      
      return result;
    }
  }
  
  // Try to preserve the beginning and end with full ellipsis
  const availableSpace = maxLength - ellipsisLength;
  const halfLength = Math.floor(availableSpace / 2);
  
  // If there's not enough space for meaningful balanced truncation with full ellipsis,
  // try with shorter ellipsis
  if (halfLength < 1) {
    const shortAvailableSpace = maxLength - shortEllipsisLength;
    const shortHalfLength = Math.floor(shortAvailableSpace / 2);
    
    if (shortHalfLength >= 1) {
      const beginning = prompt.slice(0, shortHalfLength);
      const ending = prompt.slice(-shortHalfLength);
      let result = `${beginning}${shortEllipsis}${ending}`;
      
      if (result.length > maxLength) {
        result = prompt.slice(0, maxLength - shortEllipsisLength) + shortEllipsis;
      }
      return result;
    } else {
      return prompt.slice(0, maxLength - 3) + '...';
    }
  }
  
  const beginning = prompt.slice(0, halfLength);
  const ending = prompt.slice(-halfLength);
  
  let result = `${beginning}${ellipsis}${ending}`;
  
  // Ensure result doesn't exceed maxLength due to unicode character boundaries
  // If slicing created invalid characters, fallback to simple truncation
  if (result.length > maxLength) {
    result = prompt.slice(0, maxLength - 3) + '...';
  }
  
  return result;
}

/**
 * Extract metadata from prompt content
 */
export function extractPromptMetadata(prompt: string): Record<string, any> {
  const metadata: Record<string, any> = {
    length: prompt.length,
    // Split on whitespace AND common punctuation separators, then filter out empty strings
    wordCount: prompt.split(/[\s,;.!?]+/).filter(word => word.length > 0).length,
    hasTemplateVars: TEMPLATE_VAR_PATTERN.test(prompt),
    lineCount: prompt.split('\n').length,
  };

  // Detect prompt type based on content patterns
  if (prompt.toLowerCase().includes('summarize') || prompt.toLowerCase().includes('summary')) {
    metadata.type = 'summarization';
  } else if (prompt.toLowerCase().includes('email') || prompt.toLowerCase().includes('template')) {
    metadata.type = 'template_generation';
  } else if (prompt.toLowerCase().includes('enrich') || prompt.toLowerCase().includes('contact')) {
    metadata.type = 'contact_enrichment';
  } else {
    metadata.type = 'general_text_generation';
  }

  return metadata;
}

/**
 * Comprehensive prompt processing
 */
export function processPrompt(
  prompt: string,
  config: PromptConfig = {},
  context?: PromptContext
): ProcessedPrompt {
  let processedPrompt = prompt;

  // Replace template variables if provided
  if (config.templateVars && Object.keys(config.templateVars).length > 0) {
    processedPrompt = replaceTemplateVariables(processedPrompt, config.templateVars);
  }

  // Add context if requested and available
  if (config.addContext && context) {
    processedPrompt = enrichPromptWithContext(processedPrompt, context);
  }

  // Truncate if necessary
  if (config.maxLength && processedPrompt.length > config.maxLength) {
    processedPrompt = truncatePrompt(processedPrompt, config.maxLength);
  }

  // Generate sanitized version for logging
  const sanitizedForLog = config.sanitizeForLogging !== false 
    ? sanitizePromptForLog(processedPrompt)
    : processedPrompt;

  // Extract metadata from processed prompt
  const metadata = extractPromptMetadata(processedPrompt);

  return {
    originalPrompt: prompt,
    processedPrompt,
    sanitizedForLog,
    metadata,
  };
}

/**
 * Validate and process prompt for text generation
 */
export function processTextGenerationPrompt(
  prompt: string,
  context?: PromptContext
): ProcessedPrompt {
  return processPrompt(prompt, {
    maxLength: 2000,
    sanitizeForLogging: true,
    addContext: false,
  }, context);
}

/**
 * Validate and process content for summarization
 */
export function processSummarizationContent(
  content: string,
  context?: PromptContext
): ProcessedPrompt {
  return processPrompt(content, {
    maxLength: 10000, // Allow longer content for summarization
    sanitizeForLogging: true,
    addContext: false,
  }, context);
}

/**
 * Process template generation context
 */
export function processTemplateContext(
  templateRequest: any,
  context?: PromptContext
): {
  processedRequest: any;
  sanitizedForLog: any;
} {
  const processedRequest = { ...templateRequest };
  
  // Process subject if provided
  if (templateRequest.subject) {
    const processedSubject = processPrompt(templateRequest.subject, {
      maxLength: 200,
      sanitizeForLogging: true,
    }, context);
    processedRequest.subject = processedSubject.processedPrompt;
  }

  // Process context if provided
  if (templateRequest.context) {
    const processedContext = processPrompt(templateRequest.context, {
      maxLength: 1000,
      sanitizeForLogging: true,
    }, context);
    processedRequest.context = processedContext.processedPrompt;
  }

  const sanitizedForLog = sanitizeForLog(processedRequest);

  return {
    processedRequest,
    sanitizedForLog,
  };
}

/**
 * Log AI operation with processed prompt data
 */
export function logAIOperation(
  operation: string,
  processedPrompt: ProcessedPrompt,
  additionalData?: Record<string, any>
): void {
  logger.info(`AI ${operation} request:`, {
    promptType: processedPrompt.metadata.type,
    promptLength: processedPrompt.metadata.length,
    wordCount: processedPrompt.metadata.wordCount,
    hasTemplateVars: processedPrompt.metadata.hasTemplateVars,
    prompt: processedPrompt.sanitizedForLog,
    ...additionalData,
  });
}

/**
 * Log AI operation completion
 */
export function logAIOperationComplete(
  operation: string,
  processedPrompt: ProcessedPrompt,
  result: any,
  additionalData?: Record<string, any>
): void {
  logger.info(`AI ${operation} completed:`, {
    success: true,
    promptType: processedPrompt.metadata.type,
    originalLength: processedPrompt.metadata.length,
    responseLength: result?.text?.length || result?.summary?.length || result?.template?.length || 0,
    hasResult: !!result,
    ...additionalData,
  });
}