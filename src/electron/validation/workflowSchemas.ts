// SPDX-License-Identifier: EUPL-1.2
/**
 * Workflow operation validation schemas.
 */
import { z } from 'zod';
import {
  uuidSchema,
  entityTypeSchema,
  emailSchema,
  urlSchema,
} from './commonSchemas';

export const workflowCreateContactSchema = z.object({
  contact_data: z.record(z.string(), z.any()).default({}), // Contact data payload
  create_relations: z.boolean().optional().default(true),
});

export const workflowUpdateContactSchema = z.object({
  contact_id: z.string().min(1, 'Contact ID is required'),
  contact_data: z.record(z.string(), z.any()).optional().default({}),
  add_emails: z
    .array(
      z.object({
        address: emailSchema,
        type: z.string().optional().default(''),
        is_primary: z.boolean().optional().default(false),
        is_verified: z.boolean().optional().default(false),
      })
    )
    .optional()
    .default([]),
  remove_emails: z.array(z.string()).optional().default([]),
  update_emails: z
    .array(
      z.object({
        id: z.string(),
        address: z.string().optional(),
        type: z.string().optional().default(''),
        is_primary: z.boolean().optional().default(false),
      })
    )
    .optional()
    .default([]),
  add_phones: z
    .array(
      z.object({
        number: z.string(),
        type: z.string().optional().default(''),
        is_primary: z.boolean().optional().default(false),
        country_code: z.string().optional().default(''),
      })
    )
    .optional()
    .default([]),
  remove_phones: z.array(z.string()).optional().default([]),
  update_phones: z
    .array(
      z.object({
        id: z.string(),
        number: z.string().optional(),
        type: z.string().optional().default(''),
        is_primary: z.boolean().optional().default(false),
      })
    )
    .optional()
    .default([]),
  add_video_accounts: z
    .array(
      z.object({
        platform: z.enum(['zoom', 'teams', 'google_meet', 'webex', 'other']),
        account_id: z.string(),
        personal_link: z.string().optional().default(''),
        display_name: z.string().optional().default(''),
        is_primary: z.boolean().optional().default(false),
        type: z.enum(['personal', 'work']).optional(),
      })
    )
    .optional()
    .default([]),
  remove_video_accounts: z.array(z.string()).optional().default([]),
  update_video_accounts: z
    .array(
      z.object({
        id: z.string(),
        personal_link: z.string().optional().default(''),
        display_name: z.string().optional().default(''),
        is_primary: z.boolean().optional().default(false),
        type: z.enum(['personal', 'work']).optional(),
      })
    )
    .optional()
    .default([]),
  user_id: z.string().optional(),
});

export const workflowMergeEntitiesSchema = z.object({
  primary_entity_id: z.string().min(1, 'Primary entity ID is required'),
  duplicate_entity_ids: z
    .array(z.string())
    .min(1, 'At least one duplicate ID required'),
  merge_strategy: z
    .enum(['properties', 'confidence', 'manual'])
    .default('properties'),
  merge_relations: z.boolean().optional(),
  custom_properties: z.record(z.string(), z.any()).optional(),
  user_id: z.string().optional(),
});

export const workflowPreviewMergeSchema = z.object({
  primary_entity_id: z.string().min(1, 'Primary entity ID is required'),
  duplicate_entity_ids: z
    .array(z.string())
    .min(1, 'At least one duplicate ID required'),
  merge_strategy: z
    .enum(['properties', 'confidence', 'manual'])
    .optional()
    .default('properties'),
});

export const workflowFindMergeCandidatesSchema = z.object({
  entity_id: z.string().min(1, 'Entity ID is required'),
  threshold: z.number().min(0).max(1).optional().default(0.8),
});

export const workflowImportSchema = z.object({
  data: z.any(), // Data to import (flexible format)
  format: z.string().min(1), // Format type (csv, json, etc)
  options: z.record(z.string(), z.any()).optional(),
});

export const workflowDeduplicateAllSchema = z.object({
  entity_type: entityTypeSchema.optional(),
  threshold: z.number().min(0).max(1).optional().default(0.8),
  auto_merge: z.boolean().optional().default(false),
});

export const workflowCheckDuplicatesSchema = z.object({
  first_name: z.string().optional().default(''),
  last_name: z.string().optional().default(''),
  emails: z
    .array(
      z.object({
        value: z.string(),
        is_primary: z.boolean().optional(),
      })
    )
    .optional()
    .default([]),
  phones: z
    .array(
      z.object({
        value: z.string(),
        is_primary: z.boolean().optional(),
      })
    )
    .optional()
    .default([]),
  job_title: z.string().optional().default(''),
  company: z.string().optional().default(''),
});

