// SPDX-License-Identifier: EUPL-1.2
/**
 * The assistant picker's rows (Story 92.4, FR-L24): the AD-26 host table
 * rows that have a config location on this platform, as the read-only
 * `kg:settings:listAssistants` channel returns them (snake_case).
 *
 * Pure: the caller passes the platform. A platform the table does not
 * document (Linux) gets `[]`, so the picker shows only "Other assistant".
 * Reads no file and writes nothing (AD-30 belongs to the 92.3 writer).
 */
import type { AssistantHostId } from '../../shared/agentSurface/agentSurfaceTypes';
import {
  ASSISTANT_HOST_TABLE,
  type AssistantHostRow,
  type HostLocationVerification,
  type HostTableHostId,
  type HostTablePlatform,
} from './assistantHostTable';

/** How PersonalFLOW gets into the assistant's config. */
export type AssistantRegistration = 'self' | 'manual';

export interface AssistantPickerRow {
  host_id: HostTableHostId;
  label_host_id: AssistantHostId;
  verification: HostLocationVerification;
  registration: AssistantRegistration;
  /**
   * Whether PersonalFLOW's entry is in the assistant's config. Always `null`
   * until Story 92.3's file check exists (D2): unknown, never "absent".
   */
  entry_present: boolean | null;
}

function isTablePlatform(platform: string): platform is HostTablePlatform {
  return platform === 'darwin' || platform === 'win32';
}

/**
 * Every row the table documents for `platform`, in table order. Every row
 * with a location self-registers today (D3): no assistant is known not to.
 */
export function listAssistantPickerRows(
  platform: string,
  table: readonly AssistantHostRow[] = ASSISTANT_HOST_TABLE
): AssistantPickerRow[] {
  if (!isTablePlatform(platform)) return [];
  return table.map((row) => ({
    host_id: row.hostId,
    label_host_id: row.labelHostId,
    verification: row.platforms[platform].verification,
    registration: 'self',
    entry_present: null,
  }));
}
