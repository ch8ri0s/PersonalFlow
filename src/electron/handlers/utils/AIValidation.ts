/**
 * AI validation utilities for handler operations
 * 
 * Extracts AI-specific validation logic to reduce complexity
 * and provide focused, testable validation functions.
 */

import { ErrorMigrationHelpers } from '../../../utils/modernErrorHandling';
import { validateTextField, ValidationResult } from '../../../utils/validation';

/**
 * AI validation configuration
 */
export interface AIValidationConfig {
  maxPromptLength?: number;
  minPromptLength?: number;
  checkSensitiveContent?: boolean;
  sanitize?: boolean;
}

/**
 * AI model validation
 */
export interface AIModelValidation {
  isValid: boolean;
  error?: string;
  sanitizedModel?: string;
}

/**
 * AI options validation result
 */
export interface AIOptionsValidation {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  sanitizedOptions: any;
}

/**
 * Supported AI models
 */
export const SUPPORTED_AI_MODELS = [
  'gpt-3.5-turbo',
  'gpt-4',
  'gpt-4-turbo',
  'claude-3-sonnet',
  'claude-3-haiku',
  'local-ai',
] as const;

/**
 * Sensitive content patterns for AI prompt validation
 */
const SENSITIVE_PATTERNS = [
  /password/i,
  /api[_\s]?key/i,
  /secret/i,
  /token/i,
  /private[_\s]?key/i,
  /credit[_\s]?card/i,
  /ssn|social[_\s]?security/i,
];

/**
 * Validate AI prompt with enhanced error handling
 */