// Video platform schema for meeting IDs
export const videoPlatformSchema = z.object({
  platform: z.enum(['zoom', 'teams', 'google_meet', 'webex', 'other']),
  account_id: z.string().min(1, 'Account ID required'),
  personal_link: urlSchema.optional(),
  display_name: z.string().optional(),
  is_primary: z.boolean().optional().default(false),
  type: z.enum(['personal', 'work']).optional(),
});

// Contact streamlined creation schema (accepts snake_case for backend compatibility)
// Uses preprocess to handle undefined values from frontend
export const workflowStreamlinedCreateSchema = z
  .object({
    streamlined_data: z.object({
      first_name: z.string().min(1, 'First name is required'),
      last_name: z.string().min(1, 'Last name is required'),
      job_title: z.preprocess(
        (val) => (val === undefined ? '' : val),
        z.string().optional().default('')
      ),
      company: z.preprocess(
        (val) => (val === undefined ? '' : val),
        z.string().optional().default('')
      ),
      notes: z.preprocess(
        (val) => (val === undefined ? '' : val),
        z.string().optional().default('')
      ),
      linkedin_url: z.preprocess(
        (val) => (val === undefined ? undefined : val),
        z.string().optional()
      ),
      meeting_ids: z.preprocess(
        (val) => (val === undefined ? [] : val),
        z
          .array(
            z.union([
              z.string(), // Legacy support for string IDs
              videoPlatformSchema, // New structured video platform data
            ])
          )
          .optional()
          .default([])
      ),
      company_id: z.preprocess(
        (val) => (val === undefined ? undefined : val),
        z.string().optional()
      ),
      emails: z.preprocess(
        (val) => (val === undefined ? [] : val),
        z
          .array(
            z.object({
              address: emailSchema,
              is_primary: z.boolean().optional().default(false),
              type: z.string().optional().default('work'),
              is_verified: z.boolean().optional().default(false),
            })
          )
          .optional()
          .default([])
      ),
      phones: z.preprocess(
        (val) => (val === undefined ? [] : val),
        z
          .array(
            z.object({
              number: z.string(),
              is_primary: z.boolean().optional().default(false),
              type: z.string().optional().default('mobile'),
              country_code: z.string().optional().default(''),
            })
          )
          .optional()
          .default([])
      ),
    }),
    workflow_options: z
      .object({
        background_mode: z.boolean().optional().default(false),
        skip_duplicate_check: z.boolean().optional().default(false),
        skip_company_extraction: z.boolean().optional().default(false),
        show_confirmation: z.boolean().optional().default(false),
        duplicate_threshold: z.number().optional().default(0.7),
        auto_merge_threshold: z.number().optional().default(0.9),
        create_missing_companies: z.boolean().optional().default(true),
      })
      .default({
        background_mode: false,
        skip_duplicate_check: false,
        skip_company_extraction: false,
        show_confirmation: false,
        duplicate_threshold: 0.7,
        auto_merge_threshold: 0.9,
        create_missing_companies: true,
      }),
    user_id: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    // Combined primary conflict validation for better performance
    const emails = data.streamlined_data.emails || [];
    const phones = data.streamlined_data.phones || [];
    const videos = data.streamlined_data.meeting_ids || [];

    // Check email primary conflicts
    const emailPrimaryCount = emails.filter((e) => e.is_primary).length;
    if (emailPrimaryCount > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Only one email can be marked as primary',
        path: ['streamlined_data', 'emails'],
      });
    }

    // Check phone primary conflicts
    const phonePrimaryCount = phones.filter((p) => p.is_primary).length;
    if (phonePrimaryCount > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Only one phone can be marked as primary',
        path: ['streamlined_data', 'phones'],
      });
    }

    // Check video platform primary conflicts
    const videoPrimaryCount = videos.filter(
      (v) => typeof v === 'object' && 'is_primary' in v && v.is_primary
    ).length;
    if (videoPrimaryCount > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Only one video platform can be marked as primary',
        path: ['streamlined_data', 'meeting_ids'],
      });
    }
  });

// Contact notes operations
export const workflowAddNoteSchema = z.object({
  contact_id: z.string().min(1, 'Contact ID is required'),
  content: z.string().min(1, 'Note content is required'),
  title: z.string().optional(),
  format: z.enum(['plain', 'markdown']).optional(),
  user_id: z.string().optional(),
});

export const workflowGetNotesSchema = z.object({
  contact_id: z.string().min(1, 'Contact ID is required'),
});

export const workflowDeleteNoteSchema = z.object({
  note_id: z.string().min(1, 'Note ID is required'),
});

export const workflowUpdateNoteSchema = z.object({
  note_id: z.string().min(1, 'Note ID is required'),
  content: z.string().optional(),
  title: z.string().optional(),
  format: z.enum(['plain', 'markdown']).optional(),
  user_id: z.string().optional(),
});

