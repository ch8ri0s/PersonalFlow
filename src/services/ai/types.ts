/**
 * AI Service Types and Configuration
 *
 * Centralized type definitions for the AI service modules
 */

import type { Contact } from '../../types/database';
import type { ServiceResult } from '../../types/services';

/**
 * Supported AI providers
 */
export enum AIProvider {
  OPENAI = 'openai',
  ANTHROPIC = 'anthropic',
  LOCAL = 'local',
}

/**
 * AI model configuration
 */
export interface AIModelConfig {
  provider: AIProvider;
  model: string;
  temperature?: number;
  maxTokens?: number;
  topP?: number;
}

/**
 * API key configuration
 */
export interface APIKeyConfig {
  openai?: string | null;
  anthropic?: string | null;
}

/**
 * AI service configuration
 */
export interface AIConfiguration {
  enabled: boolean;
  defaultProvider: AIProvider;
  apiKeys: APIKeyConfig;
  modelMap: {
    openai: string;
    anthropic: string;
    local?: string;
  };
  deduplication: {
    temperature: number;
    maxTokens: number;
  };
  enhancement: {
    temperature: number;
    maxTokens: number;
  };
  circuitBreaker?: {
    maxFailures: number;
    resetTimeout: number;
  };
}

/**
 * Default AI configuration
 */
export const DEFAULT_AI_CONFIG: AIConfiguration = {
  enabled: true,
  defaultProvider: AIProvider.LOCAL,
  apiKeys: {
    openai: null,
    anthropic: null,
  },
  modelMap: {
    openai: 'gpt-4',
    anthropic: 'claude-3-haiku-20240307',
    local: 'default',
  },
  deduplication: {
    temperature: 0.3,
    maxTokens: 500,
  },
  enhancement: {
    temperature: 0.7,
    maxTokens: 1000,
  },
  circuitBreaker: {
    maxFailures: 3,
    resetTimeout: 60000,
  },
};

/**
 * OpenAI API response structure
 */
export interface OpenAIResponse {
  choices: Array<{
    message: {
      content: string;
      role?: string;
    };
    finish_reason?: string;
    index?: number;
  }>;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
  error?: {
    message: string;
    type?: string;
    code?: string;
  };
}

/**
 * Anthropic API response structure
 */
export interface AnthropicResponse {
  content: Array<{
    text: string;
    type?: string;
  }>;
  usage?: {
    input_tokens: number;
    output_tokens: number;
  };
  error?: {
    message: string;
    type?: string;
  };
}

/**
 * Generic AI generation options
 */
export interface AIGenerationOptions {
  provider?: AIProvider;
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  useLocal?: boolean;
  feature?: string;
  metadata?: Record<string, any>;
  tags?: string[];
  contactId?: string;
  queueIfRateLimited?: boolean;
  timeout?: number; // Request timeout in milliseconds
}

/**
 * AI response with metadata
 */
export interface AIResponse {
  response: string;
  metadata: {
    model: string;
    provider: string;
    latencyMs: number;
    tokenUsage: {
      input: number;
      output: number;
      total: number;
    };
    cost: number;
  };
}

/**
 * Token usage tracking
 */
export interface TokenUsage {
  input: number;
  output: number;
  total: number;
}

/**
 * Cost calculation configuration
 */
export interface CostConfig {
  openai: {
    gpt4: {
      input: number; // per 1000 tokens
      output: number; // per 1000 tokens
    };
    gpt35: {
      input: number;
      output: number;
    };
  };
  anthropic: {
    claude3: {
      input: number;
      output: number;
    };
    haiku: {
      input: number;
      output: number;
    };
  };
}

/**
 * Default cost configuration (USD per 1000 tokens)
 */
export const DEFAULT_COST_CONFIG: CostConfig = {
  openai: {
    gpt4: {
      input: 0.03,
      output: 0.06,
    },
    gpt35: {
      input: 0.001,
      output: 0.002,
    },
  },
  anthropic: {
    claude3: {
      input: 0.015,
      output: 0.075,
    },
    haiku: {
      input: 0.00025,
      output: 0.00125,
    },
  },
};

/**
 * Note interface for summarization
 */
export interface Note {
  id: string;
  contact_id: string;
  content: string;
  created_at: string;
  updated_at: string;
}

/**
 * Duplicate check result
 */
export interface DuplicateCheckResult {
  hasDuplicates: boolean;
  confidence: number;
  possibleDuplicates: Array<{
    id: string;
    name: string;
    email: string;
    phone: string;
    company: string;
    confidence: number;
    matchingFields: string[];
  }>;
  reasoning: string;
}

/**
 * Template type enumeration
 */
export enum TemplateType {
  INTRODUCTION = 'introduction',
  FOLLOW_UP = 'followUp',
  MEETING = 'meeting',
  PROPOSAL = 'proposal',
}

/**
 * Email template request
 */
export interface EmailTemplateRequest {
  contact: Contact;
  purpose: string;
  templateType?: TemplateType;
}

/**
 * Summary request
 */
export interface SummaryRequest {
  content?: string;
  contact?: Contact;
  notes?: Note[];
}

/**
 * AI error types
 */
export enum AIErrorType {
  PROVIDER_ERROR = 'PROVIDER_ERROR',
  RATE_LIMIT = 'RATE_LIMIT',
  INVALID_KEY = 'INVALID_KEY',
  NETWORK_ERROR = 'NETWORK_ERROR',
  PARSING_ERROR = 'PARSING_ERROR',
  CONFIGURATION_ERROR = 'CONFIGURATION_ERROR',
  TIMEOUT = 'TIMEOUT',
}

/**
 * AI error class
 */
export class AIError extends Error {
  constructor(
    message: string,
    public type: AIErrorType,
    public provider?: AIProvider,
    public details?: any
  ) {
    super(message);
    this.name = 'AIError';
  }
}

/**
 * Provider client interface
 */
export interface AIProviderClient {
  generate(prompt: string, options?: AIGenerationOptions): Promise<ServiceResult<AIResponse>>;
  validateConfiguration(): Promise<boolean>;
  getModelName(): string;
  getProvider(): AIProvider;
}

/**
 * Metrics event data
 */
export interface AIMetricsEvent {
  provider: string;
  model: string;
  feature: string;
  latencyMs: number;
  tokenUsage: TokenUsage;
  cost: number;
  success: boolean;
  error?: string;
  metadata?: Record<string, any>;
}