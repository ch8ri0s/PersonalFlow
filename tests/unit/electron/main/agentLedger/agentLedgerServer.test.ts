// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent ledger listener — Story 70.1. Every row of the spec's I/O matrix,
 * driven over a real Unix domain socket in a mkdtemp directory with a
 * proxy-shaped client (see `ledgerTestClient.ts`).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Server } from 'node:net';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AgentLedgerServer } from '../../../../../src/electron/main/agentLedger/agentLedgerServer';
import {
  LEDGER_TMP_DIR_PREFIX,
  recordedFallbackDirectory,
  resolveLedgerEndpoint,
  type LedgerEndpointPaths,
} from '../../../../../src/electron/main/agentLedger/endpointPath';
import { LEDGER_PROTOCOL_VERSION } from '../../../../../src/electron/main/agentLedger/helloHandshake';
import { readDescriptor } from '../../../../../src/electron/main/agentLedger/descriptorFile';
import { setAgentLedgerCallHandler } from '../../../../../src/electron/main/agentLedger';
import type { AgentLedgerCallHandler } from '../../../../../src/electron/main/agentLedger';
import { EndpointRefusedError } from '../../../../../src/electron/main/ipcSocket/socketEndpoint';
import { readAgentErrorCode } from '../../../../../src/shared/agentSurface/agentSurfaceTypes';
import {
  LedgerTestClient,
  freshNonce,
  readKey,
  waitFor,
} from './ledgerTestClient';

vi.unmock('fs');

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

interface AuditCall {
  description: string;
  metadata: Record<string, unknown>;
}

function auditSink() {
  const calls: AuditCall[] = [];
  const sink = {
    logEvent: vi.fn(
      async (
        _type: 'data_access',
        description: string,
        metadata?: { metadata_json?: string }
      ) => {
        calls.push({
          description,
          metadata: JSON.parse(metadata?.metadata_json ?? '{}'),
        });
        return { success: true };
      }
    ),
  };
  return { sink, calls };
}

