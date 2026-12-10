// SPDX-License-Identifier: EUPL-1.2
/**
 * Feature-level validation schemas: updates, companies, contact intelligence,
 * metrics, privacy, bulk import, export, network, and activity registry.
 */
import { z } from 'zod';
import { uuidSchema, safeFilePathSchema, urlSchema } from './commonSchemas';
import { ASSISTANT_HOST_IDS } from '../../shared/agentSurface/agentSurfaceTypes';
import { AGENT_CALL_OUTCOMES } from '../../shared/agentSurface/agentCallAudit';
import {
  MERGE_MODES,
  REDACTION_FIELDS,
} from '../../shared/agentSurface/agentHostGrant';

// ===== UPDATE OPERATION SCHEMAS =====
export const updateCheckSchema = z.object({
  force: z.boolean().optional().default(false),
});

export const updateDownloadSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
});

// ===== COMPANY OPERATION SCHEMAS =====
export const companySearchSchema = z.object({
  query: z.string().min(2).max(500),
  limit: z.number().int().positive().max(100).optional().default(10),
});

export const companyAutoTagContactsSchema = z.object({
  company_id: z.string().min(1),
  tag_name: z.string().min(1).max(100),
  tag_color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .optional(),
});

export const companyBulkEnrichmentSchema = z
  .object({
    company_ids: z.array(z.string().min(1)).min(1).max(50).optional(),
    selected_company_ids: z.array(z.string().min(1)).min(1).max(50).optional(),
  })
  .refine(
    (data) =>
      (data.company_ids && data.company_ids.length > 0) ||
      (data.selected_company_ids && data.selected_company_ids.length > 0),
    {
      message: 'Either company_ids or selected_company_ids must be provided',
    }
  );

export const companyGetContactsSchema = z.object({
  company_id: uuidSchema,
  include_former: z.boolean().optional().default(true),
});

export const companyDeleteOrphansSchema = z.object({
  dry_run: z.boolean().optional().default(false),
});

// ===== CONTACT INTELLIGENCE OPERATION SCHEMAS =====
export const contactAutoTagSchema = z.object({
  contact_id: z.string().min(1),
});

export const contactEnhanceSchema = z.object({
  contact: z.object({
    id: z.string().min(1),
  }),
  enhancement_types: z
    .array(
      z.enum([
        'linkedin',
        'company',
        'skills',
        'education',
        'experience',
        'all',
      ])
    )
    .optional(),
});

// ===== PRIVACY/CONSENT SCHEMAS (Story 6-4) =====
const integrationTypeSchema = z.enum([
  'gmail',
  'mac_contacts',
  'linkedin',
  'outlook',
  // Story 71.3: an Assistant Host. Grant / revoke need `host_id`; the
  // generic reads refuse it in ConsentService.
  'agent_host',
]);

const assistantHostIdSchema = z.enum(ASSISTANT_HOST_IDS);

/** `host_id` is required for `agent_host` and refused for anything else. */
function hostIdMatchesIntegration(
  value: { integration_type: string; host_id?: string },
  ctx: z.RefinementCtx
): void {
  const isHost = value.integration_type === 'agent_host';
  if (isHost && value.host_id === undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['host_id'],
      message: 'host_id is required for agent_host',
    });
  }
  if (!isHost && value.host_id !== undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['host_id'],
      message: 'host_id is only valid for agent_host',
    });
  }
}

export const privacyGetConsentsSchema = z.object({}).optional();

export const privacyGrantConsentSchema = z
  .object({
    integration_type: integrationTypeSchema,
    host_id: assistantHostIdSchema.optional(),
    scopes: z.array(z.string()).optional(),
  })
  .superRefine(hostIdMatchesIntegration);

export const privacyRevokeConsentSchema = z
  .object({
    integration_type: integrationTypeSchema,
    host_id: assistantHostIdSchema.optional(),
  })
  .superRefine(hostIdMatchesIntegration);

// Story 71.3: one Assistant Host's grant. Tool modes cross the bridge as an
// array of `{ tool, mode }` — never a tool-keyed map, whose `find-contacts`
// style keys the bridge's deep camelCase transform would rewrite.
export const privacyGetAgentHostGrantSchema = z.object({
  host_id: assistantHostIdSchema,
});

