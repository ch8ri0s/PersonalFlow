import Joi from 'joi';
import type { EntityType } from '../../services/kg/EntityService';
import type { RelationType } from '../../services/kg/RelationshipService';

// Common validation schemas
export const idSchema = Joi.string().uuid().required();
export const optionalIdSchema = Joi.string().uuid().optional();
export const entityTypeSchema = Joi.string()
  .valid(
    'User',
    'Contact',
    'Company',
    'Tag',
    'Email',
    'Phone',
    'SocialProfile',
    'Meeting',
    'Call',
    'Note',
    'Activity',
    'Setting',
    'Preference',
    'Consent',
    'Integration',
    'VideoConferencePlatform',
    'EmailProvider'
  )
  .required();

export const relationTypeSchema = Joi.string()
  .valid(
    'has_email',
    'has_phone',
    'has_social_profile',
    'works_at',
    'reports_to',
    'manages',
    'subsidiary_of',
    'partner_with',
    'competitor_of',
    'participated_in',
    'organized',
    'invited_to',
    'tagged_with',
    'categorized_as',
    'configured_for',
    'prefers',
    'related_to',
    'associated_with',
    'derived_from'
  )
  .required();

// Entity validation schemas
export const createEntitySchema = Joi.object({
  type: entityTypeSchema,
  name: Joi.string().min(1).max(255).optional(),
  data: Joi.object().required(),
  confidence: Joi.number().min(0).max(1).optional(),
  source: Joi.string().max(50).optional(),
  userId: optionalIdSchema,
});

export const updateEntitySchema = Joi.object({
  id: idSchema,
  name: Joi.string().min(1).max(255).optional(),
  data: Joi.object().optional(),
  confidence: Joi.number().min(0).max(1).optional(),
  userId: optionalIdSchema,
});

export const queryEntitySchema = Joi.object({
  type: entityTypeSchema.optional(),
  name: Joi.string().max(255).optional(),
  properties: Joi.object().optional(),
  is_current: Joi.boolean().optional(),
  limit: Joi.number().integer().min(1).max(1000).optional(),
  offset: Joi.number().integer().min(0).optional(),
});

// Relationship validation schemas
export const createRelationSchema = Joi.object({
  from: idSchema,
  to: idSchema,
  type: relationTypeSchema,
  properties: Joi.object().optional(),
  strength: Joi.number().min(0).max(1).optional(),
  confidence: Joi.number().min(0).max(1).optional(),
  source: Joi.string().max(50).optional(),
  userId: optionalIdSchema,
});

export const queryRelationSchema = Joi.object({
  from_entity_id: optionalIdSchema,
  to_entity_id: optionalIdSchema,
  relation_type: relationTypeSchema.optional(),
  is_current: Joi.boolean().optional(),
  limit: Joi.number().integer().min(1).max(1000).optional(),
  offset: Joi.number().integer().min(0).optional(),
});

// Search validation schemas
export const searchSchema = Joi.object({
  query: Joi.string().min(1).max(500).required(),
  entity_types: Joi.array().items(entityTypeSchema).optional(),
  limit: Joi.number().integer().min(1).max(1000).optional().default(50),
  offset: Joi.number().integer().min(0).optional().default(0),
  include_relations: Joi.boolean().optional().default(false),
  confidence_threshold: Joi.number().min(0).max(1).optional().default(0.1),
});

export const findByPropertySchema = Joi.object({
  entity_type: entityTypeSchema,
  property_path: Joi.string()
    .pattern(/^[a-zA-Z0-9_.-]+$/)
    .required(),
  value: Joi.any().required(),
});

// User validation schemas
export const createUserSchema = Joi.object({
  username: Joi.string().alphanum().min(3).max(30).required(),
  email: Joi.string().email().required(),
  full_name: Joi.string().max(100).optional(),
  password_hash: Joi.string().min(8).required(),
  avatar_url: Joi.string().uri().optional(),
  timezone: Joi.string().max(50).optional(),
  locale: Joi.string().max(10).optional(),
  metadata: Joi.object().optional(),
});

