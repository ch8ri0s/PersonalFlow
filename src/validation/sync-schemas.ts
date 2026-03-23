// SPDX-License-Identifier: EUPL-1.2
/**
 * Centralized Zod Validation Schemas for Sync Operations
 * Single source of truth for all sync-related validation
 */
import { z } from 'zod';

/**
 * Apple identifier validation
 */
export const AppleIdentifierSchema = z
  .string()
  .min(1)
  .max(255)
  .regex(/^[a-zA-Z0-9:\-_]+$/, 'Invalid Apple identifier format');

/**
 * Conflict data validation
 */
export const ConflictDataSchema = z
  .object({
    local_value: z.any(),
    apple_value: z.any(),
    field_name: z.string(),
    resolution_strategy: z
      .enum(['prefer_local', 'prefer_apple', 'newest', 'manual'])
      .optional(),
  })
  .strict();

/**
 * Contact snapshot validation for field diff comparison
 */
export const ContactSnapshotSchema = z.object({
  given_name: z.string(),
  family_name: z.string(),
  organization_name: z.string(),
  job_title: z.string(),
  emails: z.array(z.string()),
  phones: z.array(z.string()),
});

/**
 * Sync metadata validation
 */
export const SyncMetadataSchema = z
  .object({
    sync_started_at: z.string().optional(),
    sync_completed_at: z.string().optional(),
    error_count: z.number().optional(),
    last_error: z.string().optional(),
    retry_count: z.number().optional(),
    last_retry: z.string().optional(),
    source: z.string().optional(),
    field_snapshot: ContactSnapshotSchema.optional(),
  })
  .strict();

/**
 * Sync state validation
 */
export const SyncStateSchema = z
  .object({
    id: z.string().uuid(),
    contact_id: z.string().uuid().nullable().optional(),
    apple_identifier: AppleIdentifierSchema,
    change_token: z.string().nullable().optional(),
    last_synced: z.string().datetime(),
    sync_status: z.enum(['pending', 'synced', 'conflict', 'error']),
    sync_direction: z.enum(['to_apple', 'from_apple', 'bidirectional']),
    conflict_data: ConflictDataSchema.nullable().optional(),
    metadata: SyncMetadataSchema,
    created_at: z.string().datetime().optional(),
    updated_at: z.string().datetime().optional(),
  })
  .strict();

/**
 * Create sync state validation (omits auto-generated fields)
 */
export const CreateSyncStateSchema = z
  .object({
    contact_id: z.string().uuid().nullable().optional(),
    apple_identifier: AppleIdentifierSchema,
    change_token: z.string().nullable().optional(),
    last_synced: z.string().datetime(),
    sync_status: z.enum(['pending', 'synced', 'conflict', 'error']),
    sync_direction: z.enum(['to_apple', 'from_apple', 'bidirectional']),
    conflict_data: ConflictDataSchema.nullable().optional(),
    metadata: SyncMetadataSchema,
  })
  .strict();

/**
 * Update sync state validation (all fields optional except ID)
 */
export const UpdateSyncStateSchema = z
  .object({
    contact_id: z.string().uuid().nullable().optional(),
    apple_identifier: AppleIdentifierSchema.optional(),
    change_token: z.string().nullable().optional(),
    last_synced: z.string().datetime().optional(),
    sync_status: z.enum(['pending', 'synced', 'conflict', 'error']).optional(),
    sync_direction: z
      .enum(['to_apple', 'from_apple', 'bidirectional'])
      .optional(),
    conflict_data: ConflictDataSchema.nullable().optional(),
    metadata: SyncMetadataSchema.optional(),
  })
  .strict();

/**
 * Contact data validation for sync operations
 */
export const ContactDataSchema = z
  .object({
    first_name: z.string().optional(),
    last_name: z.string().optional(),
    full_name: z.string().optional(),
    email: z.string().email().optional(),
    phone: z.string().optional(),
    company: z.string().optional(),
    job_title: z.string().optional(),
    notes: z.string().optional(),
    address: z.string().optional(),
    birthday: z.string().datetime().optional(),
  })
  .strict();

/**
 * Sync options validation
 */
export const SyncOptionsSchema = z
  .object({
    force: z.boolean().optional(),
    dry_run: z.boolean().optional(),
    conflict_resolution: z
      .enum(['prefer_local', 'prefer_apple', 'newest', 'manual'])
      .optional(),
    contact_ids: z.array(z.string().uuid()).optional(),
  })
  .strict();

/**
 * Conflict resolution validation
 */
export const ConflictResolutionSchema = z
  .object({
    sync_state_id: z.string().uuid(),
    resolution_strategy: z.enum([
      'prefer_local',
      'prefer_apple',
      'newest',
      'manual',
    ]),
    manual_value: z.any().optional(),
  })
  .strict();

/**
 * Sync config validation
 */
export const SyncConfigSchema = z
  .object({
    id: z.string().uuid(),
    integration_type: z.enum(['apple_contacts', 'gmail', 'linkedin']),
    user_id: z.string().uuid(),
    auto_sync_enabled: z.boolean(),
    sync_interval_minutes: z.number().positive().optional(),
    sync_direction: z.enum([
      'to_integration',
      'from_integration',
      'bidirectional',
    ]),
    field_mappings: z.record(z.string(), z.string()).optional(),
    conflict_resolution_strategy: z.enum([
      'prefer_local',
      'prefer_integration',
      'newest',
      'manual',
    ]),
    last_sync_at: z.string().datetime().optional(),
    created_at: z.string().datetime().optional(),
    updated_at: z.string().datetime().optional(),
  })
  .strict();
