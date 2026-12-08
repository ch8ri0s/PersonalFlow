// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent ledger lifecycle — Story 70.1: the gates before binding (single-
 * instance lock, `mcp_enabled`, platform), the Settings toggle, revoke and
 * the fail-closed notices. Real Unix sockets in a mkdtemp userData.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { agentLedgerPathsFor } from '../../../../../src/config/applicationPaths';
import { Server } from 'node:net';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  discardAgentLedgerFilesSync,
  ENDPOINT_REFUSED_NOTICE,
  WINDOWS_NOT_SUPPORTED_NOTICE,
  getAgentLedgerStatus,
  isAgentAccessOn,
  notifyMcpEnabledChanged,
  revokeHost,
  setAgentLedgerCallHandler,
  startAgentLedger,
  stopAgentLedger,
  type StartAgentLedgerOptions,
} from '../../../../../src/electron/main/agentLedger';
import { resolveLedgerEndpoint } from '../../../../../src/electron/main/agentLedger/endpointPath';
import type { SettingsService } from '../../../../../src/services/kg/SettingsService';
import { readAgentErrorCode } from '../../../../../src/shared/agentSurface/agentSurfaceTypes';
import { LedgerTestClient, readKey } from './ledgerTestClient';

vi.unmock('fs');

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

