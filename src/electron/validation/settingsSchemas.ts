// SPDX-License-Identifier: EUPL-1.2
/**
 * Settings operation validation schemas.
 */
import { z } from 'zod';
import { uuidSchema } from './commonSchemas';

export const settingsGetSchema = z.object({
  key: z.string().min(1),
  user_id: uuidSchema.optional(),
});

export const settingsGetAllSchema = z
  .object({
    user_id: uuidSchema.optional(),
  })
  .optional()
  .default({});

// Settings update schema - supports both single key-value and bulk updates
// Uses passthrough() to allow any additional properties for bulk updates
export const settingsUpdateSchema = z.union([
  // Single key-value update
  z.object({
    key: z.string().min(1),
    value: z.any(),
    user_id: uuidSchema.optional(),
  }),
  // Bulk update - any object (backward compatibility)
  z.object({}).passthrough(),
]);

export const settingsBatchUpdateSchema = z.object({
  settings: z.array(
    z.object({
      key: z.string().min(1),
      value: z.any(),
    })
  ),
  user_id: uuidSchema.optional(),
});

/** `kg:settings:listAssistants` takes no parameters (Story 92.4). */
export const settingsListAssistantsSchema = z.object({}).strict();

export const settingsSchemas = {
  get: settingsGetSchema,
  getAll: settingsGetAllSchema,
  update: settingsUpdateSchema,
  batchUpdate: settingsBatchUpdateSchema,
  listAssistants: settingsListAssistantsSchema,
};
