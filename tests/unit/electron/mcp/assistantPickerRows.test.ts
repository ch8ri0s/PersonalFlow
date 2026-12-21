// SPDX-License-Identifier: EUPL-1.2
/**
 * The assistant picker's rows (Story 92.4): built from the AD-26 host table
 * per platform, pinned for darwin, win32 and linux.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { isPackaged: false, getAppPath: vi.fn(() => '/repo') },
}));

import { listAssistantPickerRows } from '../../../../src/electron/mcp/assistantPickerRows';
import {
  ASSISTANT_HOST_TABLE,
  type AssistantHostRow,
} from '../../../../src/electron/mcp/assistantHostTable';

describe('listAssistantPickerRows', () => {
  it('darwin: both table rows, verified, self-registering, entry unknown', () => {
    expect(listAssistantPickerRows('darwin')).toEqual([
      {
        host_id: 'claude-desktop',
        label_host_id: 'claude-desktop',
        verification: 'verified',
        registration: 'self',
        entry_present: null,
      },
      {
        host_id: 'codex-cli',
        label_host_id: 'chatgpt-desktop',
        verification: 'verified',
        registration: 'self',
        entry_present: null,
      },
    ]);
  });

  it('win32: both table rows, not verified (Story 70.9 pending)', () => {
    expect(listAssistantPickerRows('win32')).toEqual([
      {
        host_id: 'claude-desktop',
        label_host_id: 'claude-desktop',
        verification: 'not-verified',
        registration: 'self',
        entry_present: null,
      },
      {
        host_id: 'codex-cli',
        label_host_id: 'chatgpt-desktop',
        verification: 'not-verified',
        registration: 'self',
        entry_present: null,
      },
    ]);
  });

  it('linux (no table location): no rows, so only "Other assistant" shows (D4)', () => {
    expect(listAssistantPickerRows('linux')).toEqual([]);
    expect(listAssistantPickerRows('freebsd')).toEqual([]);
  });

  it('follows the table, so a row added there is listed without a renderer change', () => {
    const extra: AssistantHostRow = {
      ...ASSISTANT_HOST_TABLE[0],
      hostId: 'cursor',
      labelHostId: 'cursor',
      platforms: {
        darwin: {
          base: 'home',
          segments: ['.cursor', 'mcp.json'],
          verification: 'not-verified',
        },
        win32: {
          base: 'home',
          segments: ['.cursor', 'mcp.json'],
          verification: 'not-verified',
        },
      },
    };
    const rows = listAssistantPickerRows('darwin', [
      ...ASSISTANT_HOST_TABLE,
      extra,
    ]);
    expect(rows.map((row) => row.host_id)).toEqual([
      'claude-desktop',
      'codex-cli',
      'cursor',
    ]);
    expect(rows[2].verification).toBe('not-verified');
  });
});
