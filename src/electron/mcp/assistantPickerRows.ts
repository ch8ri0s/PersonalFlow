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
import type { AssistantPickerRow } from '../../shared/agentSurface/agentSurfaceTypes';
import {
  ASSISTANT_HOST_TABLE,
  type AssistantHostRow,
  type HostTablePlatform,
} from './assistantHostTable';

export type { AssistantPickerRow };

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
