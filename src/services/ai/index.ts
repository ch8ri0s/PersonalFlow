/**
 * AI Service Module Exports
 *
 * This module exports all the decomposed AI service components
 * for easy importing and backward compatibility.
 */

// Type definitions and configuration
export * from './types';

// Core modules
export { AIProviderManager } from './AIProviderManager';
export { OpenAIClient } from './OpenAIClient';
export { AnthropicClient } from './AnthropicClient';
export { AIPromptBuilder } from './AIPromptBuilder';
export { AIResponseParser } from './AIResponseParser';
export { AIMetricsTracker } from './AIMetricsTracker';

// Re-export commonly used types for convenience
export type {
  AIProvider,
  AIConfiguration,
  AIGenerationOptions,
  AIResponse,
  TokenUsage,
  DuplicateCheckResult,
  EmailTemplateRequest,
  SummaryRequest,
  Note,
  TemplateType,
  AIMetricsEvent,
  AIProviderClient,
} from './types';

export {
  DEFAULT_AI_CONFIG,
  DEFAULT_COST_CONFIG,
  AIErrorType,
  AIError,
} from './types';