// Story 71.4: every known Assistant Host's grant (the settings host matrix).
export const privacyListAgentHostGrantsSchema = z.object({}).optional();

export const privacyUpdateAgentHostGrantSchema = z
  .object({
    host_id: assistantHostIdSchema,
    tool_modes: z
      .array(
        z
          .object({ tool: z.string().max(64), mode: z.string().max(16) })
          .strict()
      )
      .max(200)
      .optional(),
    merge_mode: z.enum(MERGE_MODES).optional(),
    // Story 72.4: only the closed redaction vocabulary.
    redacted_fields: z
      .array(z.enum(REDACTION_FIELDS))
      .max(REDACTION_FIELDS.length)
      .refine((fields) => new Set(fields).size === fields.length, {
        message: 'Each redaction kind may appear once',
      })
      .optional(),
    summaries_only: z.boolean().optional(),
  })
  .strict();

// Story 62.2 (FR20) — audit-only decline. Mirrors revokeConsent's shape and
// carries the disclosed scopes so the audit row records WHAT was declined.
// There is no `source`: a decline writes no Consent entity to stamp.
export const privacyDeclineConsentSchema = z.object({
  integration_type: integrationTypeSchema,
  scopes: z.array(z.string()).optional(),
});

export const privacyGetConsentSchema = z.object({
  integration_type: integrationTypeSchema,
});

export const privacyGetConsentHistorySchema = z.object({
  integration_type: integrationTypeSchema,
});

export const privacyHasConsentSchema = z.object({
  integration_type: integrationTypeSchema,
});

// ===== PRIVACY/MANIFEST SCHEMAS (Story 6-5) =====
export const privacyGetIntegrationManifestSchema = z.object({
  integration_type: integrationTypeSchema,
});

// ===== PRIVACY/AUDIT LOG SCHEMAS (Story 6-6) =====
const auditEventTypeSchema = z.enum([
  'import',
  'export',
  'sync',
  'ai_processing',
  'consent_change',
  'data_access',
]);

export const privacyGetAuditLogSchema = z.object({
  filters: z
    .object({
      event_type: auditEventTypeSchema.optional(),
      integration: z.string().optional(),
      date_from: z.string().optional(),
      date_to: z.string().optional(),
    })
    .optional(),
  pagination: z
    .object({
      limit: z.number().int().positive().max(500).optional().default(50),
      offset: z.number().int().nonnegative().optional().default(0),
    })
    .optional(),
});

// Story 71.6: Agent Activity — agent calls only, filtered by host and
// outcome on the server, paged.
export const privacyGetAgentActivitySchema = z
  .object({
    filters: z
      .object({
        host_id: assistantHostIdSchema.optional(),
        outcome: z.enum(AGENT_CALL_OUTCOMES).optional(),
      })
      .strict()
      .optional(),
    pagination: z
      .object({
        limit: z.number().int().positive().max(200).optional().default(50),
        offset: z.number().int().nonnegative().optional().default(0),
      })
      .strict()
      .optional(),
  })
  .strict()
  .optional();

// Story 71.6: the weekly local counter (audit rows and grant state only).
export const privacyGetAgentActivityCounterSchema = z.object({}).optional();

export const privacyExportAuditLogSchema = z.object({
  format: z.enum(['csv', 'json']),
  date_range: z
    .object({
      from: z.string().optional(),
      to: z.string().optional(),
    })
    .optional(),
});

// ===== PRIVACY/TELEMETRY SCHEMAS (Story 6-10) =====
export const privacyGetTelemetryStatusSchema = z.object({}).optional();

export const privacySetTelemetryEnabledSchema = z.object({
  enabled: z.boolean(),
});

export const privacyGetTelemetryDataDescriptionSchema = z.object({}).optional();

// ===== PRIVACY/NETWORK ALLOWLIST SCHEMAS (Story 6-11) =====
export const privacyGetNetworkAllowlistSchema = z.object({}).optional();

