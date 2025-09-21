/**
 * Request Validation Utilities
 *
 * Provides validation for request parameters to prevent abuse
 */

/**
 * Timeout bounds configuration
 */
export const TIMEOUT_BOUNDS = {
  MIN: 5000,    // 5 seconds minimum
  MAX: 120000,  // 120 seconds maximum
  DEFAULT: 30000, // 30 seconds default
};

/**
 * Validate and sanitize timeout value
 */
export function validateTimeout(timeout?: number): number {
  // Use default if not provided
  if (timeout === undefined || timeout === null) {
    return TIMEOUT_BOUNDS.DEFAULT;
  }

  // Ensure it's a number
  const timeoutNum = typeof timeout === 'number' ? timeout : parseInt(String(timeout), 10);

  // Check for invalid values
  if (isNaN(timeoutNum) || !isFinite(timeoutNum)) {
    return TIMEOUT_BOUNDS.DEFAULT;
  }

  // Apply bounds
  if (timeoutNum < TIMEOUT_BOUNDS.MIN) {
    console.warn(`Timeout ${timeoutNum}ms is below minimum ${TIMEOUT_BOUNDS.MIN}ms, using minimum`);
    return TIMEOUT_BOUNDS.MIN;
  }

  if (timeoutNum > TIMEOUT_BOUNDS.MAX) {
    console.warn(`Timeout ${timeoutNum}ms exceeds maximum ${TIMEOUT_BOUNDS.MAX}ms, using maximum`);
    return TIMEOUT_BOUNDS.MAX;
  }

  return Math.floor(timeoutNum); // Ensure integer
}

/**
 * Validate max tokens to prevent excessive usage
 */
export function validateMaxTokens(maxTokens?: number): number {
  const MAX_TOKENS_LIMIT = 4000;
  const DEFAULT_MAX_TOKENS = 1000;

  if (maxTokens === undefined || maxTokens === null) {
    return DEFAULT_MAX_TOKENS;
  }

  const tokens = typeof maxTokens === 'number' ? maxTokens : parseInt(String(maxTokens), 10);

  if (isNaN(tokens) || tokens <= 0) {
    return DEFAULT_MAX_TOKENS;
  }

  if (tokens > MAX_TOKENS_LIMIT) {
    console.warn(`Max tokens ${tokens} exceeds limit ${MAX_TOKENS_LIMIT}, using limit`);
    return MAX_TOKENS_LIMIT;
  }

  return Math.floor(tokens);
}

/**
 * Validate temperature parameter
 */
export function validateTemperature(temperature?: number): number {
  const DEFAULT_TEMPERATURE = 0.7;

  if (temperature === undefined || temperature === null) {
    return DEFAULT_TEMPERATURE;
  }

  const temp = typeof temperature === 'number' ? temperature : parseFloat(String(temperature));

  if (isNaN(temp)) {
    return DEFAULT_TEMPERATURE;
  }

  // Clamp between 0 and 2 (OpenAI/Anthropic limits)
  return Math.max(0, Math.min(2, temp));
}

/**
 * Validate prompt length to prevent abuse
 */
export function validatePromptLength(prompt: string): { valid: boolean; error?: string } {
  const MAX_PROMPT_LENGTH = 50000; // Characters
  const MAX_PROMPT_TOKENS_ESTIMATE = 12500; // Rough estimate (4 chars per token)

  if (!prompt) {
    return { valid: false, error: 'Prompt cannot be empty' };
  }

  if (prompt.length > MAX_PROMPT_LENGTH) {
    return {
      valid: false,
      error: `Prompt exceeds maximum length of ${MAX_PROMPT_LENGTH} characters`,
    };
  }

  // Rough token estimation
  const estimatedTokens = Math.ceil(prompt.length / 4);
  if (estimatedTokens > MAX_PROMPT_TOKENS_ESTIMATE) {
    return {
      valid: false,
      error: `Prompt likely exceeds token limit (estimated ${estimatedTokens} tokens)`,
    };
  }

  return { valid: true };
}

/**
 * Validate API key format (without exposing the actual key)
 */
export function validateApiKeyFormat(apiKey: string | null, provider: 'openai' | 'anthropic'): boolean {
  if (!apiKey) {
    return false;
  }

  // Basic format validation without logging the key
  switch (provider) {
    case 'openai':
      // OpenAI keys start with 'sk-' and are 51 characters
      return apiKey.startsWith('sk-') && apiKey.length >= 40;

    case 'anthropic':
      // Anthropic keys are typically longer
      return apiKey.length >= 30;

    default:
      return apiKey.length >= 20;
  }
}