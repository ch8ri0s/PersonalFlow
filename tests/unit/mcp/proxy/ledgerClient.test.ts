// SPDX-License-Identifier: EUPL-1.2
/**
 * The proxy's ledger client (Story 70.5) against a fake ledger over a real
 * Unix socket: the happy path, app down, access off (marker and `notify
 * disabled`), the hostile cases (forged proof, oversized frame, garbage,
 * unknown reply id, hostile descriptor), timeout without retry, protocol
 * mismatch and reconnect.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('fs');
vi.unmock('node:fs');

import { symlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import {
  LedgerClient,
  type LedgerClientOptions,
} from '../../../../src/mcp/proxy/ledgerClient';
import {
  MCP_DISABLED_MESSAGE,
  startPersonalflow,
} from '../../../../src/mcp/proxy/startPersonalflow';
import { readAgentErrorCode } from '../../../../src/shared/agentSurface/agentSurfaceTypes';
import { FakeLedger, okResult } from './fakeLedger';

describe('LedgerClient', () => {
  let ledger: FakeLedger;
  let client: LedgerClient | null;
  let logs: string[];

  function makeClient(overrides: Partial<LedgerClientOptions> = {}) {
    client = new LedgerClient({
      descriptorPath: ledger.descriptorPath,
      host: 'claude-code',
      profile: 'full',
      log: (line) => logs.push(line),
      ...overrides,
    });
    return client;
  }

  beforeEach(async () => {
    logs = [];
    client = null;
    ledger = new FakeLedger();
    ledger.writeDescriptor();
    await ledger.listen();
  });

  afterEach(async () => {
    client?.close();
    await ledger.dispose();
  });

  it('runs the mutual hello as the declared host and relays one call unchanged', async () => {
    const result = await makeClient().call({
      name: 'find-contacts',
      arguments: { query: 'Ada' },
    });

    expect(result).toEqual({
      kind: 'result',
      result: okResult('find-contacts'),
    });
    const frames = ledger.connections[0].frames;
    expect(frames[0].params).toMatchObject({
      protocol: 1,
      host: 'claude-code',
      profile: 'full',
    });
    expect(frames[1].params).toHaveProperty('proxy_proof');
    expect(ledger.calls[0].params).toEqual({
      name: 'find-contacts',
      arguments: { query: 'Ada' },
    });
  });

  it('opens one connection for several calls and keeps their order', async () => {
    const c = makeClient();
    const results = await Promise.all([
      c.call({ name: 'a' }),
      c.call({ name: 'b' }),
      c.call({ name: 'c' }),
    ]);
    expect(results.map((r) => (r.kind === 'result' ? r.result : null))).toEqual(
      [okResult('a'), okResult('b'), okResult('c')]
    );
    expect(ledger.connections).toHaveLength(1);
  });

  it('never connects before the first call', async () => {
    makeClient();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(ledger.connections).toHaveLength(0);
  });

  describe('app down', () => {
    it('LEDGER_NOT_RUNNING with no descriptor argument', async () => {
      const result = await makeClient({ descriptorPath: null }).call({
        name: 'find-contacts',
      });
      expect(result).toEqual({ kind: 'refused', code: 'LEDGER_NOT_RUNNING' });
    });

    it('LEDGER_NOT_RUNNING when the socket refuses (ECONNREFUSED)', async () => {
      await ledger.stopListening();
      const result = await makeClient().call({ name: 'find-contacts' });
      expect(result).toEqual({ kind: 'refused', code: 'LEDGER_NOT_RUNNING' });
    });

    it('LEDGER_NOT_RUNNING when the descriptor file is missing', async () => {
      const result = await makeClient({
        descriptorPath: join(ledger.dir, 'absent.json'),
      }).call({ name: 'x' });
      expect(result).toEqual({ kind: 'refused', code: 'LEDGER_NOT_RUNNING' });
      expect(logs.join('\n')).toContain('(unreadable)');
    });

    it('LEDGER_NOT_RUNNING on Windows without reading any file', async () => {
      const result = await makeClient({ files: { platform: 'win32' } }).call({
        name: 'x',
      });
      expect(result).toEqual({ kind: 'refused', code: 'LEDGER_NOT_RUNNING' });
      expect(ledger.connections).toHaveLength(0);
    });
  });

  describe('access off (D2)', () => {
    beforeEach(() => ledger.stopListening());

    it('MCP_DISABLED when a valid marker names a live pid', async () => {
      ledger.writeMarker({ version: 1, pid: process.pid });
      const result = await makeClient().call({ name: 'x' });
      expect(result).toEqual({ kind: 'refused', code: 'MCP_DISABLED' });
    });

    it('start-personalflow with a live marker: MCP_DISABLED, no spawn', async () => {
      ledger.writeMarker({ version: 1, pid: process.pid });
      const c = makeClient();
      const spawn = vi.fn();
      const result = await startPersonalflow({
        isRunning: () => c.isRunning(),
        isDisabled: () => c.isDisabled(),
        spawn,
        versions: { ...process.versions, electron: '42.0.0' },
      });
      expect(readAgentErrorCode(result)).toBe('MCP_DISABLED');
      expect(JSON.stringify(result)).toContain(
        JSON.stringify(MCP_DISABLED_MESSAGE).slice(1, -1)
      );
      expect(spawn).not.toHaveBeenCalled();
    });

    it('LEDGER_NOT_RUNNING when the marker pid is dead (ESRCH)', async () => {
      ledger.writeMarker({ version: 1, pid: 4242 });
      const kill = vi.fn(() => {
        throw Object.assign(new Error('no such process'), { code: 'ESRCH' });
      });
      const result = await makeClient({ files: { kill } }).call({ name: 'x' });
      expect(result).toEqual({ kind: 'refused', code: 'LEDGER_NOT_RUNNING' });
      expect(kill).toHaveBeenCalledWith(4242, 0);
    });

    it('LEDGER_NOT_RUNNING when the marker pid belongs to another user (EPERM)', async () => {
      ledger.writeMarker({ version: 1, pid: 1 });
      const kill = vi.fn(() => {
        throw Object.assign(new Error('not permitted'), { code: 'EPERM' });
      });
      const result = await makeClient({ files: { kill } }).call({ name: 'x' });
      expect(result).toEqual({ kind: 'refused', code: 'LEDGER_NOT_RUNNING' });
    });

    it('LEDGER_NOT_RUNNING when the marker is invalid', async () => {
      ledger.writeMarker({ version: 2, pid: process.pid });
      expect(await makeClient().call({ name: 'x' })).toEqual({
        kind: 'refused',
        code: 'LEDGER_NOT_RUNNING',
      });
    });
  });

  it('MCP_DISABLED after notify disabled, until a reconnect succeeds', async () => {
    ledger.configure({
      onCall: (frame, connection) => {
        connection.send({
          jsonrpc: '2.0',
          method: 'notify',
          params: { type: 'disabled' },
        });
        connection.send({
          jsonrpc: '2.0',
          id: frame.id,
          result: okResult('first'),
        });
        connection.socket.end();
      },
    });
    const c = makeClient();
    expect(await c.call({ name: 'x' })).toEqual({
      kind: 'result',
      result: okResult('first'),
    });
    await ledger.stopListening();
    // No marker, but this process was told access is off.
    expect(await c.call({ name: 'x' })).toEqual({
      kind: 'refused',
      code: 'MCP_DISABLED',
    });

    ledger.configure({});
    await ledger.listen();
    expect(await c.call({ name: 'y' })).toEqual({
      kind: 'result',
      result: okResult('y'),
    });
  });

  describe('hostile ledger', () => {
    it('a forged ledger_proof: LEDGER_NOT_RUNNING, no proxy_proof sent', async () => {
      ledger.configure({
        onHelloStart: (frame, connection) =>
          connection.send({
            jsonrpc: '2.0',
            id: frame.id,
            result: {
              server_nonce: 'a'.repeat(64),
              ledger_proof: 'b'.repeat(64),
            },
          }),
      });
      const result = await makeClient().call({ name: 'x' });
      expect(result).toEqual({ kind: 'refused', code: 'LEDGER_NOT_RUNNING' });
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(ledger.connections[0].frames).toHaveLength(1);
      expect(ledger.calls).toHaveLength(0);
      expect(logs.join('\n')).toContain('failed to prove itself');
    });

    it('a malformed challenge (bad nonce): LEDGER_NOT_RUNNING', async () => {
      ledger.configure({
        onHelloStart: (frame, connection) =>
          connection.send({
            jsonrpc: '2.0',
            id: frame.id,
            result: { server_nonce: 'nope', ledger_proof: 'x' },
          }),
      });
      expect(await makeClient().call({ name: 'x' })).toEqual({
        kind: 'refused',
        code: 'LEDGER_NOT_RUNNING',
      });
    });

    it('an oversized frame closes the connection: LEDGER_NOT_RUNNING', async () => {
      ledger.configure({
        onCall: (_frame, connection) =>
          connection.sendRaw(`${'x'.repeat(1024 * 1024 + 10)}\n`),
      });
      expect(await makeClient().call({ name: 'x' })).toEqual({
        kind: 'refused',
        code: 'LEDGER_NOT_RUNNING',
      });
    });

    it('garbage JSON closes the connection: LEDGER_NOT_RUNNING', async () => {
      ledger.configure({
        onCall: (_frame, connection) => connection.sendRaw('{not json\n'),
      });
      expect(await makeClient().call({ name: 'x' })).toEqual({
        kind: 'refused',
        code: 'LEDGER_NOT_RUNNING',
      });
    });

    it('a non-object frame closes the connection', async () => {
      ledger.configure({
        onCall: (_frame, connection) => connection.sendRaw('[1,2]\n'),
      });
      expect((await makeClient().call({ name: 'x' })).kind).toBe('refused');
    });

    it('a reply with neither result nor error closes the connection', async () => {
      ledger.configure({
        onCall: (frame, connection) =>
          connection.send({ jsonrpc: '2.0', id: frame.id }),
      });
      expect(await makeClient().call({ name: 'x' })).toEqual({
        kind: 'refused',
        code: 'LEDGER_NOT_RUNNING',
      });
    });

    it('a reply to an unknown id is dropped; the real reply still lands', async () => {
      ledger.configure({
        onCall: (frame, connection) => {
          connection.send({
            jsonrpc: '2.0',
            id: 999,
            result: okResult('stray'),
          });
          connection.send({
            jsonrpc: '2.0',
            id: frame.id,
            result: okResult('real'),
          });
        },
      });
      expect(await makeClient().call({ name: 'x' })).toEqual({
        kind: 'result',
        result: okResult('real'),
      });
    });

    it('a JSON-RPC error on call is a typed refusal, not a crash', async () => {
      ledger.configure({
        onCall: (frame, connection) =>
          connection.send({
            jsonrpc: '2.0',
            id: frame.id,
            error: { code: -32603, message: 'Internal error' },
          }),
      });
      expect(await makeClient().call({ name: 'x' })).toEqual({
        kind: 'refused',
        code: 'LEDGER_NOT_RUNNING',
      });
    });
  });

  describe('hostile descriptor', () => {
    it.each([
      ['mode 0644', () => ledger.writeDescriptor(undefined, 0o644)],
      ['bad JSON', () => ledger.writeDescriptor('{nope')],
      [
        'over 4 KiB',
        () =>
          ledger.writeDescriptor({
            version: 1,
            endpoint: 'x'.repeat(5000),
            key: 'a'.repeat(64),
          }),
      ],
      [
        'a short key',
        () =>
          ledger.writeDescriptor({
            version: 1,
            endpoint: ledger.socketPath,
            key: 'abc',
          }),
      ],
      [
        'a wrong version',
        () =>
          ledger.writeDescriptor({
            version: 2,
            endpoint: ledger.socketPath,
            key: ledger.key.toString('hex'),
          }),
      ],
    ])('%s: LEDGER_NOT_RUNNING, never connects', async (_label, write) => {
      write();
      expect(await makeClient().call({ name: 'x' })).toEqual({
        kind: 'refused',
        code: 'LEDGER_NOT_RUNNING',
      });
      expect(ledger.connections).toHaveLength(0);
    });

    it.skipIf(process.platform === 'win32')(
      'a FIFO: LEDGER_NOT_RUNNING promptly, never blocks or connects',
      async () => {
        const fifo = join(ledger.dir, 'fifo.json');
        execFileSync('mkfifo', ['-m', '600', fifo]);
        const started = Date.now();
        expect(
          await makeClient({ descriptorPath: fifo }).call({ name: 'x' })
        ).toEqual({ kind: 'refused', code: 'LEDGER_NOT_RUNNING' });
        expect(Date.now() - started).toBeLessThan(1000);
        expect(ledger.connections).toHaveLength(0);
      }
    );

    it('a symlink: LEDGER_NOT_RUNNING, never connects', async () => {
      const link = join(ledger.dir, 'link.json');
      symlinkSync(ledger.descriptorPath, link);
      expect(
        await makeClient({ descriptorPath: link }).call({ name: 'x' })
      ).toEqual({
        kind: 'refused',
        code: 'LEDGER_NOT_RUNNING',
      });
      expect(ledger.connections).toHaveLength(0);
    });

    it('another owner: LEDGER_NOT_RUNNING, never connects', async () => {
      const uid = (process.getuid?.() ?? 0) + 1;
      expect(await makeClient({ files: { uid } }).call({ name: 'x' })).toEqual({
        kind: 'refused',
        code: 'LEDGER_NOT_RUNNING',
      });
      expect(ledger.connections).toHaveLength(0);
    });
  });

  it('TIMEOUT when the ledger never answers: not retried, connection dropped, the next call re-opens', async () => {
    // Call 1 is never answered (a stuck handler blocks the connection).
    ledger.configure({ onCall: () => undefined });
    const c = makeClient({ timeoutMs: 100 });
    expect(await c.call({ name: 'slow' })).toEqual({
      kind: 'refused',
      code: 'TIMEOUT',
    });
    expect(ledger.calls).toHaveLength(1);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(ledger.connections[0].socket.destroyed).toBe(true);

    // Call 2 goes out on a new connection and gets its own answer.
    ledger.configure({});
    expect(await c.call({ name: 'next' })).toEqual({
      kind: 'result',
      result: okResult('next'),
    });
    expect(ledger.connections).toHaveLength(2);
    expect(ledger.calls.map((f) => f.params?.name)).toEqual(['slow', 'next']);
  });

  it('TIMEOUT when hello is never answered', async () => {
    ledger.configure({ onHelloStart: () => undefined });
    expect(await makeClient({ timeoutMs: 100 }).call({ name: 'x' })).toEqual({
      kind: 'refused',
      code: 'TIMEOUT',
    });
  });

  it('PROTOCOL_MISMATCH when the ledger refuses the protocol', async () => {
    ledger.configure({
      onHelloStart: (frame, connection) =>
        connection.send({
          jsonrpc: '2.0',
          id: frame.id,
          error: {
            code: -32001,
            message: 'restart',
            data: { code: 'PROTOCOL_MISMATCH' },
          },
        }),
    });
    const c = makeClient();
    expect(await c.call({ name: 'x' })).toEqual({
      kind: 'refused',
      code: 'PROTOCOL_MISMATCH',
    });
    expect(await c.isRunning()).toBe(true);
  });

  it('any other hello refusal reads as not running', async () => {
    ledger.configure({
      onHelloStart: (frame, connection) =>
        connection.send({
          jsonrpc: '2.0',
          id: frame.id,
          error: { code: -32001, message: 'Hello refused' },
        }),
    });
    expect(await makeClient().call({ name: 'x' })).toEqual({
      kind: 'refused',
      code: 'LEDGER_NOT_RUNNING',
    });
  });

  it('re-opens a dropped connection on the next call, re-reading the descriptor', async () => {
    const c = makeClient();
    await c.call({ name: 'a' });
    ledger.connections[0].socket.destroy();
    await new Promise((resolve) => setTimeout(resolve, 20));

    // The app restarted with a new key and endpoint.
    await ledger.stopListening();
    const next = new FakeLedger();
    try {
      next.writeDescriptor();
      await next.listen();
      ledger.writeDescriptor({
        version: 1,
        endpoint: next.socketPath,
        key: next.key.toString('hex'),
      });
      expect(await c.call({ name: 'b' })).toEqual({
        kind: 'result',
        result: okResult('b'),
      });
      expect(next.calls).toHaveLength(1);
    } finally {
      c.close();
      await next.dispose();
    }
  });

  it('isRunning: true with a live ledger, false without', async () => {
    expect(await makeClient().isRunning()).toBe(true);
    client!.close();
    await ledger.stopListening();
    expect(await makeClient().isRunning()).toBe(false);
  });

  describe('Story 70.6: retire on notify, the Q4 flag rule, back after quit', () => {
    function notify(
      connection: { send(payload: unknown): void },
      type: string
    ): void {
      connection.send({ jsonrpc: '2.0', method: 'notify', params: { type } });
    }

    it('a notify retires the session: its pending reply still resolves, the next call opens a fresh connection', async () => {
      ledger.configure({
        onCall: (frame, connection) => {
          if (ledger.calls.length === 1) notify(connection, 'disabled');
          connection.send({
            jsonrpc: '2.0',
            id: frame.id,
            result: okResult(String(frame.params?.name)),
          });
        },
      });
      const c = makeClient();
      expect(await c.call({ name: 'a' })).toEqual({
        kind: 'result',
        result: okResult('a'),
      });
      expect(await c.call({ name: 'b' })).toEqual({
        kind: 'result',
        result: okResult('b'),
      });
      expect(ledger.connections).toHaveLength(2);
      expect(ledger.connections[1].frames.map((f) => f.method)).toEqual([
        'hello',
        'hello',
        'call',
      ]);
    });

    it('an unknown notify type changes nothing: the session keeps serving', async () => {
      ledger.configure({
        onCall: (frame, connection) => {
          notify(connection, 'something-else');
          connection.send({
            jsonrpc: '2.0',
            id: frame.id,
            result: okResult('ok'),
          });
        },
      });
      const c = makeClient();
      await c.call({ name: 'a' });
      await c.call({ name: 'b' });
      expect(ledger.connections).toHaveLength(1);
    });

    it('notify shutdown clears the disabled flag: quitting while access was off reads LEDGER_NOT_RUNNING', async () => {
      ledger.configure({
        onCall: (frame, connection) => {
          notify(connection, 'disabled');
          connection.send({
            jsonrpc: '2.0',
            id: frame.id,
            result: okResult('first'),
          });
          notify(connection, 'shutdown');
          connection.socket.end();
        },
      });
      const c = makeClient();
      await c.call({ name: 'x' });
      await ledger.stopListening();
      expect(c.isDisabled()).toBe(false);
      expect(await c.call({ name: 'x' })).toEqual({
        kind: 'refused',
        code: 'LEDGER_NOT_RUNNING',
      });
    });

    it('Q4: an open with neither descriptor nor live marker clears the flag; a live marker keeps MCP_DISABLED', async () => {
      ledger.configure({
        onCall: (frame, connection) => {
          notify(connection, 'disabled');
          connection.send({
            jsonrpc: '2.0',
            id: frame.id,
            result: okResult('first'),
          });
          connection.socket.end();
        },
      });
      const c = makeClient();
      await c.call({ name: 'x' });
      await ledger.stopListening();
      execFileSync('rm', ['-f', ledger.descriptorPath]);

      ledger.writeMarker({ version: 1, pid: process.pid });
      expect(await c.call({ name: 'x' })).toEqual({
        kind: 'refused',
        code: 'MCP_DISABLED',
      });

      execFileSync('rm', [
        '-f',
        join(ledger.dir, 'agent-ledger-disabled.json'),
      ]);
      expect(await c.call({ name: 'x' })).toEqual({
        kind: 'refused',
        code: 'LEDGER_NOT_RUNNING',
      });
      expect(c.isDisabled()).toBe(false);
    });

    it('back after quit: the next call re-reads the descriptor (new key) and succeeds without a restart', async () => {
      ledger.configure({
        onCall: (frame, connection) => {
          connection.send({
            jsonrpc: '2.0',
            id: frame.id,
            result: okResult('before'),
          });
          notify(connection, 'shutdown');
          connection.socket.end();
        },
      });
      const c = makeClient();
      await c.call({ name: 'a' });
      await ledger.stopListening();
      execFileSync('rm', ['-f', ledger.descriptorPath]);
      expect(await c.call({ name: 'a' })).toEqual({
        kind: 'refused',
        code: 'LEDGER_NOT_RUNNING',
      });

      const relaunched = new FakeLedger();
      try {
        await relaunched.listen();
        ledger.writeDescriptor({
          version: 1,
          endpoint: relaunched.socketPath,
          key: relaunched.key.toString('hex'),
        });
        expect(await c.call({ name: 'b' })).toEqual({
          kind: 'result',
          result: okResult('b'),
        });
      } finally {
        c.close();
        await relaunched.dispose();
      }
    });
  });
});
