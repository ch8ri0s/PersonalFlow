/**
 * Zod Validation Schemas for IPC Handlers
 * Provides type-safe validation for all handler inputs
 */
import { z } from 'zod';

// ===== COMMON SCHEMAS =====
export const uuidSchema = z.string().uuid();
export const emailSchema = z.string().email();
export const dateSchema = z.union([z.string().datetime(), z.date()]);

// ===== ENTITY TYPE SCHEMAS =====
export const entityTypeSchema = z.enum([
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
]);

// ===== ENTITY OPERATION SCHEMAS =====
export const entityCreateSchema = z.object({
  type: entityTypeSchema,
  data: z.record(z.string(), z.any()) // Will be validated based on entity type
});

export const entityGetSchema = z.object({
  id: uuidSchema
});

export const entityUpdateSchema = z.object({
  id: uuidSchema,
  data: z.record(z.string(), z.any())
});

export const entityDeleteSchema = z.object({
  id: uuidSchema
});

export const entitySearchSchema = z.object({
  type: entityTypeSchema.optional(),
  query: z.string().optional(),
  properties: z.record(z.string(), z.any()).optional(),
  limit: z.number().int().positive().max(1000).optional().default(100),
  offset: z.number().int().nonnegative().optional().default(0)
});

// ===== RELATIONSHIP OPERATION SCHEMAS =====
export const relationTypeSchema = z.enum([
  'has_email',
  'has_phone',
  'has_social_profile',
  'works_at',
  'participated_in',
  'tagged_with',
  'part_of',
  'has_setting',
  'has_preference',
  'has_consent',
  'has_integration'
]);

export const relationCreateSchema = z.object({
  from_entity_id: uuidSchema,
  to_entity_id: uuidSchema,
  type: relationTypeSchema,
  properties: z.record(z.string(), z.any()).optional()
});

export const relationGetSchema = z.object({
  from_entity_id: uuidSchema.optional(),
  to_entity_id: uuidSchema.optional(),
  type: relationTypeSchema.optional()
});

export const relationDeleteSchema = z.object({
  id: uuidSchema
});

export const relationTraverseSchema = z.object({
  entity_id: uuidSchema,
  relation_type: relationTypeSchema.optional(),
  depth: z.number().int().min(1).max(5).optional().default(1),
  direction: z.enum(['outgoing', 'incoming', 'both']).optional().default('both')
});

// ===== SEARCH OPERATION SCHEMAS =====
export const searchByNameSchema = z.object({
  name: z.string().min(1),
  entity_type: entityTypeSchema.optional(),
  limit: z.number().int().positive().max(100).optional().default(10)
});

export const searchByEmailSchema = z.object({
  email: emailSchema,
  include_related: z.boolean().optional().default(true)
});

export const searchSemanticSchema = z.object({
  query: z.string().min(1),
  entity_types: z.array(entityTypeSchema).optional(),
  limit: z.number().int().positive().max(100).optional().default(10),
  threshold: z.number().min(0).max(1).optional().default(0.7)
});

export const searchDuplicatesSchema = z.object({
  entity_type: entityTypeSchema,
  properties: z.record(z.string(), z.any()),
  threshold: z.number().min(0).max(1).optional().default(0.8)
});

export const searchByPhoneSchema = z.object({
  phone: z.string().min(1),
  include_related: z.boolean().optional().default(true)
});

export const searchFullTextSchema = z.object({
  query: z.string().min(1),
  entityTypes: z.array(entityTypeSchema).optional(),
  limit: z.number().int().positive().max(100).optional().default(10)
});

// ===== WORKFLOW OPERATION SCHEMAS =====
export const workflowCreateContactSchema = z.object({
  first_name: z.string().min(1),
  last_name: z.string().min(1),
  email: emailSchema.optional(),
  phone: z.string().optional(),
  company_name: z.string().optional(),
  tags: z.array(z.string()).optional()
});

export const workflowImportContactsSchema = z.object({
  source: z.enum(['csv', 'vcard', 'linkedin', 'gmail']),
  data: z.union([
    z.string(), // CSV or vCard text
    z.array(z.record(z.string(), z.any())) // Parsed data
  ]),
  merge_duplicates: z.boolean().optional().default(true)
});

export const workflowMergeContactsSchema = z.object({
  primary_id: uuidSchema,
  duplicate_ids: z.array(uuidSchema).min(1)
});

// ===== SETTINGS OPERATION SCHEMAS =====
export const settingsGetSchema = z.object({
  key: z.string().min(1),
  user_id: uuidSchema.optional()
});

export const settingsUpdateSchema = z.object({
  key: z.string().min(1),
  value: z.any(),
  user_id: uuidSchema.optional()
});

export const settingsBatchUpdateSchema = z.object({
  settings: z.array(z.object({
    key: z.string().min(1),
    value: z.any()
  })),
  user_id: uuidSchema.optional()
});

