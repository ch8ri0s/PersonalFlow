/**
 * Merge Field Selection IPC Contracts
 *
 * Defines the Zod schemas for IPC communication between
 * renderer (React UI) and main process (Electron services).
 *
 * @module contracts/merge-field-selection
 */

import { z } from 'zod';

// =============================================================================
// Common Schemas
// =============================================================================

/**
 * Field option for single-value fields (first_name, last_name, company)
 */
export const FieldOptionSchema = z.object({
  value: z.string(),
  source_entity_ids: z.array(z.string()),
  display_label: z.string(),
  is_auto_selected: z.boolean(),
});

export type FieldOption = z.infer<typeof FieldOptionSchema>;

/**
 * Relation option for multi-value fields (emails, phones)
 */
export const RelationOptionSchema = z.object({
  entity_id: z.string(),
  value: z.string(),
  type: z.string().optional(),
  source_contact_id: z.string(),
  is_primary: z.boolean(),
});

export type RelationOption = z.infer<typeof RelationOptionSchema>;

/**
 * A merge candidate (contact with hydrated relations)
 */
export const MergeCandidateSchema = z.object({
  entity_id: z.string(),
  first_name: z.string(),
  last_name: z.string(),
  company_id: z.string().nullable(),
  company_name: z.string().nullable(),
  emails: z.array(RelationOptionSchema),
  phones: z.array(RelationOptionSchema),
  meeting_ids: z.array(RelationOptionSchema),
  is_representative: z.boolean(),
});

export type MergeCandidate = z.infer<typeof MergeCandidateSchema>;

/**
 * User's field selections for merge
 */
export const MergeFieldSelectionsSchema = z.object({
  first_name: z.string().nullable(),
  last_name: z.string().nullable(),
  company_id: z.string().nullable(),
  selected_email_ids: z.array(z.string()),
  selected_phone_ids: z.array(z.string()),
  selected_meeting_ids: z.array(z.string()),
});

export type MergeFieldSelections = z.infer<typeof MergeFieldSelectionsSchema>;

/**
 * Validation error
 */
export const ValidationErrorSchema = z.object({
  field: z.enum(['first_name', 'last_name', 'company', 'emails', 'phones', 'meeting_ids']),
  message: z.string(),
});

export type ValidationError = z.infer<typeof ValidationErrorSchema>;

// =============================================================================
// IPC: merge:get-candidates
// =============================================================================

/**
 * Request to get merge candidates for a duplicate group
 */
export const GetMergeCandidatesRequestSchema = z.object({
  duplicate_group_id: z.string().min(1, 'Duplicate group ID is required'),
});

export type GetMergeCandidatesRequest = z.infer<typeof GetMergeCandidatesRequestSchema>;

/**
 * Response with merge candidates and field options
 */
export const GetMergeCandidatesResponseSchema = z.object({
  success: z.boolean(),
  data: z
    .object({
      candidates: z.array(MergeCandidateSchema),
      representative_entity_id: z.string(),
      first_name_options: z.array(FieldOptionSchema),
      last_name_options: z.array(FieldOptionSchema),
      company_options: z.array(FieldOptionSchema),
      email_options: z.array(RelationOptionSchema),
      phone_options: z.array(RelationOptionSchema),
      meeting_options: z.array(RelationOptionSchema),
      auto_selections: MergeFieldSelectionsSchema.partial(),
    })
    .optional(),
  error: z.string().optional(),
});

export type GetMergeCandidatesResponse = z.infer<typeof GetMergeCandidatesResponseSchema>;

// =============================================================================
// IPC: merge:execute-with-selections
// =============================================================================

/**
 * Request to execute merge with explicit field selections
 */
export const MergeWithFieldSelectionsRequestSchema = z.object({
  duplicate_group_id: z.string().min(1, 'Duplicate group ID is required'),
  representative_entity_id: z.string().min(1, 'Representative entity ID is required'),
  duplicate_entity_ids: z.array(z.string()).min(1, 'At least one duplicate entity required'),
  field_selections: MergeFieldSelectionsSchema.refine(
    (data) => data.first_name !== null && data.first_name.trim() !== '',
    { message: 'First name is required', path: ['first_name'] }
  ).refine(
    (data) => data.last_name !== null && data.last_name.trim() !== '',
    { message: 'Last name is required', path: ['last_name'] }
  ),
});