describe('AgentLedgerServer', () => {
  let root: string;
  let endpoint: LedgerEndpointPaths;
  let server: AgentLedgerServer;
  let audit: ReturnType<typeof auditSink>;
  let handler: AgentLedgerCallHandler | null;
  const clients: LedgerTestClient[] = [];

  async function connect(): Promise<LedgerTestClient> {
    const client = await LedgerTestClient.connect(endpoint.socketPath);
    clients.push(client);
    return client;
  }

  function key(): Buffer {
    return readKey(endpoint.descriptorPath);
  }

  function makeServer(overrides: Partial<{ helloTimeoutMs: number }> = {}) {
    return new AgentLedgerServer({
      endpoint,
      audit: () => audit.sink,
      callHandler: () =>
        handler ?? {
          catalog: async () => ({ default: true }),
          call: async () => ({ default: true }),
        },
      ...overrides,
    });
  }

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), 'pf-ledger-'));
    endpoint = resolveLedgerEndpoint({ userDataPath: join(root, 'ud') });
    audit = auditSink();
    handler = null;
    server = makeServer();
    await server.start();
  });

  afterEach(async () => {
    clients.splice(0).forEach((client) => client.close());
    await server.stop();
    rmSync(root, { recursive: true, force: true });
  });

  describe('endpoint', () => {
    it('binds a path, never a port', () => {
      expect(typeof server.address()).toBe('string');
      expect(server.address()).toBe(endpoint.socketPath);
    });

    it('creates the directory 0700 and the socket and descriptor 0600', () => {
      expect(statSync(endpoint.ledgerDirectory).mode & 0o777).toBe(0o700);
      expect(statSync(endpoint.socketPath).mode & 0o777).toBe(0o600);
      expect(statSync(endpoint.descriptorPath).mode & 0o777).toBe(0o600);
    });

    it('writes { version, endpoint, key } with a 32-byte key', () => {
      const descriptor = readDescriptor(endpoint.descriptorPath);
      expect(descriptor.version).toBe(1);
      expect(descriptor.endpoint).toBe(endpoint.socketPath);
      expect(Buffer.from(descriptor.key, 'hex')).toHaveLength(32);
    });

    it('writes the descriptor before listen', async () => {
      await server.stop();
      const seen: Array<{ exists: boolean; mode: number }> = [];
      const original = Server.prototype.listen;
      const spy = vi
        .spyOn(Server.prototype, 'listen')
        .mockImplementation(function (this: Server, ...args: unknown[]) {
          seen.push({
            exists: existsSync(endpoint.descriptorPath),
            mode: statSync(endpoint.descriptorPath).mode & 0o777,
          });
          return (original as (...a: unknown[]) => Server).apply(this, args);
        });
      try {
        server = makeServer();
        await server.start();
      } finally {
        spy.mockRestore();
      }
      expect(seen).toEqual([{ exists: true, mode: 0o600 }]);
    });

    it('rotates the key on every start', async () => {
      const first = key();
      await server.stop();
      server = makeServer();
      await server.start();
      expect(key().equals(first)).toBe(false);
    });

    it('removes the socket and the descriptor on stop', async () => {
      await server.stop();
      expect(existsSync(endpoint.socketPath)).toBe(false);
      expect(existsSync(endpoint.descriptorPath)).toBe(false);
      expect(server.isListening).toBe(false);
    });

    it('never unlinks a live socket: refuses to bind and keeps the other descriptor', async () => {
      const liveKey = key();
      const second = makeServer();
      await expect(second.start()).rejects.toMatchObject({
        reason: 'socket_in_use',
      });
      await second.stop();
      expect(existsSync(endpoint.socketPath)).toBe(true);
      expect(key().equals(liveKey)).toBe(true);
      // The first ledger still serves.
      const client = await connect();
      await client.hello(liveKey);
    });

    it('unlinks a stale socket only after connect() fails with ECONNREFUSED', async () => {
      await server.stop();
      const result = spawnSync(process.execPath, [
        '-e',
        "require('net').createServer().listen(process.argv[1], () => process.exit(0))",
        endpoint.socketPath,
      ]);
      expect(result.status).toBe(0);
      expect(existsSync(endpoint.socketPath)).toBe(true);

      server = makeServer();
      await server.start();
      const client = await connect();
      await client.hello(key());
    });

    it('refuses an existing directory with the wrong mode', async () => {
      await server.stop();
      chmodSync(endpoint.ledgerDirectory, 0o755);
      server = makeServer();
      await expect(server.start()).rejects.toMatchObject({
        reason: 'directory_not_private',
      });
      expect(existsSync(endpoint.descriptorPath)).toBe(false);
      expect(existsSync(endpoint.socketPath)).toBe(false);
    });

    it('refuses an existing directory that belongs to another user', async () => {
      await server.stop();
      server = new AgentLedgerServer({
        endpoint,
        audit: () => audit.sink,
        callHandler: () => ({ catalog: async () => 1, call: async () => 1 }),
        expectedUid: (process.getuid?.() ?? 0) + 1,
      });
      await expect(server.start()).rejects.toBeInstanceOf(EndpointRefusedError);
      expect(existsSync(endpoint.descriptorPath)).toBe(false);
    });
  });

  describe('long userData: tmpdir fallback', () => {
    it('moves the socket to a 0700 tmpdir directory with a random name that is removed on stop', async () => {
      await server.stop();
      const longUserData = join(root, 'x'.repeat(60), 'y'.repeat(60));
      const shortTmp = mkdtempSync(join(tmpdir(), 'pf-t-'));
      try {
        endpoint = resolveLedgerEndpoint({
          userDataPath: longUserData,
          tmpdir: shortTmp,
        });
        expect(endpoint.usesTmpdirFallback).toBe(true);
        expect(endpoint.socketDirectory).toMatch(
          new RegExp(`^${shortTmp}/${LEDGER_TMP_DIR_PREFIX}[0-9a-f]{16}$`)
        );
        // Unguessable: the same userData resolves to a different name each time.
        expect(
          resolveLedgerEndpoint({
            userDataPath: longUserData,
            tmpdir: shortTmp,
          }).socketDirectory
        ).not.toBe(endpoint.socketDirectory);
        expect(endpoint.descriptorPath.startsWith(longUserData)).toBe(true);

        server = makeServer();
        await server.start();
        expect(statSync(endpoint.socketDirectory).mode & 0o777).toBe(0o700);
        expect(readDescriptor(endpoint.descriptorPath).endpoint).toBe(
          endpoint.socketPath
        );
        const client = await connect();
        await client.hello(key());
        expect(
          recordedFallbackDirectory(endpoint.descriptorPath, shortTmp)
        ).toBe(endpoint.socketDirectory);
        await server.stop();
        expect(existsSync(endpoint.socketDirectory)).toBe(false);
      } finally {
        await server.stop();
        rmSync(shortTmp, { recursive: true, force: true });
      }
    });

    it('ignores a descriptor whose endpoint is not a ledger fallback directory', () => {
      const shortTmp = mkdtempSync(join(tmpdir(), 'pf-t-'));
      try {
        const descriptorPath = join(shortTmp, 'descriptor.json');
        writeFileSync(
          descriptorPath,
          JSON.stringify({ endpoint: '/etc/passwd/ledger.sock' })
        );
        expect(recordedFallbackDirectory(descriptorPath, shortTmp)).toBeNull();
        expect(
          recordedFallbackDirectory(join(shortTmp, 'none'), shortTmp)
        ).toBeNull();
      } finally {
        rmSync(shortTmp, { recursive: true, force: true });
      }
    });

    it('refuses a pre-existing fallback directory with the wrong mode', async () => {
      await server.stop();
      const longUserData = join(root, 'x'.repeat(60), 'y'.repeat(60));
      const shortTmp = mkdtempSync(join(tmpdir(), 'pf-t-'));
      try {
        endpoint = resolveLedgerEndpoint({
          userDataPath: longUserData,
          tmpdir: shortTmp,
        });
        mkdirSync(endpoint.socketDirectory, { mode: 0o777 });
        chmodSync(endpoint.socketDirectory, 0o777);
        server = makeServer();
        await expect(server.start()).rejects.toMatchObject({
          reason: 'directory_not_private',
        });
        expect(existsSync(endpoint.descriptorPath)).toBe(false);
      } finally {
        rmSync(shortTmp, { recursive: true, force: true });
      }
    });
  });

  describe('hello', () => {
    it('happy hello: mutual proof, a minted session id, audited', async () => {
      const client = await connect();
      const { session_id } = await client.hello(key());

      expect(session_id).toMatch(/^[0-9a-f-]{36}$/);
      expect(server.sessionCount).toBe(1);
      await waitFor(() => audit.calls.length === 1);
      expect(audit.calls[0].metadata).toEqual({
        action: 'agent_hello',
        host_id: 'claude-code',
        session_id,
        profile: 'full',
        at: expect.any(String),
      });
    });

    it('issues fresh 32-byte server nonces, unique per hello', async () => {
      const nonces = new Set<string>();
      for (let i = 0; i < 5; i += 1) {
        const client = await connect();
        const { server_nonce } = await client.hello(key());
        expect(Buffer.from(server_nonce, 'hex')).toHaveLength(32);
        nonces.add(server_nonce);
      }
      expect(nonces.size).toBe(5);
    });

    it('accepts protocol N - 1', async () => {
      const client = await connect();
      await client.hello(key(), { protocol: LEDGER_PROTOCOL_VERSION - 1 });
      expect(server.sessionCount).toBe(1);
    });

    it.each([LEDGER_PROTOCOL_VERSION - 2, LEDGER_PROTOCOL_VERSION + 1])(
      'refuses protocol %i with PROTOCOL_MISMATCH and closes',
      async (protocol) => {
        const client = await connect();
        const { frame } = await client.helloStart({ protocol });

        expect(frame.error?.data).toEqual({ code: 'PROTOCOL_MISMATCH' });
        expect(frame.error?.message).toMatch(/restart the assistant/i);
        await client.waitClosed();
        await waitFor(() => audit.calls.length === 1);
        expect(audit.calls[0].metadata).toMatchObject({
          action: 'agent_hello_refused',
          host_authenticated: false,
          reason: 'protocol_mismatch',
        });
      }
    );

    it('closes on a wrong key before any call is read', async () => {
      const calls = vi.fn(async () => ({ ok: true }));
      handler = { catalog: calls, call: calls };
      const client = await connect();
      const { frame, client_nonce } = await client.helloStart();
      const wrongKey = Buffer.alloc(32, 7);
      const { computeProxyProof } =
        await import('../../../../../src/electron/main/agentLedger/helloHandshake');
      const server_nonce = frame.result?.server_nonce as string;
      // Pipeline a call right behind the bad proof: it must never run.
      client.send('hello', {
        server_nonce,
        proxy_proof: computeProxyProof(wrongKey, server_nonce, client_nonce),
      });
      client.send('call', { tool: 'find-contacts' });

      const refused = await client.receive();
      expect(refused.error?.message).toBe('Hello refused');
      expect(refused.error?.data).toBeUndefined();
      await client.waitClosed();
      expect(calls).not.toHaveBeenCalled();
      expect(server.sessionCount).toBe(0);
      await waitFor(() => audit.calls.length === 1);
      expect(audit.calls[0].metadata).toMatchObject({
        action: 'agent_hello_refused',
        host_id: 'claude-code',
        host_authenticated: false,
        reason: 'bad_proof',
      });
      expect(audit.calls[0].metadata).not.toHaveProperty('session_id');
    });

    it('refuses a reused server_nonce as replayed', async () => {
      const first = await connect();
      const captured = await first.hello(key());

      const second = await connect();
      await second.helloStart();
      const replay = await second.request('hello', {
        server_nonce: captured.server_nonce,
        proxy_proof: captured.proxy_proof,
      });

      expect(replay.error).toBeDefined();
      await second.waitClosed();
      await waitFor(() => audit.calls.length === 2);
      expect(audit.calls[1].metadata).toMatchObject({
        action: 'agent_hello_refused',
        reason: 'replayed',
        host_authenticated: false,
      });
    });

    it('refuses a reused client_nonce as replayed', async () => {
      const client_nonce = freshNonce();
      const first = await connect();
      await first.hello(key(), { client_nonce });
      const second = await connect();
      const { frame } = await second.helloStart({ client_nonce });
      expect(frame.error).toBeDefined();
      await second.waitClosed();
    });

    it('coalesces repeated refusals per (host, reason) within 10 s', async () => {
      for (let i = 0; i < 3; i += 1) {
        const client = await connect();
        await client.helloStart({ protocol: 99 });
        await client.waitClosed();
      }
      const other = await connect();
      await other.helloStart({ protocol: 99, host: 'cursor' });
      await other.waitClosed();

      await waitFor(() => audit.calls.length >= 2);
      const refused = audit.calls.map((call) => call.metadata);
      expect(refused).toHaveLength(2);
      expect(refused.map((m) => m.host_id)).toEqual(['claude-code', 'cursor']);
    });

    it('closes when the first frame is a call, and audits it', async () => {
      const calls = vi.fn(async () => ({ ok: true }));
      handler = { catalog: calls, call: calls };
      const client = await connect();
      const frame = await client.request('call', { tool: 'find-contacts' });

      expect(frame.error?.data).toEqual({ reason: 'not_hello' });
      await client.waitClosed();
      expect(calls).not.toHaveBeenCalled();
      await waitFor(() => audit.calls.length === 1);
      expect(audit.calls[0].metadata).toMatchObject({
        action: 'agent_hello_refused',
        host_id: null,
        reason: 'not_hello',
      });
    });

    it('closes on a frame that is not JSON before hello', async () => {
      const client = await connect();
      client.sendRaw('not json\n');
      const frame = await client.receive();

      expect(frame.id).toBeNull();
      expect(frame.error?.code).toBe(-32001);
      expect(frame.error?.data).toEqual({ reason: 'invalid_frame' });
      await client.waitClosed();
      await waitFor(() => audit.calls.length === 1);
      expect(audit.calls[0].metadata.reason).toBe('invalid_frame');
    });

    it.each([
      [{ host: 'not-a-host' }, 'invalid_host'],
      [{ profile: 'everything' }, 'invalid_profile'],
      [{ client_nonce: 'abc' }, 'invalid_nonce'],
    ])('refuses %j (%s) before any call is read', async (overrides, reason) => {
      const client = await connect();
      const { frame } = await client.helloStart(overrides);
      expect(frame.error).toBeDefined();
      await client.waitClosed();
      await waitFor(() => audit.calls.length === 1);
      expect(audit.calls[0].metadata.reason).toBe(reason);
    });

    it('closes a connection that never finishes hello', async () => {
      await server.stop();
      server = makeServer({ helloTimeoutMs: 50 });
      await server.start();
      const client = await connect();
      await client.waitClosed();
      await waitFor(() => audit.calls.length === 1);
      expect(audit.calls[0].metadata.reason).toBe('hello_timeout');
    });

    it('closes on a frame over 1 MiB', async () => {
      const client = await connect();
      client.sendRaw('x'.repeat(1024 * 1024 + 10));
      await client.waitClosed();
      await waitFor(() => audit.calls.length === 1);
      expect(audit.calls[0].metadata.reason).toBe('frame_too_large');
    });

    it('a hello timeout after step 1 is audited with the host it named', async () => {
      await server.stop();
      audit.calls.length = 0;
      server = makeServer({ helloTimeoutMs: 50 });
      await server.start();
      const client = await connect();
      await client.helloStart({ host: 'cursor' });
      await client.waitClosed();
      await waitFor(() => audit.calls.length === 1);
      expect(audit.calls[0].metadata).toMatchObject({
        reason: 'hello_timeout',
        host_id: 'cursor',
        host_authenticated: false,
      });
    });

    it('expires the challenge on the same window as the connection timer', async () => {
      await server.stop();
      audit.calls.length = 0;
      let now = 0;
      server = new AgentLedgerServer({
        endpoint,
        audit: () => audit.sink,
        callHandler: () => ({ catalog: async () => 1, call: async () => 1 }),
        helloTimeoutMs: 5000,
        now: () => now,
      });
      await server.start();
      const client = await connect();
      const { frame, client_nonce } = await client.helloStart();
      now = 5001; // past the overridden window, well inside the default 10 s
      const { computeProxyProof } =
        await import('../../../../../src/electron/main/agentLedger/helloHandshake');
      const server_nonce = frame.result?.server_nonce as string;
      const refused = await client.request('hello', {
        server_nonce,
        proxy_proof: computeProxyProof(key(), server_nonce, client_nonce),
      });
      expect(refused.error).toBeDefined();
      await client.waitClosed();
      await waitFor(() => audit.calls.length === 1);
      expect(audit.calls[0].metadata.reason).toBe('expired');
    });

    it('writes the coalesced count of a burst that stops when the ledger stops', async () => {
      for (let i = 0; i < 3; i += 1) {
        const client = await connect();
        await client.helloStart({ protocol: 99 });
        await client.waitClosed();
      }
      await server.stop();
      await waitFor(() => audit.calls.length === 2);
      expect(audit.calls[1].metadata).toMatchObject({
        action: 'agent_hello_refused',
        reason: 'protocol_mismatch',
        coalesced: 2,
      });
    });

    it('ignores a session_id sent on the wire', async () => {
      const client = await connect();
      const { session_id } = await client.hello(key(), {
        session_id: 'attacker-chosen',
      });
      expect(session_id).not.toBe('attacker-chosen');
      const status = await client.request('status', {
        session_id: 'attacker-chosen',
      });
      expect(status.result?.session_id).toBe(session_id);
    });
  });

  describe('sessions', () => {
    it('gives two hosts independent sessions', async () => {
      const a = await connect();
      const b = await connect();
      const sa = await a.hello(key(), { host: 'cursor' });
      const sb = await b.hello(key(), { host: 'codex-cli', profile: 'slim' });

      expect(sa.session_id).not.toBe(sb.session_id);
      expect((await a.request('status')).result).toMatchObject({
        host_id: 'cursor',
        profile: 'full',
        session_id: sa.session_id,
      });
      expect((await b.request('status')).result).toMatchObject({
        host_id: 'codex-cli',
        profile: 'slim',
        session_id: sb.session_id,
      });
    });

    it('status answers the ledger state', async () => {
      const client = await connect();
      await client.hello(key());
      expect((await client.request('status')).result).toMatchObject({
        ledger: 'running',
        mcp_enabled: true,
        protocol: LEDGER_PROTOCOL_VERSION,
        revoked: false,
      });
    });

    it("revokeHost notifies that host's sessions; their next call is CONSENT_REVOKED; others unaffected", async () => {
      const calls = vi.fn(async () => ({ ok: true }));
      handler = { catalog: calls, call: calls };
      const cursor1 = await connect();
      const cursor2 = await connect();
      const codex = await connect();
      await cursor1.hello(key(), { host: 'cursor' });
      await cursor2.hello(key(), { host: 'cursor' });
      await codex.hello(key(), { host: 'codex-cli' });

      expect(server.revokeHost('cursor')).toBe(2);

      for (const client of [cursor1, cursor2]) {
        const notify = await client.receive();
        expect(notify).toMatchObject({
          method: 'notify',
          params: { type: 'revoked' },
        });
        const next = await client.request('call', { tool: 'find-contacts' });
        expect(readAgentErrorCode(next.result)).toBe('CONSENT_REVOKED');
      }
      expect(calls).not.toHaveBeenCalled();

      const fine = await codex.request('call', { tool: 'find-contacts' });
      expect(fine.result).toEqual({ ok: true });
      expect(calls).toHaveBeenCalledWith(
        expect.objectContaining({ host_id: 'codex-cli' }),
        { tool: 'find-contacts' }
      );
    });

    it('a host revoked while its call runs gets CONSENT_REVOKED, not the result', async () => {
      let release!: () => void;
      const started = vi.fn();
      handler = {
        catalog: async () => ({}),
        call: () =>
          new Promise((resolve) => {
            started();
            release = () => resolve({ secret: 'data' });
          }),
      };
      const client = await connect();
      await client.hello(key(), { host: 'cursor' });
      client.send('call', { tool: 'find-contacts' });
      await waitFor(() => started.mock.calls.length === 1);

      server.revokeHost('cursor');
      release();

      const frames = [await client.receive(), await client.receive()];
      const answer = frames.find((frame) => frame.id !== undefined);
      expect(frames.some((frame) => frame.method === 'notify')).toBe(true);
      expect(readAgentErrorCode(answer?.result)).toBe('CONSENT_REVOKED');
      expect(JSON.stringify(answer)).not.toContain('secret');
    });

    it('closes a session that sends a frame over 1 MiB', async () => {
      const client = await connect();
      await client.hello(key());
      expect(server.sessionCount).toBe(1);
      client.sendRaw('x'.repeat(1024 * 1024 + 10));

      const frame = await client.receive();
      expect(frame.error?.code).toBe(-32600);
      await client.waitClosed();
      expect(server.sessionCount).toBe(0);
    });

    it('serves a burst of small frames totalling more than 1 MiB', async () => {
      const client = await connect();
      await client.hello(key());
      const pad = 'p'.repeat(2000);
      const count = 600; // ~1.2 MiB in one write
      client.sendRaw(
        Array.from(
          { length: count },
          (_, i) =>
            `${JSON.stringify({ jsonrpc: '2.0', id: i, method: 'status', params: { pad } })}\n`
        ).join('')
      );
      for (let i = 0; i < count; i += 1) {
        expect((await client.receive()).id).toBe(i);
      }
      expect(client.closed).toBe(false);
    });

    it('stop() notifies every session before closing it', async () => {
      const client = await connect();
      await client.hello(key());
      await server.stop('disabled');
      expect(await client.receive()).toMatchObject({
        method: 'notify',
        params: { type: 'disabled' },
      });
      await client.waitClosed();
    });

    it('stop() flushes the call handler once (pending audit summaries)', async () => {
      const flush = vi.fn();
      handler = { catalog: async () => ({}), call: async () => ({}), flush };
      await server.stop();
      expect(flush).toHaveBeenCalledTimes(1);
    });

    it('stop() survives a handler without flush, or a throwing one', async () => {
      await expect(server.stop()).resolves.toBeUndefined();
      handler = {
        catalog: async () => ({}),
        call: async () => ({}),
        flush: () => {
          throw new Error('boom');
        },
      };
      await expect(server.stop()).resolves.toBeUndefined();
    });

    it('routes catalog and call to the injected handler with the session context', async () => {
      const catalog = vi.fn(async () => ({ tools: [] }));
      const call = vi.fn(async () => ({ content: [] }));
      handler = { catalog, call };
      const client = await connect();
      const { session_id } = await client.hello(key());

      expect((await client.request('catalog')).result).toEqual({ tools: [] });
      expect((await client.request('call', { tool: 'x' })).result).toEqual({
        content: [],
      });
      expect(catalog).toHaveBeenCalledWith({
        session_id,
        host_id: 'claude-code',
        profile: 'full',
      });
    });

    it('answers a thrown handler with an internal error and keeps the session', async () => {
      handler = {
        catalog: async () => ({}),
        call: async () => {
          throw new Error('boom');
        },
      };
      const client = await connect();
      await client.hello(key());
      const failed = await client.request('call', {});
      expect(failed.error?.code).toBe(-32603);
      expect((await client.request('status')).result?.ledger).toBe('running');
    });

    it('answers unknown methods, a second hello and garbage without closing', async () => {
      const client = await connect();
      await client.hello(key());
      expect((await client.request('kg:entity:delete')).error?.code).toBe(
        -32601
      );
      expect((await client.request('hello', {})).error?.code).toBe(-32600);
      client.sendRaw('{bad\n');
      expect((await client.receive()).error?.code).toBe(-32700);
      expect(client.closed).toBe(false);
    });

    it('forgets a session when its connection closes', async () => {
      const client = await connect();
      await client.hello(key());
      expect(server.sessionCount).toBe(1);
      client.close();
      await waitFor(() => server.sessionCount === 0);
    });
  });
});

describe('default call handler (before 70.2)', () => {
  it('answers catalog and call with a typed TOOL_OFF "not served yet"', async () => {
    setAgentLedgerCallHandler(null);
    const { notServedYetCallHandler } =
      await import('../../../../../src/electron/main/agentLedger/ledgerCallHandler');
    const context = {
      session_id: 's',
      host_id: 'cursor' as const,
      profile: 'full' as const,
    };
    for (const result of [
      await notServedYetCallHandler.catalog(context),
      await notServedYetCallHandler.call(context, {}),
    ]) {
      expect(readAgentErrorCode(result)).toBe('TOOL_OFF');
      expect(JSON.stringify(result)).toContain('not served yet');
    }
  });
});
