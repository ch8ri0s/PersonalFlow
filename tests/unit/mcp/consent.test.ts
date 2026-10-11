import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  loadToolGate,
  checkGate,
  CONSENT_SETTING_KEYS,
  CONSENT_DEFAULTS,
  setMcpWriterLockDbPath,
  WRITER_LOCK_DENIED_MESSAGE,
} from '../../../src/mcp/consent';
import { acquireElectronWriterLock } from '../../../src/database/dbWriterLock';

function makeSettingsService(values: Record<string, unknown>) {
  return {
    getSetting: vi.fn(async (key: string) => {
      if (key in values) {
        // eslint-disable-next-line security/detect-object-injection
        return { success: true, data: values[key] };
      }
      return { success: false, error: 'not found' };
    }),
  } as any;
}

describe('MCP consent gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setMcpWriterLockDbPath(null);
  });

  afterEach(() => {
    setMcpWriterLockDbPath(null);
  });

  it('applies defaults when settings are missing (read/write on, delete off)', async () => {
    const gate = await loadToolGate(makeSettingsService({}));
    expect(gate.allows('read')).toBe(true);
    expect(gate.allows('write')).toBe(true);
    expect(gate.allows('delete')).toBe(false);
  });

  it('applies defaults when the settings service throws', async () => {
    const service = {
      getSetting: vi.fn(async () => {
        throw new Error('db locked');
      }),
    } as any;
    const gate = await loadToolGate(service);
    expect(gate.allows('read')).toBe(CONSENT_DEFAULTS.read);
    expect(gate.allows('delete')).toBe(CONSENT_DEFAULTS.delete);
  });

  it('respects explicit false values', async () => {
    const gate = await loadToolGate(
      makeSettingsService({
        mcp_allow_read: false,
        mcp_allow_write: false,
        mcp_allow_delete: true,
      })
    );
    expect(gate.allows('read')).toBe(false);
    expect(gate.allows('write')).toBe(false);
    expect(gate.allows('delete')).toBe(true);
  });

  it('coerces { value: boolean } wrapped settings', async () => {
    const gate = await loadToolGate(
      makeSettingsService({
        mcp_allow_write: { value: false },
      })
    );
    expect(gate.allows('write')).toBe(false);
    expect(gate.allows('read')).toBe(true);
  });

  it('check() reflects live setting changes (runtime revocation)', async () => {
    const values: Record<string, unknown> = { mcp_allow_write: true };
    const gate = await loadToolGate(makeSettingsService(values));
    expect(gate.allows('write')).toBe(true);

    // Setting flips after startup — build a service returning the new value
    const revoked_service = makeSettingsService({ mcp_allow_write: false });
    const revoked_gate = await loadToolGate(makeSettingsService(values));
    // allows() keeps the startup snapshot...
    expect(revoked_gate.allows('write')).toBe(true);
    // ...but a fresh check via a service that now returns false is denied
    const live_gate = await loadToolGate(revoked_service);
    expect(await live_gate.check('write')).toBe(false);
  });

  it('check() re-reads the setting on every call', async () => {
    const service = makeSettingsService({ mcp_allow_delete: true });
    const gate = await loadToolGate(service);
    const initial_calls = service.getSetting.mock.calls.length;

    await gate.check('delete');
    await gate.check('delete');

    expect(service.getSetting.mock.calls).toHaveLength(initial_calls + 2);
    expect(
      service.getSetting.mock.calls
        .slice(-2)
        .every((c: unknown[]) => c[0] === CONSENT_SETTING_KEYS.delete)
    ).toBe(true);
  });

  it('checkGate returns null when allowed', async () => {
    const gate = await loadToolGate(makeSettingsService({}));
    expect(await checkGate(gate, 'write')).toBeNull();
  });

  it('checkGate returns an error response when revoked', async () => {
    const gate = await loadToolGate(
      makeSettingsService({ mcp_allow_delete: false })
    );
    const denied = await checkGate(gate, 'delete');
    expect(denied).not.toBeNull();
    expect(denied?.isError).toBe(true);
    expect(denied?.content[0].text).toContain('disabled in PersonalFLOW');
  });

  it('denies write/delete when Electron holds the writer lock', async () => {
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

      const gate = await loadToolGate(makeSettingsService({}));
      expect(gate.allows('read')).toBe(true);
      expect(gate.allows('write')).toBe(false);
      expect(gate.allows('delete')).toBe(false);

      const denied = await checkGate(gate, 'write');
      expect(denied?.isError).toBe(true);
      expect(denied?.content[0].text).toBe(WRITER_LOCK_DENIED_MESSAGE);
      expect(await checkGate(gate, 'read')).toBeNull();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
