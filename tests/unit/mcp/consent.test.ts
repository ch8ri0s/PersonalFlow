import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  checkWriterLock,
  readMcpEnabled,
  setMcpWriterLockDbPath,
  WRITER_LOCK_DENIED_MESSAGE,
} from '../../../src/mcp/consent';
import * as consentModule from '../../../src/mcp/consent';
import { acquireElectronWriterLock } from '../../../src/database/dbWriterLock';
import { readAgentErrorCode } from '../../../src/shared/agentSurface/agentSurfaceTypes';

function makeSettingsService(values: Record<string, unknown>) {
  return {
    getSetting: vi.fn(async (key: string) => {
      if (key in values) {
        // eslint-disable-next-line security/detect-object-injection
        return { success: true, data: values[key] };
      }
      return { success: true, data: null };
    }),
  } as any;
}

describe('MCP consent primitives', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setMcpWriterLockDbPath(null);
  });

  afterEach(() => {
    setMcpWriterLockDbPath(null);
  });

  it('no longer exports the retired per-category gate (Story 71.3)', () => {
    expect(Object.keys(consentModule)).not.toEqual(
      expect.arrayContaining(['loadToolGate'])
    );
    expect(consentModule).not.toHaveProperty('CONSENT_SETTING_KEYS');
    expect(consentModule).not.toHaveProperty('CONSENT_DEFAULTS');
    expect(consentModule).not.toHaveProperty('checkGate');
  });

  it('readMcpEnabled: stored true / { value: true } on, missing off', async () => {
    expect(
      await readMcpEnabled(makeSettingsService({ mcp_enabled: true }))
    ).toBe(true);
    expect(
      await readMcpEnabled(
        makeSettingsService({ mcp_enabled: { value: true } })
      )
    ).toBe(true);
    expect(await readMcpEnabled(makeSettingsService({}))).toBe(false);
    expect(
      await readMcpEnabled(makeSettingsService({ mcp_enabled: 'true' }))
    ).toBe(false);
  });

  it('readMcpEnabled throws when the setting cannot be read (fail closed)', async () => {
    const service = {
      getSetting: vi.fn(async () => ({ success: false, error: 'locked' })),
    } as any;
    await expect(readMcpEnabled(service)).rejects.toThrow(/fail closed/);
  });

  it('checkWriterLock allows when no lock path is set', () => {
    expect(checkWriterLock()).toBeNull();
  });

  it('checkWriterLock refuses TOOL_OFF while Electron holds the writer lock', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-consent-lock-'));
    const dbPath = path.join(dir, 'database.db');
    fs.writeFileSync(dbPath, '');
    try {
      acquireElectronWriterLock(dbPath, {
        pid: 4242,
        now: () => 't',
        isAlive: () => true,
      });
      setMcpWriterLockDbPath(dbPath);

      const denied = checkWriterLock();
      expect(denied?.isError).toBe(true);
      expect(readAgentErrorCode(denied)).toBe('TOOL_OFF');
      expect(denied?.content[0].text).toContain(
        JSON.stringify(WRITER_LOCK_DENIED_MESSAGE).slice(1, -1)
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