describe('agent ledger lifecycle', () => {
  let userDataPath: string;
  let enabled: boolean | 'unreadable';
  let showNotice: ReturnType<typeof vi.fn>;
  let lock: boolean;

  const settings = {
    getSetting: vi.fn(async () =>
      enabled === 'unreadable'
        ? { success: false, error: 'db closed' }
        : { success: true, data: enabled }
    ),
  } as unknown as SettingsService;

  function endpoint() {
    return resolveLedgerEndpoint({ userDataPath });
  }

  function start(overrides: Partial<StartAgentLedgerOptions> = {}) {
    return startAgentLedger({
      getSettingsService: () => settings,
      getAuditLogService: () => null,
      hasSingleInstanceLock: () => lock,
      showNotice,
      userDataPath,
      ...overrides,
    });
  }

  beforeEach(() => {
    userDataPath = mkdtempSync(join(tmpdir(), 'pf-life-'));
    enabled = false;
    lock = true;
    showNotice = vi.fn();
  });

  afterEach(async () => {
    await stopAgentLedger();
    setAgentLedgerCallHandler(null);
    rmSync(userDataPath, { recursive: true, force: true });
  });

  it('with mcp_enabled off at boot: no socket and no descriptor', async () => {
    const status = await start();

    expect(status.state).toBe('disabled');
    expect(existsSync(endpoint().socketPath)).toBe(false);
    expect(existsSync(endpoint().descriptorPath)).toBe(false);
    expect(showNotice).not.toHaveBeenCalled();
  });

  it("with mcp_enabled off at boot: removes a crashed run's descriptor and socket", async () => {
    const { ledgerDirectory, descriptorPath, socketPath } = endpoint();
    mkdirSync(ledgerDirectory, { recursive: true, mode: 0o700 });
    writeFileSync(descriptorPath, '{"version":1,"endpoint":"x","key":"00"}');
    const crashed = spawnSync(process.execPath, [
      '-e',
      "require('net').createServer().listen(process.argv[1], () => process.exit(0))",
      socketPath,
    ]);
    expect(crashed.status).toBe(0);

    expect((await start()).state).toBe('disabled');
    expect(existsSync(descriptorPath)).toBe(false);
    expect(existsSync(socketPath)).toBe(false);
  });

  it("removes a crashed run's random tmpdir fallback directory, found through its descriptor", async () => {
    const shortTmp = mkdtempSync(join(tmpdir(), 'pf-t-'));
    try {
      const longUserData = join(userDataPath, 'x'.repeat(60), 'y'.repeat(60));
      const { ledgerDirectory, descriptorPath, socketDirectory, socketPath } =
        resolveLedgerEndpoint({ userDataPath: longUserData, tmpdir: shortTmp });
      mkdirSync(ledgerDirectory, { recursive: true, mode: 0o700 });
      mkdirSync(socketDirectory, { mode: 0o700 });
      writeFileSync(
        descriptorPath,
        JSON.stringify({ version: 1, endpoint: socketPath, key: '00' })
      );
      const crashed = spawnSync(process.execPath, [
        '-e',
        "require('net').createServer().listen(process.argv[1], () => process.exit(0))",
        socketPath,
      ]);
      expect(crashed.status).toBe(0);

      expect(
        (await start({ userDataPath: longUserData, tmpdir: shortTmp })).state
      ).toBe('disabled');
      expect(existsSync(descriptorPath)).toBe(false);
      expect(existsSync(socketPath)).toBe(false);
      expect(existsSync(socketDirectory)).toBe(false);
    } finally {
      rmSync(shortTmp, { recursive: true, force: true });
    }
  });

  it('leaves leftovers alone without the single-instance lock', async () => {
    const { ledgerDirectory, descriptorPath } = endpoint();
    mkdirSync(ledgerDirectory, { recursive: true, mode: 0o700 });
    writeFileSync(descriptorPath, '{}');
    lock = false;
    await start();
    expect(existsSync(descriptorPath)).toBe(true);
  });

  it('discardAgentLedgerFilesSync removes both files synchronously while a bind is in flight', async () => {
    enabled = true;
    const original = Server.prototype.listen;
    let releaseListening!: () => void;
    const spy = vi
      .spyOn(Server.prototype, 'listen')
      .mockImplementation(function (this: Server, ...args: unknown[]) {
        const callback = args[args.length - 1] as () => void;
        // Bind now (synchronously, as Node does), report "listening" later.
        const result = (original as (...a: unknown[]) => Server).apply(this, [
          ...args.slice(0, -1),
          () => {
            releaseListening = callback;
          },
        ]);
        return result;
      });
    try {
      const pending = start();
      const { descriptorPath, socketPath } = endpoint();
      await vi.waitFor(() => {
        expect(existsSync(descriptorPath)).toBe(true);
        expect(existsSync(socketPath)).toBe(true);
        expect(releaseListening).toBeTypeOf('function');
      });

      discardAgentLedgerFilesSync();
      expect(existsSync(descriptorPath)).toBe(false);
      expect(existsSync(socketPath)).toBe(false);

      releaseListening();
      const status = await pending;
      expect(status.state).not.toBe('listening');
      expect(existsSync(descriptorPath)).toBe(false);
      expect(existsSync(socketPath)).toBe(false);
      expect(showNotice).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("discardAgentLedgerFilesSync removes a listening ledger's files at once", async () => {
    enabled = true;
    await start();
    discardAgentLedgerFilesSync();
    expect(existsSync(endpoint().descriptorPath)).toBe(false);
    expect(existsSync(endpoint().socketPath)).toBe(false);
  });

  it('never binds after quit cleanup began', async () => {
    await start();
    discardAgentLedgerFilesSync();
    enabled = true;
    expect((await notifyMcpEnabledChanged()).state).toBe('disabled');
    expect(existsSync(endpoint().descriptorPath)).toBe(false);
  });

  it('binds without a restart when mcp_enabled is turned on, and unbinds when turned off', async () => {
    await start();
    enabled = true;
    const on = await notifyMcpEnabledChanged();

    expect(on.state).toBe('listening');
    expect(on.socket_path).toBe(endpoint().socketPath);
    expect(existsSync(endpoint().descriptorPath)).toBe(true);

    const client = await LedgerTestClient.connect(endpoint().socketPath);
    await client.hello(readKey(endpoint().descriptorPath));
    expect(getAgentLedgerStatus().session_count).toBe(1);

    enabled = false;
    const off = await notifyMcpEnabledChanged();
    expect(off.state).toBe('disabled');
    expect(await client.receive()).toMatchObject({
      method: 'notify',
      params: { type: 'disabled' },
    });
    await client.waitClosed();
    expect(existsSync(endpoint().socketPath)).toBe(false);
    expect(existsSync(endpoint().descriptorPath)).toBe(false);
  });

  it('binds at boot when mcp_enabled is on; quitting notifies shutdown and cleans up', async () => {
    enabled = true;
    expect((await start()).state).toBe('listening');
    const client = await LedgerTestClient.connect(endpoint().socketPath);
    await client.hello(readKey(endpoint().descriptorPath));

    await stopAgentLedger();
    expect(await client.receive()).toMatchObject({
      params: { type: 'shutdown' },
    });
    expect(existsSync(endpoint().socketPath)).toBe(false);
    expect(existsSync(endpoint().descriptorPath)).toBe(false);
  });

  it('a toggle before services are ready is a no-op', async () => {
    expect((await notifyMcpEnabledChanged()).state).toBe('not_configured');
  });

  it('a second notify while listening keeps the same socket and key', async () => {
    enabled = true;
    await start();
    const keyBefore = readKey(endpoint().descriptorPath);
    expect((await notifyMcpEnabledChanged()).state).toBe('listening');
    expect(readKey(endpoint().descriptorPath).equals(keyBefore)).toBe(true);
  });

  it('fails closed when mcp_enabled cannot be read', async () => {
    enabled = 'unreadable';
    expect((await start()).state).toBe('refused_settings');
    expect(existsSync(endpoint().socketPath)).toBe(false);
  });

  it('fails closed when no settings service exists', async () => {
    expect((await start({ getSettingsService: () => null })).state).toBe(
      'refused_settings'
    );
  });

  it('does not bind without the single-instance lock', async () => {
    enabled = true;
    lock = false;
    expect((await start()).state).toBe('refused_lock');
    expect(existsSync(endpoint().descriptorPath)).toBe(false);
  });

  it('refuses on Windows with a notice: no listener, no descriptor', async () => {
    enabled = true;
    const status = await start({ platform: 'win32' });

    expect(status.state).toBe('refused_platform');
    expect(showNotice).toHaveBeenCalledWith(WINDOWS_NOT_SUPPORTED_NOTICE);
    expect(existsSync(endpoint().ledgerDirectory)).toBe(false);
  });

  it('refuses with a notice when the endpoint directory is not private', async () => {
    enabled = true;
    mkdirSync(endpoint().ledgerDirectory, { recursive: true });
    chmodSync(endpoint().ledgerDirectory, 0o755);

    expect((await start()).state).toBe('refused_endpoint');
    expect(showNotice).toHaveBeenCalledWith(ENDPOINT_REFUSED_NOTICE);
    expect(existsSync(endpoint().descriptorPath)).toBe(false);
  });

  it('refuses with a notice when a live ledger already owns the socket', async () => {
    enabled = true;
    await start();
    const liveKey = readKey(endpoint().descriptorPath);

    const { AgentLedgerServer } =
      await import('../../../../../src/electron/main/agentLedger');
    const rival = new AgentLedgerServer({
      endpoint: endpoint(),
      audit: () => null,
      callHandler: () => ({ catalog: async () => 1, call: async () => 1 }),
    });
    await expect(rival.start()).rejects.toMatchObject({
      reason: 'socket_in_use',
    });
    await rival.stop();
    expect(readKey(endpoint().descriptorPath).equals(liveKey)).toBe(true);
  });

  it('revokeHost reaches live sessions; the injected handler serves others', async () => {
    enabled = true;
    await start();
    setAgentLedgerCallHandler({
      catalog: async () => ({ tools: ['x'] }),
      call: async () => ({ ok: true }),
    });
    const key = readKey(endpoint().descriptorPath);
    const cursor = await LedgerTestClient.connect(endpoint().socketPath);
    const codex = await LedgerTestClient.connect(endpoint().socketPath);
    await cursor.hello(key, { host: 'cursor' });
    await codex.hello(key, { host: 'codex-cli' });

    expect(revokeHost('cursor')).toBe(1);
    expect((await cursor.receive()).params).toEqual({ type: 'revoked' });
    expect(readAgentErrorCode((await cursor.request('catalog')).result)).toBe(
      'CONSENT_REVOKED'
    );
    expect((await codex.request('catalog')).result).toEqual({ tools: ['x'] });
    cursor.close();
    codex.close();
  });

  it('revokeHost is a no-op while nothing listens', () => {
    expect(revokeHost('cursor')).toBe(0);
  });

  it('serves the default TOOL_OFF handler until one is injected', async () => {
    enabled = true;
    await start();
    const client = await LedgerTestClient.connect(endpoint().socketPath);
    await client.hello(readKey(endpoint().descriptorPath));
    expect(readAgentErrorCode((await client.request('call', {})).result)).toBe(
      'TOOL_OFF'
    );
    client.close();
  });

  describe('disabled marker (Story 70.5, D2)', () => {
    const marker = () => agentLedgerPathsFor(userDataPath).disabledMarkerPath;

    it('writes {version: 1, pid} 0600, with no secret, while access is off', async () => {
      await start();
      expect(JSON.parse(readFileSync(marker(), 'utf8'))).toEqual({
        version: 1,
        pid: process.pid,
      });
      expect(statSync(marker()).mode & 0o777).toBe(0o600);
      expect(statSync(endpoint().ledgerDirectory).mode & 0o777).toBe(0o700);
    });

    it('removes it when the ledger binds, rewrites it when access goes off', async () => {
      await start();
      enabled = true;
      await notifyMcpEnabledChanged();
      expect(existsSync(marker())).toBe(false);
      enabled = false;
      await notifyMcpEnabledChanged();
      expect(existsSync(marker())).toBe(true);
    });

    it('removes it synchronously in before-quit', async () => {
      await start();
      discardAgentLedgerFilesSync();
      expect(existsSync(marker())).toBe(false);
    });

    it('stop removes it too', async () => {
      await start();
      await stopAgentLedger();
      expect(existsSync(marker())).toBe(false);
    });

    it("corrects a crashed run's leftover at boot (removed when access is on)", async () => {
      mkdirSync(endpoint().ledgerDirectory, { recursive: true, mode: 0o700 });
      writeFileSync(marker(), '{"version":1,"pid":1}', { mode: 0o600 });
      enabled = true;
      await start();
      expect(existsSync(marker())).toBe(false);
    });

    it('writes nothing when the setting is unreadable, removes a leftover', async () => {
      mkdirSync(endpoint().ledgerDirectory, { recursive: true, mode: 0o700 });
      writeFileSync(marker(), '{}', { mode: 0o600 });
      enabled = 'unreadable';
      await start();
      expect(existsSync(marker())).toBe(false);
    });

    it('never touches it without the single-instance lock or on Windows', async () => {
      lock = false;
      await start();
      expect(existsSync(marker())).toBe(false);
      lock = true;
      await stopAgentLedger();
      await start({ platform: 'win32' });
      expect(existsSync(marker())).toBe(false);
    });

    it('is not written into a directory that is not private', async () => {
      mkdirSync(endpoint().ledgerDirectory, { recursive: true });
      chmodSync(endpoint().ledgerDirectory, 0o755);
      expect((await start()).state).toBe('disabled');
      expect(existsSync(marker())).toBe(false);
    });
  });

  describe('Story 70.6: access state, marker first, quit during a drain', () => {
    const marker = () => agentLedgerPathsFor(userDataPath).disabledMarkerPath;

    it('isAgentAccessOn is true only after a reconcile read true (fail closed)', async () => {
      expect(isAgentAccessOn()).toBe(false);
      enabled = true;
      await start();
      expect(isAgentAccessOn()).toBe(true);
      enabled = 'unreadable';
      await notifyMcpEnabledChanged();
      expect(isAgentAccessOn()).toBe(false);
      enabled = true;
      await notifyMcpEnabledChanged();
      expect(isAgentAccessOn()).toBe(true);
      enabled = false;
      await notifyMcpEnabledChanged();
      expect(isAgentAccessOn()).toBe(false);
      enabled = true;
      await notifyMcpEnabledChanged();
      await stopAgentLedger();
      expect(isAgentAccessOn()).toBe(false);
    });

    it('writes the disabled marker before any session is told disabled', async () => {
      enabled = true;
      await start();
      const client = await LedgerTestClient.connect(endpoint().socketPath);
      await client.hello(readKey(endpoint().descriptorPath));

      enabled = false;
      const off = notifyMcpEnabledChanged();
      expect(await client.receive()).toMatchObject({
        params: { type: 'disabled' },
      });
      expect(existsSync(marker())).toBe(true);
      await off;
      expect(existsSync(marker())).toBe(true);
    });

    it('quit while an access-off drains: the draining sessions are told shutdown, the marker goes, nothing waits for the call', async () => {
      let release!: () => void;
      setAgentLedgerCallHandler({
        catalog: async () => ({}),
        call: () =>
          new Promise((resolve) => {
            release = () => resolve({ ok: true });
          }),
      });
      enabled = true;
      await start();
      const client = await LedgerTestClient.connect(endpoint().socketPath);
      await client.hello(readKey(endpoint().descriptorPath));
      client.send('call', {}, 1);
      await vi.waitFor(() => expect(release).toBeTypeOf('function'));

      enabled = false;
      const off = notifyMcpEnabledChanged();
      expect(await client.receive()).toMatchObject({
        params: { type: 'disabled' },
      });

      discardAgentLedgerFilesSync();
      expect(existsSync(marker())).toBe(false);
      expect(await client.receive()).toMatchObject({
        params: { type: 'shutdown' },
      });
      await off;
      await stopAgentLedger();
      await client.waitClosed();
      release();
    });
  });
});