export const workflowPropagateRenameSchema = z.object({
  entity_id: z.string().min(1, 'Entity ID is required'),
  old_name: z.string().min(1, 'Old name is required'),
  new_name: z.string().min(1, 'New name is required'),
});

// Contact relationships
export const workflowGetRelationshipsSchema = z.object({
  contact_id: z.string().min(1, 'Contact ID is required'),
});

// Bulk operations schemas
export const workflowBulkDeleteSchema = z.object({
  contact_ids: z.array(uuidSchema).min(1).max(500),
});

export const workflowBulkUpdateTagsSchema = z.object({
  contact_ids: z.array(uuidSchema).min(1).max(500),
  tags: z.array(z.string().min(1).max(100)),
  operation: z.enum(['add', 'remove', 'set']),
});

export const workflowBulkExportSchema = z.object({
  contact_ids: z.array(uuidSchema).min(1).max(10000),
  format: z.enum(['csv', 'json', 'vcard']).optional().default('csv'),
});

// Snapshots use backend snake_case (`deleted_at`) — the renderer's IPC client
// deep-transforms request keys camelCase→snake_case, and the single-entity
// restore schema (schemas.entity.restore) already takes `deleted_at`.
export const workflowBulkRestoreSchema = z.object({
  snapshots: z
    .array(
      z.object({
        id: uuidSchema,
        deleted_at: z.string().min(1, 'deleted_at timestamp is required'),
      })
    )
    .min(1)
    .max(500),
});

export const workflowBatchCreateSchema = z.object({
  contacts: z.array(z.any()).min(1, 'At least one contact required'),
  options: z.record(z.string(), z.any()).optional(),
});

// Contact validation
export const workflowValidateContactSchema = z.object({
  contact_data: z
    .object({
      first_name: z.string().optional(),
      last_name: z.string().optional(),
      email: z.string().optional(),
      phone: z.string().optional(),
      job_title: z.string().optional(),
      company: z.string().optional(),
    })
    .optional(),
});

// Export contacts
export const workflowExportContactsSchema = z.object({
  format: z.enum(['json', 'csv']).optional().default('json'),
  filters: z.record(z.string(), z.any()).optional(),
  limit: z.number().min(1).max(100000).optional().default(10000),
  offset: z.number().min(0).optional().default(0),
});

// Add contact method (email/phone/video)
export const workflowAddContactMethodSchema = z.object({
  contact_id: z.string().min(1, 'Contact ID is required'),
  method_type: z.enum(['email', 'phone', 'video']),
  method_data: z.object({
    address: z.string().optional(), // For email
    number: z.string().optional(), // For phone
    account_id: z.string().optional(), // For video
    platform: z.string().optional(), // For video
    is_primary: z.boolean().optional(),
    type: z.string().optional(),
  }),
  user_id: z.string().optional(),
});

// Check duplicates with decision
export const workflowCheckDuplicatesWithDecisionSchema = z.object({
  form_data: z.object({
    first_name: z.string().optional(),
    last_name: z.string().optional(),
    emails: z
      .array(
        z.union([
          z.string(),
          z.object({
            address: z.string(),
            is_primary: z.boolean().optional(),
          }),
        ])
      )
      .optional(),
    phones: z
      .array(
        z.union([
          z.string(),
          z.object({
            number: z.string(),
            is_primary: z.boolean().optional(),
          }),
        ])
      )
      .optional(),
  }),
  skip_duplicate_check: z.boolean().optional().default(false),
  background_mode: z.boolean().optional().default(false),
});

export const workflowSchemas = {
  createContact: workflowCreateContactSchema,
  updateContact: workflowUpdateContactSchema,
  checkDuplicates: workflowCheckDuplicatesSchema,
  streamlinedCreate: workflowStreamlinedCreateSchema,
  addNote: workflowAddNoteSchema,
  getNotes: workflowGetNotesSchema,
  deleteNote: workflowDeleteNoteSchema,
  updateNote: workflowUpdateNoteSchema,
  propagateRename: workflowPropagateRenameSchema,
  getRelationships: workflowGetRelationshipsSchema,
  mergeEntities: workflowMergeEntitiesSchema,
  previewMerge: workflowPreviewMergeSchema,
  findMergeCandidates: workflowFindMergeCandidatesSchema,
  import: workflowImportSchema,
  deduplicateAll: workflowDeduplicateAllSchema,
  batchCreate: workflowBatchCreateSchema,
  bulkDelete: workflowBulkDeleteSchema,
  bulkUpdateTags: workflowBulkUpdateTagsSchema,
  bulkExport: workflowBulkExportSchema,
  bulkRestore: workflowBulkRestoreSchema,
  validateContact: workflowValidateContactSchema,
  exportContacts: workflowExportContactsSchema,
  addContactMethod: workflowAddContactMethodSchema,
  checkDuplicatesWithDecision: workflowCheckDuplicatesWithDecisionSchema,
};