export type MergeWithFieldSelectionsRequest = z.infer<typeof MergeWithFieldSelectionsRequestSchema>;

/**
 * Response from merge execution
 */
export const MergeWithFieldSelectionsResponseSchema = z.object({
  success: z.boolean(),
  merged_entity_id: z.string().optional(),
  merge_history_id: z.string().optional(),
  deleted_entity_count: z.number().optional(),
  deleted_relation_count: z.number().optional(),
  error: z.string().optional(),
});

export type MergeWithFieldSelectionsResponse = z.infer<typeof MergeWithFieldSelectionsResponseSchema>;

// =============================================================================
// IPC: merge:preview-with-selections
// =============================================================================

/**
 * Request to preview merge result
 */
export const PreviewMergeRequestSchema = z.object({
  duplicate_group_id: z.string().min(1),
  field_selections: MergeFieldSelectionsSchema,
});

export type PreviewMergeRequest = z.infer<typeof PreviewMergeRequestSchema>;

/**
 * Merge preview result
 */
export const MergePreviewSchema = z.object({
  first_name: z.string(),
  last_name: z.string(),
  full_name: z.string(),
  company_name: z.string().nullable(),
  emails: z.array(
    z.object({
      address: z.string(),
      type: z.string().optional(),
      is_primary: z.boolean(),
    })
  ),
  phones: z.array(
    z.object({
      number: z.string(),
      type: z.string().optional(),
      is_primary: z.boolean(),
    })
  ),
  meeting_ids: z.array(
    z.object({
      meeting_id: z.string(),
      platform: z.string(),
      is_primary: z.boolean(),
    })
  ),
});

export type MergePreview = z.infer<typeof MergePreviewSchema>;

/**
 * Response with merge preview
 */
export const PreviewMergeResponseSchema = z.object({
  success: z.boolean(),
  data: MergePreviewSchema.optional(),
  validation_errors: z.array(ValidationErrorSchema).optional(),
  error: z.string().optional(),
});

export type PreviewMergeResponse = z.infer<typeof PreviewMergeResponseSchema>;

// =============================================================================
// IPC: merge:validate-selections
// =============================================================================

/**
 * Request to validate merge selections
 */
export const ValidateSelectionsRequestSchema = z.object({
  field_selections: MergeFieldSelectionsSchema,
});

export type ValidateSelectionsRequest = z.infer<typeof ValidateSelectionsRequestSchema>;

/**
 * Response with validation result
 */
export const ValidateSelectionsResponseSchema = z.object({
  success: z.boolean(),
  is_valid: z.boolean(),
  errors: z.array(ValidationErrorSchema),
});

export type ValidateSelectionsResponse = z.infer<typeof ValidateSelectionsResponseSchema>;

// =============================================================================
// IPC Channel Registry
// =============================================================================

/**
 * IPC channel names for merge field selection
 */
export const MERGE_FIELD_SELECTION_CHANNELS = {
  GET_CANDIDATES: 'merge:get-candidates',
  EXECUTE_WITH_SELECTIONS: 'merge:execute-with-selections',
  PREVIEW_WITH_SELECTIONS: 'merge:preview-with-selections',
  VALIDATE_SELECTIONS: 'merge:validate-selections',
} as const;

/**
 * Schema registry for IPC validation
 */
export const MERGE_FIELD_SELECTION_SCHEMAS = {
  [MERGE_FIELD_SELECTION_CHANNELS.GET_CANDIDATES]: {
    request: GetMergeCandidatesRequestSchema,
    response: GetMergeCandidatesResponseSchema,
  },
  [MERGE_FIELD_SELECTION_CHANNELS.EXECUTE_WITH_SELECTIONS]: {
    request: MergeWithFieldSelectionsRequestSchema,
    response: MergeWithFieldSelectionsResponseSchema,
  },
  [MERGE_FIELD_SELECTION_CHANNELS.PREVIEW_WITH_SELECTIONS]: {
    request: PreviewMergeRequestSchema,
    response: PreviewMergeResponseSchema,
  },
  [MERGE_FIELD_SELECTION_CHANNELS.VALIDATE_SELECTIONS]: {
    request: ValidateSelectionsRequestSchema,
    response: ValidateSelectionsResponseSchema,
  },
} as const;