export const privacyVerifyRequestSchema = z.object({
  url: urlSchema,
});

// ===== BULK IMPORT SCHEMAS (Feature: 001-csv-bulk-import) =====

// Column mapping schema
const columnMappingSchema = z.object({
  csv_column_name: z.string().min(1),
  // null = "don't import this column": the mapping UI's skip choice and its
  // auto-detect fallback both send null; consumers treat any falsy as skip.
  mapped_to_field: z.string().nullish(),
  transform: z.string().optional(),
});

export const bulkImportUploadCsvSchema = z.object({
  file_path: safeFilePathSchema.optional(),
  file_name: z.string().optional(),
  file_content: z.string().optional(),
  max_preview_rows: z.number().int().positive().max(100).optional(),
});

export const bulkImportGetPreviewSchema = z.object({
  file_path: safeFilePathSchema,
  max_rows: z.number().int().positive().max(100).optional(),
});

export const bulkImportAutoDetectMappingsSchema = z.object({
  csv_columns: z.array(z.string().min(1)).min(1),
});

export const bulkImportConfigureMappingSchema = z.object({
  session_id: z.string().min(1),
  mappings: z.array(columnMappingSchema).min(1),
});

export const bulkImportValidateSchema = z.object({
  session_id: z.string().min(1),
  mappings: z.array(columnMappingSchema).min(1),
  check_duplicates: z.boolean().optional(),
});

export const bulkImportGenerateErrorReportSchema = z.object({
  validation_result: z.record(z.string(), z.any()),
  output_path: safeFilePathSchema.optional(),
});

export const bulkImportExecuteSchema = z.object({
  session_id: z.string().min(1),
  mappings: z.array(columnMappingSchema).min(1),
  import_options: z.object({
    batch_size: z.number().int().positive().max(1000).optional(),
    duplicate_handling: z.string().optional(),
    create_companies: z.boolean().optional(),
    user_id: z.string().optional(),
  }),
});

/**
 * Story 90.1 — `bulk-import:import-vcard`. Files arrive base64-encoded so the
 * main process decodes each value's CHARSET from the raw bytes. At most 50
 * files and 7 MB of raw bytes in total: base64 plus the JSON envelope then
 * stays under the factory's 10 MB `maxPayloadSize`, which is checked before
 * this schema runs.
 */
export const VCARD_IMPORT_MAX_FILES = 50;
export const VCARD_IMPORT_MAX_TOTAL_BYTES = 7 * 1024 * 1024;
// Base64 of the total, plus up to 4 padding characters per file.
const VCARD_IMPORT_MAX_BASE64_LENGTH =
  Math.ceil(VCARD_IMPORT_MAX_TOTAL_BYTES / 3) * 4 + 4 * VCARD_IMPORT_MAX_FILES;

export const bulkImportImportVCardSchema = z.object({
  files: z
    .array(
      z.object({
        name: z.string().min(1).max(255),
        content_base64: z.string().max(VCARD_IMPORT_MAX_BASE64_LENGTH),
      })
    )
    .min(1)
    .max(VCARD_IMPORT_MAX_FILES)
    .refine(
      (files) =>
        files.reduce((sum, f) => sum + f.content_base64.length, 0) <=
        VCARD_IMPORT_MAX_BASE64_LENGTH,
      { message: 'vCard files exceed 7 MB in total' }
    ),
  duplicate_handling: z.enum(['skip', 'update', 'create_anyway']),
  user_id: z.string().optional(),
});

export const bulkImportGetProgressSchema = z.object({
  session_id: z.string().min(1),
});

export const bulkImportGetHistorySchema = z.object({
  /** ImportSession.status filter (ImportHistory's completed/failed tabs). */
  status: z.enum(['pending', 'processing', 'completed', 'failed']).optional(),
  limit: z.number().int().positive().max(100).optional(),
  offset: z.number().int().nonnegative().optional(),
});

export const bulkImportGetSessionSchema = z.object({
  session_id: z.string().min(1),
});

export const bulkImportDetectDuplicatesSchema = z.object({
  rows: z.array(z.record(z.string(), z.any())).min(1),
});