export const authenticateSchema = Joi.object({
  username: Joi.string().required(),
  passwordHash: Joi.string().required(),
});

export const sessionSchema = Joi.object({
  user_id: idSchema,
  session_token: Joi.string().optional(),
  expires_at: Joi.date().optional(),
  metadata: Joi.object().optional(),
});

// Settings validation schemas
export const settingKeyValueSchema = Joi.object({
  key: Joi.string()
    .pattern(/^[a-zA-Z0-9_.-]+$/)
    .required(),
  value: Joi.any().required(),
  category: Joi.string().max(50).optional(),
  user_id: optionalIdSchema,
});

export const preferencesSchema = Joi.object({
  category: Joi.string().max(50).required(),
  preferences: Joi.object().required(),
  user_id: optionalIdSchema,
});

export const consentSchema = Joi.object({
  consent_type: Joi.string().max(100).required(),
  granted: Joi.boolean().required(),
  purpose: Joi.string().max(500).optional(),
  user_id: optionalIdSchema,
});

// Workflow validation schemas
export const workflowActionSchema = Joi.object({
  action: Joi.string()
    .valid(
      'create_contact',
      'update_contact',
      'delete_contact',
      'merge_contacts',
      'deduplicate_contacts',
      'create_company',
      'update_company',
      'import_contacts',
      'export_contacts'
    )
    .required(),
  data: Joi.object().required(),
  options: Joi.object().optional(),
});

/**
 * Validation middleware function
 */
export function validateInput<T = any>(
  schema: Joi.Schema,
  data: any
): { isValid: boolean; error?: string; validatedData?: T } {
  const { error, value } = schema.validate(data, {
    abortEarly: false,
    stripUnknown: true,
    convert: true,
  });

  if (error) {
    const errorMessage = error.details
      .map((detail) => detail.message)
      .join(', ');
    return { isValid: false, error: `Validation error: ${errorMessage}` };
  }

  return { isValid: true, validatedData: value as T };
}

/**
 * IPC Handler validation decorator
 */
export function withValidation<TInput = any, TOutput = any>(
  schema: Joi.Schema,
  handler: (validatedInput: TInput) => Promise<TOutput>
) {
  return async (event: any, input: any): Promise<TOutput> => {
    const validation = validateInput<TInput>(schema, input);

    if (!validation.isValid) {
      throw new Error(validation.error);
    }

    return handler(validation.validatedData!);
  };
}

// Common validation patterns
export const paginationSchema = Joi.object({
  limit: Joi.number().integer().min(1).max(1000).optional().default(50),
  offset: Joi.number().integer().min(0).optional().default(0),
});

export const confidenceSchema = Joi.number()
  .min(0)
  .max(1)
  .optional()
  .default(1.0);
export const strengthSchema = Joi.number()
  .min(0)
  .max(1)
  .optional()
  .default(0.5);

/**
 * Sanitize string input to prevent injection attacks
 */
export function sanitizeString(input: string): string {
  if (typeof input !== 'string') {
    throw new Error('Input must be a string');
  }

  // Remove potentially dangerous characters
  return input.replace(/[<>'";\\\x00-\x1f\x7f-\x9f]/g, '');
}

/**
 * Sanitize object for logging (remove sensitive data)
 */
export function sanitizeForLogging(obj: any): any {
  const sensitiveFields = [
    'password',
    'password_hash',
    'token',
    'session_token',
    'api_key',
    'secret',
  ];

  if (typeof obj !== 'object' || obj === null) {
    return obj;
  }

  const sanitized = { ...obj };

  for (const field of sensitiveFields) {
    if (field in sanitized) {
      sanitized[field] = '[REDACTED]';
    }
  }

  return sanitized;
}