// ===== USER OPERATION SCHEMAS =====
export const userCreateSchema = z.object({
  email: emailSchema,
  name: z.string().min(1),
  password: z.string().min(8).optional(), // Optional for OAuth users
  auth_provider: z.enum(['local', 'google', 'linkedin']).optional().default('local')
});

export const userAuthenticateSchema = z.object({
  email: emailSchema,
  password: z.string().min(1)
});

export const userUpdatePreferencesSchema = z.object({
  user_id: uuidSchema,
  preferences: z.record(z.string(), z.any())
});

// ===== INTELLIGENCE OPERATION SCHEMAS =====
export const intelligenceExtractEntitiesSchema = z.object({
  text: z.string().optional(),
  html: z.string().optional(),
  url: z.string().url().optional(),
  parse_html: z.boolean().optional().default(false),
  use_llm: z.boolean().optional().default(true),
  entity_types: z.array(entityTypeSchema).optional()
});

export const intelligenceGenerateEmbeddingSchema = z.object({
  text: z.string().min(1),
  model: z.enum(['all-MiniLM-L6-v2', 'sentence-transformers']).optional().default('all-MiniLM-L6-v2')
});

export const intelligenceAnalyzeDuplicatesSchema = z.object({
  entity1: z.record(z.string(), z.any()),
  entity2: z.record(z.string(), z.any()),
  use_llm: z.boolean().optional().default(true)
});

// ===== ANALYTICS OPERATION SCHEMAS =====
export const analyticsPageSchema = z.object({
  page: z.string().min(1),
  properties: z.record(z.string(), z.any()).optional()
});

export const analyticsTrackSchema = z.object({
  event: z.string().min(1),
  properties: z.record(z.string(), z.any()).optional()
});

export const analyticsIdentifySchema = z.object({
  userId: z.string().min(1),
  traits: z.record(z.string(), z.any()).optional()
});

// ===== LINKEDIN OPERATION SCHEMAS =====
export const linkedInCallbackSchema = z.object({
  code: z.string().min(1),
  state: z.string().min(1)
});

export const linkedInGetConnectionsSchema = z.object({
  integration_id: uuidSchema,
  limit: z.number().int().positive().max(100).optional().default(50)
});

// ===== GMAIL OPERATION SCHEMAS =====
export const gmailCallbackSchema = z.object({
  code: z.string().min(1),
  state: z.string().min(1)
});

export const gmailSyncSchema = z.object({
  integration_id: uuidSchema,
  full_sync: z.boolean().optional().default(false)
});

// ===== MAC CONTACTS OPERATION SCHEMAS =====
export const macContactsImportSchema = z.object({
  merge_duplicates: z.boolean().optional().default(true),
  selected_contacts: z.array(z.string()).optional()
});

// ===== UPDATE OPERATION SCHEMAS =====
export const updateCheckSchema = z.object({
  force: z.boolean().optional().default(false)
});

export const updateDownloadSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+$/)
});

// ===== VALIDATION HELPER =====
export function validateInput<T>(
  schema: z.ZodSchema<T>,
  input: unknown
): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const errors = result.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join(', ');
    throw new Error(`Validation failed: ${errors}`);
  }
  return result.data;
}

// Export all schemas for use in handlers
export const schemas = {
  entity: {
    create: entityCreateSchema,
    get: entityGetSchema,
    update: entityUpdateSchema,
    delete: entityDeleteSchema,
    search: entitySearchSchema
  },
  relation: {
    create: relationCreateSchema,
    get: relationGetSchema,
    delete: relationDeleteSchema,
    traverse: relationTraverseSchema
  },
  search: {
    byName: searchByNameSchema,
    byEmail: searchByEmailSchema,
    byPhone: searchByPhoneSchema,
    semantic: searchSemanticSchema,
    duplicates: searchDuplicatesSchema,
    fullText: searchFullTextSchema
  },
  workflow: {
    createContact: workflowCreateContactSchema,
    importContacts: workflowImportContactsSchema,
    mergeContacts: workflowMergeContactsSchema
  },
  settings: {
    get: settingsGetSchema,
    update: settingsUpdateSchema,
    batchUpdate: settingsBatchUpdateSchema
  },
  user: {
    create: userCreateSchema,
    authenticate: userAuthenticateSchema,
    updatePreferences: userUpdatePreferencesSchema
  },
  intelligence: {
    extractEntities: intelligenceExtractEntitiesSchema,
    generateEmbedding: intelligenceGenerateEmbeddingSchema,
    analyzeDuplicates: intelligenceAnalyzeDuplicatesSchema
  },
  analytics: {
    page: analyticsPageSchema,
    track: analyticsTrackSchema,
    identify: analyticsIdentifySchema
  },
  linkedIn: {
    callback: linkedInCallbackSchema,
    getConnections: linkedInGetConnectionsSchema
  },
  gmail: {
    callback: gmailCallbackSchema,
    sync: gmailSyncSchema
  },
  macContacts: {
    import: macContactsImportSchema
  },
  update: {
    check: updateCheckSchema,
    download: updateDownloadSchema
  }
};