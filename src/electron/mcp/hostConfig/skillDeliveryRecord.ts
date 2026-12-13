// SPDX-License-Identifier: EUPL-1.2
/**
 * Which skill PersonalFLOW last handed to an assistant that takes its skill
 * by upload (Claude Desktop): the fingerprint (`skillPackFingerprint`) of the
 * Skill Pack saved to Downloads, kept as one setting per host.
 *
 * Written each time the ZIP is saved (Connect, "Save the new skill"). The
 * launch check compares it with the current skill's fingerprint: a
 * different one, or none, means the skill in Claude Desktop may be older.
 * PersonalFLOW cannot see what the user actually uploaded, so the record is
 * what it handed over, not what Claude Desktop holds.
 *
 * Never throws: a read that fails answers `null` (unknown, so no notice),
 * a write that fails is logged and reported as `false`.
 */
import type { SettingsService } from '../../../services/kg/SettingsService';
import type { AssistantHostId } from '../../../shared/agentSurface/agentSurfaceTypes';
import { logger } from '../../../utils/logger';

/** The settings the record reads and writes. */
export type SkillDeliverySettings = Pick<
  SettingsService,
  'getSetting' | 'setSetting'
>;

/** The setting that holds `hostId`'s delivered skill fingerprint. */
export function deliveredSkillKey(hostId: AssistantHostId): string {
  return `assistant_skill_delivered.${hostId}`;
}

/**
 * The fingerprint last handed to `hostId` (`null` inside when none was
 * recorded), or `null` when the setting cannot be read.
 */
export async function readDeliveredSkill(
  settings: SkillDeliverySettings,
  hostId: AssistantHostId
): Promise<{ fingerprint: string | null } | null> {
  try {
    const result = await settings.getSetting(deliveredSkillKey(hostId));
    if (!result?.success) return null;
    return {
      fingerprint: typeof result.data === 'string' ? result.data : null,
    };
  } catch (error) {
    logger.warn('Delivered skill not read', {
      host_id: hostId,
      error: error instanceof Error ? error.name : typeof error,
    });
    return null;
  }
}

/** Record that `hostId` was handed the skill with `fingerprint`. */
export async function recordDeliveredSkill(
  settings: SkillDeliverySettings,
  hostId: AssistantHostId,
  fingerprint: string
): Promise<boolean> {
  try {
    const result = await settings.setSetting({
      key: deliveredSkillKey(hostId),
      value: fingerprint,
      category: 'integrations',
      description:
        'Fingerprint of the PersonalFLOW skill last saved for this assistant to upload',
    });
    if (result?.success) return true;
    logger.warn('Delivered skill not recorded', {
      host_id: hostId,
      error: result?.error,
    });
    return false;
  } catch (error) {
    logger.warn('Delivered skill not recorded', {
      host_id: hostId,
      error: error instanceof Error ? error.name : typeof error,
    });
    return false;
  }
}