// ===== EXPORT SCHEMAS (Story 6-7) =====
export const exportToVCardSchema = z.object({
  contact_ids: z.array(uuidSchema).max(10000), // Empty array = export all contacts
});

export const exportToCsvSchema = z.object({
  contact_ids: z.array(uuidSchema).max(10000), // Empty array = export all contacts
  selected_fields: z.array(z.string().min(1).max(100)).min(1).max(50),
});

export const exportGetFieldsSchema = z.object({}).optional();

// ===== NETWORK SCHEMAS (Story 6-8) =====
export const networkGetStatusSchema = z.object({}).optional();

// ===== ACTIVITY REGISTRY SCHEMAS (Story 15.1) =====
export const activityGetActiveSchema = z.object({}).optional();

export const activityGetRecentSchema = z
  .object({
    limit: z.number().int().min(1).max(100).optional(),
  })
  .optional();

export const activityCancelSchema = z.object({
  activity_id: z.string().min(1),
});

export const activityRetrySchema = z.object({
  activity_id: z.string().min(1),
});

export const updateSchemas = {
  check: updateCheckSchema,
  download: updateDownloadSchema,
};

export const companySchemas = {
  search: companySearchSchema,
  autoTagContacts: companyAutoTagContactsSchema,
  bulkEnrichment: companyBulkEnrichmentSchema,
  getContacts: companyGetContactsSchema,
  deleteOrphans: companyDeleteOrphansSchema,
};

export const contactIntelligenceSchemas = {
  autoTag: contactAutoTagSchema,
  enhance: contactEnhanceSchema,
};

export const privacySchemas = {
  getConsents: privacyGetConsentsSchema,
  grantConsent: privacyGrantConsentSchema,
  revokeConsent: privacyRevokeConsentSchema,
  getAgentHostGrant: privacyGetAgentHostGrantSchema,
  listAgentHostGrants: privacyListAgentHostGrantsSchema,
  updateAgentHostGrant: privacyUpdateAgentHostGrantSchema,
  declineConsent: privacyDeclineConsentSchema,
  getConsent: privacyGetConsentSchema,
  getConsentHistory: privacyGetConsentHistorySchema,
  hasConsent: privacyHasConsentSchema,
  getIntegrationManifest: privacyGetIntegrationManifestSchema,
  getAuditLog: privacyGetAuditLogSchema,
  exportAuditLog: privacyExportAuditLogSchema,
  getAgentActivity: privacyGetAgentActivitySchema,
  getAgentActivityCounter: privacyGetAgentActivityCounterSchema,
  getTelemetryStatus: privacyGetTelemetryStatusSchema,
  setTelemetryEnabled: privacySetTelemetryEnabledSchema,
  getTelemetryDataDescription: privacyGetTelemetryDataDescriptionSchema,
  getNetworkAllowlist: privacyGetNetworkAllowlistSchema,
  verifyRequest: privacyVerifyRequestSchema,
};

export const bulkImportSchemas = {
  uploadCsv: bulkImportUploadCsvSchema,
  getPreview: bulkImportGetPreviewSchema,
  autoDetectMappings: bulkImportAutoDetectMappingsSchema,
  configureMapping: bulkImportConfigureMappingSchema,
  validate: bulkImportValidateSchema,
  generateErrorReport: bulkImportGenerateErrorReportSchema,
  execute: bulkImportExecuteSchema,
  getProgress: bulkImportGetProgressSchema,
  getHistory: bulkImportGetHistorySchema,
  getSession: bulkImportGetSessionSchema,
  detectDuplicates: bulkImportDetectDuplicatesSchema,
  importVCard: bulkImportImportVCardSchema,
};

export const exportSchemas = {
  toVCard: exportToVCardSchema,
  toCsv: exportToCsvSchema,
  getFields: exportGetFieldsSchema,
};

export const networkSchemas = {
  getStatus: networkGetStatusSchema,
};

export const activitySchemas = {
  getActive: activityGetActiveSchema,
  getRecent: activityGetRecentSchema,
  cancel: activityCancelSchema,
  retry: activityRetrySchema,
};
