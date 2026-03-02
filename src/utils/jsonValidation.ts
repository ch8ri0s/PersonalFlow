// SPDX-License-Identifier: EUPL-1.2
import { z } from 'zod';
import {
  handleNullInput,
  validateStringLength,
  parseJsonString,
  validateWithSchema,
} from './helpers/jsonParsing';

/**
 * Error thrown when JSON parsing fails
 */
export class JsonParseError extends Error {
  constructor(
    message: string,
    public readonly originalError?: Error,
    public readonly invalidData?: string
  ) {
    super(message);
    this.name = 'JsonParseError';
  }
}

/**
 * Error thrown when JSON schema validation fails
 */
export class JsonValidationError extends Error {
  constructor(
    message: string,
    public readonly validationErrors: z.ZodError,
    public readonly invalidData?: unknown
  ) {
    super(message);
    this.name = 'JsonValidationError';
  }
}

/**
 * Options for JSON parsing
 */
export interface JsonParseOptions {
  /** Whether to log parsing errors */
  logErrors?: boolean;
  /** Default value to return on parse failure */
  defaultValue?: unknown;
  /** Context for error logging */
  context?: string;
  /** Maximum string length to prevent DoS attacks */
  maxLength?: number;
}

/**
 * Common schemas for validation
 */
export const CommonSchemas = {
  /** Basic object schema */
  object: z.record(z.string(), z.unknown()),

  /** Empty object schema */
  emptyObject: z.object({}),

  /** Properties object used throughout company services */
  properties: z.record(z.string(), z.unknown()),

  /** Array of numbers (for embeddings) */
  numberArray: z.array(z.number()),

  /** Metadata object with common fields */
  metadata: z
    .object({
      custom_title: z.string().optional(),
      confidence_score: z.number().optional(),
      created_at: z.string().optional(),
      updated_at: z.string().optional(),
    })
    .catchall(z.unknown())
    .default({}),

  /** Employment properties */
  employmentProperties: z
    .object({
      title: z.string().optional(),
      start_date: z.string().optional(),
      end_date: z.string().optional(),
      department: z.string().optional(),
      location: z.string().optional(),
      is_current: z.boolean().optional(),
      confidence_score: z.number().optional(),
    })
    .catchall(z.unknown())
    .default({}),

  /** Company properties */
  companyProperties: z
    .object({
      industry: z.string().optional(),
      size: z.string().optional(),
      location: z.string().optional(),
      website: z.string().optional(),
      description: z.string().optional(),
      founded: z.string().optional(),
      confidence_score: z.number().optional(),
    })
    .catchall(z.unknown())
    .default({}),

  /** LLM extraction result */
  llmExtraction: z
    .object({
      company_name: z.string().optional(),
      industry: z.string().optional(),
      size: z.string().optional(),
      description: z.string().optional(),
      confidence: z.number().optional(),
    })
    .catchall(z.unknown())
    .default({}),
};

/**
 * Safe JSON parsing with validation
 */
export class SafeJsonParser {
  /**
   * Parse JSON string safely with optional schema validation
   */
  static parse<T>(
    jsonString: string | null | undefined,
    schema?: z.ZodSchema<T>,
    options: JsonParseOptions = {}
  ): T {
    const {
      logErrors = true,
      defaultValue,
      context = 'JSON parsing',
      maxLength = 1000000, // 1MB limit
    } = options;

    // Handle null/undefined input
    const nullResult = handleNullInput(jsonString, schema, defaultValue);
    if (nullResult !== null) {
      return nullResult;
    }

    // Check string length
    const lengthValid = this.checkStringLength(
      jsonString!,
      maxLength,
      logErrors,
      context,
      defaultValue
    );
    if (!lengthValid && defaultValue !== undefined) {
      return defaultValue as T;
    }

    // Parse and validate
    return this.parseAndValidate(
      jsonString!,
      schema,
      logErrors,
      context,
      defaultValue as T
    );
  }

  /**
   * Check string length to prevent DoS
   */
  private static checkStringLength(
    jsonString: string,
    maxLength: number,
    logErrors: boolean,
    context: string,
    defaultValue: unknown
  ): boolean {
    try {
      validateStringLength(
        jsonString,
        maxLength,
        logErrors,
        context,
        defaultValue
      );
      return true;
    } catch (error) {
      if (defaultValue === undefined) {
        throw error;
      }
      return false;
    }
  }

  /**
   * Parse JSON string and validate with schema
   */
  private static parseAndValidate<T>(
    jsonString: string,
    schema: z.ZodSchema<T> | undefined,
    logErrors: boolean,
    context: string,
    defaultValue: T
  ): T {
    // Parse JSON
    let parsed: unknown;
    try {
      parsed = parseJsonString(jsonString, logErrors, context, defaultValue);
    } catch (error) {
      if (defaultValue !== undefined) {
        return defaultValue;
      }
      throw error;
    }

    // Validate with schema if provided
    if (schema) {
      try {
        return validateWithSchema(
          parsed,
          schema,
          logErrors,
          context,
          defaultValue
        );
      } catch (error) {
        if (defaultValue !== undefined) {
          return defaultValue;
        }
        throw error;
      }
    }

    return parsed as T;
  }

