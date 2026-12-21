// SPDX-License-Identifier: EUPL-1.2
/**
 * Settings operation validation schemas.
 */
import { z } from 'zod';
import { uuidSchema } from './commonSchemas';
import type { HostTableHostId } from '../mcp/assistantHostTable';
import { ASSISTANT_HOST_IDS } from '../../shared/agentSurface/agentSurfaceTypes';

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

/** `kg:settings:exportDatabase` takes no parameters (Story 6-3 AC4). */
export const settingsExportDatabaseSchema = z.object({}).strict();

/** `kg:settings:listAssistants` takes no parameters (Story 92.4). */
export const settingsListAssistantsSchema = z.object({}).strict();

/** `kg:settings:getHiddenSources` takes no parameters (Story 89.2, AD-31). */
export const settingsGetHiddenSourcesSchema = z.object({}).strict();

/** `kg:settings:getAssistantRepairs` takes no parameters (Story 92.9). */
export const settingsGetAssistantRepairsSchema = z.object({}).strict();

/**
 * `kg:settings:revealSkillPack` takes no parameters: main shows its own
 * Skill Pack ZIP in the Downloads folder, never a path the renderer sends.
 */
export const settingsRevealSkillPackSchema = z.object({}).strict();

/** `kg:settings:getOpenAtLogin` takes no parameters: the OS holds the state. */
export const settingsGetOpenAtLoginSchema = z.object({}).strict();

/** `kg:settings:setOpenAtLogin`: add (`true`) or remove the login item. */
export const settingsSetOpenAtLoginSchema = z
  .object({ enabled: z.boolean() })
  .strict();

/**
 * Hosts the config writer can place PersonalFLOW into (Story 92.3): the
 * host-table row ids only. `chatgpt-desktop` is a label id with no row.
 * A test keeps this list equal to `ASSISTANT_HOST_TABLE`.
 */
export const REGISTRABLE_HOST_IDS = [
  'claude-desktop',
  'codex-cli',
] as const satisfies readonly HostTableHostId[];

export const settingsRegisterAssistantSchema = z
  .object({ host_id: z.enum(REGISTRABLE_HOST_IDS) })
  .strict();

/**
 * `kg:settings:approveAssistant` (Story 92.7): any closed-set host but
 * `legacy-unnamed`, which never waits for approval, and the label-only
 * `chatgpt-desktop`, whose grant lives on `codex-cli`.
 */
export const settingsApproveAssistantSchema = z
  .object({
    host_id: z
      .enum(ASSISTANT_HOST_IDS)
      .exclude(['legacy-unnamed', 'chatgpt-desktop']),
  })
  .strict();

/**
 * `kg:settings:revokeAssistant` (Story 92.8): any closed-set host.
 * `retry_removal: true` skips the revoke and repeats only the removal, which
 * main runs only while the host is `revoked`.
 */
export const settingsRevokeAssistantSchema = z
  .object({
    host_id: z.enum(ASSISTANT_HOST_IDS),
    retry_removal: z.boolean().optional(),
  })
  .strict();

export const settingsSchemas = {
  get: settingsGetSchema,
  getAll: settingsGetAllSchema,
  update: settingsUpdateSchema,
  exportDatabase: settingsExportDatabaseSchema,
  listAssistants: settingsListAssistantsSchema,
  getHiddenSources: settingsGetHiddenSourcesSchema,
  registerAssistant: settingsRegisterAssistantSchema,
  /** Story 92.5: the same shape as `registerAssistant` (host-table ids). */
  connectAssistant: settingsRegisterAssistantSchema,
  approveAssistant: settingsApproveAssistantSchema,
  revokeAssistant: settingsRevokeAssistantSchema,
  getAssistantRepairs: settingsGetAssistantRepairsSchema,
  revealSkillPack: settingsRevealSkillPackSchema,
  getOpenAtLogin: settingsGetOpenAtLoginSchema,
  setOpenAtLogin: settingsSetOpenAtLoginSchema,
};