export function validateAIPrompt(
  prompt: string,
  config: AIValidationConfig = {}
): ValidationResult {
  const maxLength = config.maxPromptLength || 2000;
  const minLength = config.minPromptLength || 10;
  const errors: string[] = [];
  const warnings: string[] = [];

  // Check if prompt exists
  const promptCheck = ErrorMigrationHelpers.requireParam(prompt, 'AI prompt', {
    service: 'AIValidation',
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

  // Length validation
  if (trimmedPrompt.length === 0) {
    errors.push('AI prompt cannot be empty');
  } else if (trimmedPrompt.length > maxLength) {
    errors.push(`AI prompt too long (max ${maxLength} characters)`);
  }

  // Basic text field validation for XSS protection
  const textValidation = validateTextField(trimmedPrompt, 'AI prompt', {
    required: true,
    maxLength: maxLength,
    sanitize: config.sanitize || true,
  });

  errors.push(...textValidation.errors);
  warnings.push(...textValidation.warnings);

  // Minimum length warning
  if (trimmedPrompt.length < minLength) {
    warnings.push(`AI prompt is short (< ${minLength} chars), response quality may be limited`);
  }

  // Check for sensitive information if enabled
  if (config.checkSensitiveContent !== false) {
    const hasSensitiveContent = SENSITIVE_PATTERNS.some(pattern => 
      pattern.test(trimmedPrompt)
    );
    if (hasSensitiveContent) {
      warnings.push('Prompt may contain sensitive information');
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue: typeof textValidation.sanitizedValue === 'string'
      ? textValidation.sanitizedValue
      : trimmedPrompt,
  };
}

/**
 * Validate AI temperature option
 */
export function validateTemperature(temperature: any): ValidationResult {
  if (temperature === undefined || temperature === null) {
    return { isValid: true, errors: [], warnings: [] };
  }

  const tempValidation = ErrorMigrationHelpers.validateCondition(
    typeof temperature === 'number' && temperature >= 0 && temperature <= 2,
    'Temperature must be a number between 0 and 2',
    { service: 'AIValidation', operation: 'validateTemperature' }
  );

  if (tempValidation && 'error' in tempValidation) {
    return {
      isValid: false,
      errors: [tempValidation.error!],
      warnings: [],
    };
  }

  return {
    isValid: true,
    errors: [],
    warnings: [],
    sanitizedValue: temperature,
  };
}

/**
 * Validate AI max_tokens option
 */
export function validateMaxTokens(maxTokens: any): ValidationResult {
  if (maxTokens === undefined || maxTokens === null) {
    return { isValid: true, errors: [], warnings: [] };
  }

  const tokensValidation = ErrorMigrationHelpers.validateCondition(
    typeof maxTokens === 'number' && 
    maxTokens >= 1 && 
    maxTokens <= 8000 &&
    Number.isInteger(maxTokens),
    'Max tokens must be an integer between 1 and 8000',
    { service: 'AIValidation', operation: 'validateMaxTokens' }
  );

  if (tokensValidation && 'error' in tokensValidation) {
    return {
      isValid: false,
      errors: [tokensValidation.error!],
      warnings: [],
    };
  }

  return {
    isValid: true,
    errors: [],
    warnings: [],
    sanitizedValue: maxTokens,
  };
}

/**
 * Validate AI model option
 */
export function validateAIModel(model: any): AIModelValidation {
  if (model === undefined || model === null) {
    return { isValid: true };
  }

  const modelValidation = ErrorMigrationHelpers.validateCondition(
    typeof model === 'string' && SUPPORTED_AI_MODELS.includes(model as any),
    `Model must be one of: ${SUPPORTED_AI_MODELS.join(', ')}`,
    { service: 'AIValidation', operation: 'validateAIModel' }
  );

  if (modelValidation && 'error' in modelValidation) {
    return {
      isValid: false,
      error: modelValidation.error!,
    };
  }

  return {
    isValid: true,
    sanitizedModel: model,
  };
}

/**
 * Validate AI stream option
 */
export function validateStreamOption(stream: any): ValidationResult {
  if (stream === undefined || stream === null) {
    return { isValid: true, errors: [], warnings: [] };
  }

  const streamValidation = ErrorMigrationHelpers.validateCondition(
    typeof stream === 'boolean',
    'Stream option must be a boolean',
    { service: 'AIValidation', operation: 'validateStreamOption' }
  );

  if (streamValidation && 'error' in streamValidation) {
    return {
      isValid: false,
      errors: [streamValidation.error!],
      warnings: [],
    };
  }

  return {
    isValid: true,
    errors: [],
    warnings: [],
    sanitizedValue: stream,
  };
}

/**
 * Comprehensive AI options validation
 */
export function validateAIOptions(options: any): AIOptionsValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const sanitizedOptions: any = {};

  if (!options || typeof options !== 'object') {
    return {
      isValid: true,
      errors: [],
      warnings: [],
      sanitizedOptions: {},
    };
  }

  // Validate temperature
  if ('temperature' in options) {
    const tempResult = validateTemperature(options.temperature);
    if (!tempResult.isValid) {
      errors.push(...tempResult.errors);
    } else if (tempResult.sanitizedValue !== undefined) {
      sanitizedOptions.temperature = tempResult.sanitizedValue;
    }
    warnings.push(...tempResult.warnings);
  }

  // Validate max_tokens
  if ('max_tokens' in options) {
    const tokensResult = validateMaxTokens(options.max_tokens);
    if (!tokensResult.isValid) {
      errors.push(...tokensResult.errors);
    } else if (tokensResult.sanitizedValue !== undefined) {
      sanitizedOptions.max_tokens = tokensResult.sanitizedValue;
    }
    warnings.push(...tokensResult.warnings);
  }

  // Validate model
  if ('model' in options) {
    const modelResult = validateAIModel(options.model);
    if (!modelResult.isValid) {
      errors.push(modelResult.error!);
    } else if (modelResult.sanitizedModel !== undefined) {
      sanitizedOptions.model = modelResult.sanitizedModel;
    }
  }

  // Validate stream
  if ('stream' in options) {
    const streamResult = validateStreamOption(options.stream);
    if (!streamResult.isValid) {
      errors.push(...streamResult.errors);
    } else if (streamResult.sanitizedValue !== undefined) {
      sanitizedOptions.stream = streamResult.sanitizedValue;
    }
    warnings.push(...streamResult.warnings);
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedOptions,
  };
}

/**
 * Validate contact data for AI enrichment
 */
export function validateContactData(contactData: any): ValidationResult {
  const contactValidation = ErrorMigrationHelpers.validateCondition(
    contactData && typeof contactData === 'object',
    'Contact data is required for AI enrichment',
    { service: 'AIValidation', operation: 'validateContactData' }
  );

  if (contactValidation && 'error' in contactValidation) {
    return {
      isValid: false,
      errors: [contactValidation.error!],
      warnings: [],
    };
  }

  return {
    isValid: true,
    errors: [],
    warnings: [],
    sanitizedValue: contactData,
  };
}

/**
 * Validate email template request data
 */
export function validateTemplateRequest(templateRequest: any): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const sanitizedRequest: any = { ...templateRequest };

  const requestValidation = ErrorMigrationHelpers.validateCondition(
    templateRequest && typeof templateRequest === 'object',
    'Template request data is required',
    { service: 'AIValidation', operation: 'validateTemplateRequest' }
  );

  if (requestValidation && 'error' in requestValidation) {
    return {
      isValid: false,
      errors: [requestValidation.error!],
      warnings: [],
    };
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
      errors.push(...subjectValidation.errors);
    } else {
      sanitizedRequest.subject = subjectValidation.sanitizedValue;
    }
    warnings.push(...subjectValidation.warnings);
  }

  // Validate context/instructions if provided
  if (templateRequest.context) {
    const contextValidation = validateAIPrompt(
      templateRequest.context,
      { maxPromptLength: 1000 }
    );
    if (!contextValidation.isValid) {
      errors.push(...contextValidation.errors);
    } else {
      sanitizedRequest.context = contextValidation.sanitizedValue;
    }
    warnings.push(...contextValidation.warnings);
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue: sanitizedRequest,
  };
}