  /**
   * Parse properties JSON with default fallback
   */
  static parseProperties(
    propertiesString: string | null | undefined,
    options: JsonParseOptions = {}
  ): Record<string, unknown> {
    return this.parse(
      propertiesString,
      undefined, // Don't use schema for now to avoid validation issues
      {
        context: 'properties parsing',
        defaultValue: {},
        ...options,
      }
    );
  }

  /**
   * Parse metadata JSON with default fallback
   */
  static parseMetadata(
    metadataString: string | null | undefined,
    options: JsonParseOptions = {}
  ): Record<string, unknown> {
    return this.parse(metadataString, CommonSchemas.metadata, {
      defaultValue: {},
      context: 'metadata parsing',
      ...options,
    });
  }

  /**
   * Parse employment properties with validation
   */
  static parseEmploymentProperties(
    propertiesString: string | null | undefined,
    options: JsonParseOptions = {}
  ): Record<string, unknown> {
    return this.parse(propertiesString, CommonSchemas.employmentProperties, {
      defaultValue: {},
      context: 'employment properties parsing',
      ...options,
    });
  }

  /**
   * Parse company properties with validation
   */
  static parseCompanyProperties(
    propertiesString: string | null | undefined,
    options: JsonParseOptions = {}
  ): Record<string, unknown> {
    return this.parse(propertiesString, CommonSchemas.companyProperties, {
      defaultValue: {},
      context: 'company properties parsing',
      ...options,
    });
  }

  /**
   * Parse embedding vectors (array of numbers)
   */
  static parseEmbedding(
    embeddingString: string | null | undefined,
    options: JsonParseOptions = {}
  ): number[] {
    return this.parse(embeddingString, CommonSchemas.numberArray, {
      defaultValue: [],
      context: 'embedding vector parsing',
      ...options,
    });
  }

  /**
   * Parse LLM extraction results
   */
  static parseLLMExtraction(
    extractionString: string | null | undefined,
    options: JsonParseOptions = {}
  ): Record<string, unknown> {
    return this.parse(extractionString, CommonSchemas.llmExtraction, {
      defaultValue: {},
      context: 'LLM extraction parsing',
      ...options,
    });
  }

  /**
   * Try to parse JSON safely, returning null on failure
   */
  static tryParse<T>(
    jsonString: string | null | undefined,
    schema?: z.ZodSchema<T>
  ): T | null {
    try {
      return this.parse(jsonString, schema, { logErrors: false });
    } catch {
      return null;
    }
  }

  /**
   * Validate that a string is safe JSON (no security issues)
   */
  static validateJsonSafety(jsonString: string): void {
    // Check for potential security issues
    const securityPatterns = [
      /__proto__/i,
      /constructor/i,
      /prototype/i,
      /function\s*\(/i,
      /javascript:/i,
      /vbscript:/i,
      /on\w+\s*=/i, // event handlers
      /<script/i,
      /eval\s*\(/i,
      /setTimeout\s*\(/i,
      /setInterval\s*\(/i,
    ];

    for (const pattern of securityPatterns) {
      if (pattern.test(jsonString)) {
        throw new JsonParseError(
          `Potentially unsafe JSON content detected: ${pattern.source}`,
          undefined,
          jsonString.substring(0, 100) + '...'
        );
      }
    }

    // Basic JSON structure validation
    const trimmed = jsonString.trim();
    if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
      throw new JsonParseError(
        'JSON must start with { or [',
        undefined,
        trimmed.substring(0, 50)
      );
    }
  }

  /**
   * Parse JSON with security validation
   */
  static parseSecure<T>(
    jsonString: string | null | undefined,
    schema?: z.ZodSchema<T>,
    options: JsonParseOptions = {}
  ): T {
    if (jsonString) {
      this.validateJsonSafety(jsonString);
    }
    return this.parse(jsonString, schema, options);
  }
}

// Export convenient aliases
export const parseJson = SafeJsonParser.parse.bind(SafeJsonParser);
export const parseProperties =
  SafeJsonParser.parseProperties.bind(SafeJsonParser);
export const parseMetadata = SafeJsonParser.parseMetadata.bind(SafeJsonParser);
export const parseEmploymentProperties =
  SafeJsonParser.parseEmploymentProperties.bind(SafeJsonParser);
export const parseCompanyProperties =
  SafeJsonParser.parseCompanyProperties.bind(SafeJsonParser);
export const parseEmbedding =
  SafeJsonParser.parseEmbedding.bind(SafeJsonParser);
export const parseLLMExtraction =
  SafeJsonParser.parseLLMExtraction.bind(SafeJsonParser);
export const tryParseJson = SafeJsonParser.tryParse.bind(SafeJsonParser);
export const parseJsonSecure = SafeJsonParser.parseSecure.bind(SafeJsonParser);
