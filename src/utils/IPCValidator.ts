/**
 * IPC Input Validator
 * 
 * Comprehensive input validation and sanitization for IPC handlers
 * to prevent injection attacks and ensure data integrity.
 */

import { z, ZodError, ZodSchema } from 'zod';
import { ServiceResult } from '../types/services';
import { ServiceResultBuilder } from './ServiceResultBuilder';
import { logger } from './logger';
import { SecurityService } from '../services/SecurityService';

export interface ValidationResult<T> {
  valid: boolean;
  data?: T;
  errors?: string[];
  sanitized?: T;
}

export interface ValidationOptions {
  strict?: boolean;
  sanitize?: boolean;
  maxDepth?: number;
  maxLength?: number;
  allowedDomains?: string[];
  allowedProtocols?: string[];
  customValidators?: Record<string, (value: any) => boolean>;
}

export class IPCValidator {
  private static securityService: SecurityService | null = null;
  private static readonly DEFAULT_MAX_STRING_LENGTH = 10000;
  private static readonly DEFAULT_MAX_ARRAY_LENGTH = 1000;
  private static readonly DEFAULT_MAX_OBJECT_DEPTH = 10;
  private static readonly DANGEROUS_PATTERNS = [
    /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
    /javascript:/gi,
    /on\w+\s*=/gi,
    /<iframe/gi,
    /<object/gi,
    /<embed/gi,
    /eval\(/gi,
    /Function\(/gi,
    /\.constructor\(/gi,
    /__proto__/g,
    /prototype\[/g
  ];

  /**
   * Initialize validator with security service
   */
  static initialize(securityService: SecurityService): void {
    this.securityService = securityService;
  }

  // ==================== Common Validation Schemas ====================

  /**
   * Email validation schema
   */
  static readonly emailSchema = z.string()
    .email('Invalid email format')
    .max(254, 'Email address too long')
    .transform(email => email.toLowerCase().trim());

  /**
   * Password validation schema
   */
  static readonly passwordSchema = z.string()
    .min(12, 'Password must be at least 12 characters')
    .max(128, 'Password too long')
    .regex(/[A-Z]/, 'Password must contain uppercase letter')
    .regex(/[a-z]/, 'Password must contain lowercase letter')
    .regex(/[0-9]/, 'Password must contain number')
    .regex(/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/, 'Password must contain special character');

  /**
   * UUID validation schema
   */
  static readonly uuidSchema = z.string()
    .uuid('Invalid UUID format');

  /**
   * URL validation schema
   */
  static readonly urlSchema = z.string()
    .url('Invalid URL format')
    .refine(url => {
      try {
        const parsed = new URL(url);
        return ['http:', 'https:'].includes(parsed.protocol);
      } catch {
        return false;
      }
    }, 'Only HTTP(S) URLs allowed');

  /**
   * Date string validation schema
   */
  static readonly dateSchema = z.string()
    .datetime('Invalid date format');

  /**
   * Phone number validation schema
   */
  static readonly phoneSchema = z.string()
    .regex(/^\+?[1-9]\d{1,14}$/, 'Invalid phone number format');

  // ==================== Authentication Schemas ====================

  /**
   * Sign in credentials validation
   */
  static readonly signInSchema = z.object({
    email: this.emailSchema,
    password: z.string().min(1, 'Password required'),
    method: z.enum(['password', 'oauth', 'biometric']),
    rememberMe: z.boolean().optional(),
    oauthProvider: z.enum(['google', 'github', 'microsoft']).optional(),
    twoFactorCode: z.string().length(6).optional()
  }).strict();

  /**
   * Sign up data validation
   */
  static readonly signUpSchema = z.object({
    email: this.emailSchema,
    password: this.passwordSchema,
    firstName: z.string().min(1).max(50).transform(s => this.sanitizeString(s)),
    lastName: z.string().min(1).max(50).transform(s => this.sanitizeString(s)),
    privacyConsent: z.literal(true, {
      errorMap: () => ({ message: 'Privacy consent required' })
    }),
    termsAcceptance: z.literal(true, {
      errorMap: () => ({ message: 'Terms acceptance required' })
    }),
    dataProcessingConsent: z.boolean().optional(),
    marketingConsent: z.boolean().optional(),
    privacyConsents: z.record(z.boolean()).optional()
  }).strict();

  /**
   * Feature access request validation
   */
  static readonly featureAccessSchema = z.object({
    featureType: z.string().min(1).max(100),
    dataProcessingRequired: z.boolean().optional(),
    userId: z.string().optional()
  }).strict();

  /**
   * Subscription upgrade validation
   */
  static readonly subscriptionUpgradeSchema = z.object({
    newTier: z.enum(['free', 'premium', 'enterprise']),
    paymentMethodId: z.string().optional(),
    billingCycle: z.enum(['monthly', 'yearly']).optional()
  }).strict();

  // ==================== Validation Methods ====================

  /**
   * Validate input against schema
   */
  static async validate<T>(
    input: unknown,
    schema: ZodSchema<T>,
    options?: ValidationOptions
  ): Promise<ServiceResult<T>> {
    try {
      // Deep clone to avoid modifying original
      const clonedInput = this.deepClone(input);
      
      // Check for dangerous patterns first
      if (this.containsDangerousPatterns(clonedInput)) {
        return ServiceResultBuilder.error('Input contains potentially dangerous content');
      }

      // Validate structure depth
      if (!this.validateDepth(clonedInput, options?.maxDepth)) {
        return ServiceResultBuilder.error('Input structure too deep');
      }

      // Parse with schema
      const result = await schema.parseAsync(clonedInput);
      
      // Additional sanitization if requested
      const sanitized = options?.sanitize ? this.sanitizeData(result) : result;
      
      return ServiceResultBuilder.success(sanitized);
    } catch (error) {
      if (error instanceof ZodError) {
        const errors = error.errors.map(e => `${e.path.join('.')}: ${e.message}`);
        logger.warn('Validation failed', { errors });
        return ServiceResultBuilder.error(`Validation failed: ${errors.join(', ')}`);
      }
      
      logger.error('Unexpected validation error', { error });
      return ServiceResultBuilder.error('Validation error occurred');
    }
  }

  /**
   * Sanitize string input
   */
  static sanitizeString(input: string): string {
    if (!input || typeof input !== 'string') {
      return '';
    }

    // Remove null bytes
    let sanitized = input.replace(/\0/g, '');
    
    // Remove control characters except tabs and newlines
    sanitized = sanitized.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
    
    // Escape HTML entities
    sanitized = sanitized
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;')
      .replace(/\//g, '&#x2F;');
    
    // Trim whitespace
    sanitized = sanitized.trim();
    
    // Limit length
    if (sanitized.length > this.DEFAULT_MAX_STRING_LENGTH) {
      sanitized = sanitized.substring(0, this.DEFAULT_MAX_STRING_LENGTH);
    }
    
    return sanitized;
  }

  /**
   * Sanitize object recursively
   */
  static sanitizeData<T>(data: T): T {
    if (data === null || data === undefined) {
      return data;
    }

    if (typeof data === 'string') {
      return this.sanitizeString(data) as any;
    }

    if (Array.isArray(data)) {
      return data.slice(0, this.DEFAULT_MAX_ARRAY_LENGTH)
        .map(item => this.sanitizeData(item)) as any;
    }

    if (typeof data === 'object') {
      const sanitized: any = {};
      const entries = Object.entries(data as any);
      
      for (let i = 0; i < Math.min(entries.length, 1000); i++) {
        const [key, value] = entries[i];
        
        // Skip dangerous keys
        if (this.isDangerousKey(key)) {
          continue;
        }
        
        // Sanitize key and value
        const sanitizedKey = this.sanitizeString(key);
        sanitized[sanitizedKey] = this.sanitizeData(value);
      }
      
      return sanitized;
    }

    return data;
  }

  /**
   * Check for dangerous patterns in input
   */
  private static containsDangerousPatterns(data: any): boolean {
    const jsonString = JSON.stringify(data);
    
    return this.DANGEROUS_PATTERNS.some(pattern => pattern.test(jsonString));
  }

  /**
   * Validate object depth
   */
  private static validateDepth(
    data: any,
    maxDepth: number = this.DEFAULT_MAX_OBJECT_DEPTH,
    currentDepth: number = 0
  ): boolean {
    if (currentDepth > maxDepth) {
      return false;
    }

    if (data === null || data === undefined) {
      return true;
    }

    if (typeof data !== 'object') {
      return true;
    }

    if (Array.isArray(data)) {
      return data.every(item => this.validateDepth(item, maxDepth, currentDepth + 1));
    }

    return Object.values(data).every(value => 
      this.validateDepth(value, maxDepth, currentDepth + 1)
    );
  }

  /**
   * Check if key is potentially dangerous
   */
  private static isDangerousKey(key: string): boolean {
    const dangerous = [
      '__proto__',
      'constructor',
      'prototype',
      'eval',
      'Function',
      'setTimeout',
      'setInterval',
      'setImmediate'
    ];
    
    return dangerous.includes(key) || key.startsWith('$$');
  }

  /**
   * Deep clone object safely
   */
  private static deepClone<T>(obj: T): T {
    if (obj === null || obj === undefined) {
      return obj;
    }

    if (obj instanceof Date) {
      return new Date(obj.getTime()) as any;
    }

    if (obj instanceof Array) {
      return obj.map(item => this.deepClone(item)) as any;
    }

    if (typeof obj === 'object') {
      const cloned: any = {};
      
      for (const key in obj) {
        if (obj.hasOwnProperty(key) && !this.isDangerousKey(key)) {
          cloned[key] = this.deepClone(obj[key]);
        }
      }
      
      return cloned;
    }

    return obj;
  }

  // ==================== Specialized Validators ====================

  /**
   * Validate file path (prevent directory traversal)
   */
  static validateFilePath(path: string): boolean {
    const dangerous = [
      '..',
      '~',
      '\0',
      '|',
      '>',
      '<',
      '&',
      ';',
      '$',
      '`',
      '\n',
      '\r'
    ];
    
    return !dangerous.some(pattern => path.includes(pattern));
  }

  /**
   * Validate SQL input (basic protection)
   */
  static validateSQLInput(input: string): boolean {
    const sqlInjectionPatterns = [
      /(\b(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC|EXECUTE|UNION|FROM|WHERE|ORDER BY|GROUP BY|HAVING)\b)/gi,
      /(\-\-|\/\*|\*\/|xp_|sp_|0x)/gi,
      /(;|\||&&|\|\|)/g
    ];
    
    return !sqlInjectionPatterns.some(pattern => pattern.test(input));
  }

  /**
   * Validate JSON string
   */
  static validateJSON(jsonString: string): ValidationResult<any> {
    try {
      const parsed = JSON.parse(jsonString);
      
      if (this.containsDangerousPatterns(parsed)) {
        return {
          valid: false,
          errors: ['JSON contains potentially dangerous content']
        };
      }
      
      return {
        valid: true,
        data: parsed,
        sanitized: this.sanitizeData(parsed)
      };
    } catch (error) {
      return {
        valid: false,
        errors: ['Invalid JSON format']
      };
    }
  }

  /**
   * Validate and sanitize HTML content
   */
  static sanitizeHTML(html: string): string {
    // Remove all script tags and their content
    let clean = html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
    
    // Remove all style tags and their content
    clean = clean.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');
    
    // Remove on* event handlers
    clean = clean.replace(/\s*on\w+\s*=\s*["'][^"']*["']/gi, '');
    clean = clean.replace(/\s*on\w+\s*=\s*[^\s>]*/gi, '');
    
    // Remove javascript: protocol
    clean = clean.replace(/javascript:/gi, '');
    
    // Remove dangerous tags
    const dangerousTags = ['iframe', 'object', 'embed', 'applet', 'meta', 'link', 'base'];
    dangerousTags.forEach(tag => {
      const regex = new RegExp(`<${tag}\\b[^<]*(?:(?!<\\/${tag}>)<[^<]*)*<\\/${tag}>`, 'gi');
      clean = clean.replace(regex, '');
      clean = clean.replace(new RegExp(`<${tag}\\b[^>]*>`, 'gi'), '');
    });
    
    return clean;
  }

  /**
   * Create custom validator for specific use case
   */
  static createCustomValidator<T>(
    schema: ZodSchema<T>,
    additionalChecks?: (data: T) => boolean | string
  ): (input: unknown) => Promise<ServiceResult<T>> {
    return async (input: unknown) => {
      const baseResult = await this.validate(input, schema, { sanitize: true });
      
      if (!baseResult.success) {
        return baseResult;
      }
      
      if (additionalChecks) {
        const checkResult = additionalChecks(baseResult.data);
        
        if (typeof checkResult === 'string') {
          return ServiceResultBuilder.error(checkResult);
        }
        
        if (!checkResult) {
          return ServiceResultBuilder.error('Additional validation failed');
        }
      }
      
      return baseResult;
    };
  }

  /**
   * Batch validate multiple inputs
   */
  static async batchValidate<T>(
    inputs: unknown[],
    schema: ZodSchema<T>,
    options?: ValidationOptions
  ): Promise<ServiceResult<T[]>> {
    const results: T[] = [];
    const errors: string[] = [];
    
    for (let i = 0; i < inputs.length; i++) {
      const result = await this.validate(inputs[i], schema, options);
      
      if (result.success) {
        results.push(result.data);
      } else {
        errors.push(`Item ${i}: ${result.error}`);
      }
    }
    
    if (errors.length > 0) {
      return ServiceResultBuilder.error(`Batch validation failed: ${errors.join('; ')}`);
    }
    
    return ServiceResultBuilder.success(results);
  }
}

// Export validation schemas for easy import
export const ValidationSchemas = {
  email: IPCValidator.emailSchema,
  password: IPCValidator.passwordSchema,
  uuid: IPCValidator.uuidSchema,
  url: IPCValidator.urlSchema,
  date: IPCValidator.dateSchema,
  phone: IPCValidator.phoneSchema,
  signIn: IPCValidator.signInSchema,
  signUp: IPCValidator.signUpSchema,
  featureAccess: IPCValidator.featureAccessSchema,
  subscriptionUpgrade: IPCValidator.subscriptionUpgradeSchema
};

export default IPCValidator;