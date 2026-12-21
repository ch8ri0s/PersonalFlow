// SPDX-License-Identifier: EUPL-1.2
/**
 * The proxy's MCP side (Story 70.5): `initialize` (2025-11-25), `tools/list`
 * from the snapshot, `tools/call` relayed with the marker, and the process
 * wiring of `runProxy` (argument errors exit 1 on stderr; skill flags).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.unmock('fs');
vi.unmock('node:fs');
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  createProxyRelay,
  createProxyServer,
  runProxy,
} from '../../../../src/mcp/proxy/proxyServer';
import {
  proxyInstructions,
  proxyToolList,
} from '../../../../src/mcp/proxy/toolRelay';
import { PROMPT_DEFINITIONS } from '../../../../src/mcp/prompts/definitions';
import { readAgentErrorCode } from '../../../../src/shared/agentSurface/agentSurfaceTypes';

type Message = Record<string, unknown> & {
  id?: number;
  result?: any;
  error?: any;
};

async function connect(server: ReturnType<typeof createProxyServer>) {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const received: Message[] = [];
  const waiters = new Map<number, (m: Message) => void>();
  clientSide.onmessage = (message) => {
    const m = message as Message;
    received.push(m);
    if (typeof m.id === 'number') waiters.get(m.id)?.(m);
  };
  await server.connect(serverSide);
  await clientSide.start();
  const request = (id: number, method: string, params?: unknown) =>
    new Promise<Message>((resolve) => {
      waiters.set(id, resolve);
      void clientSide.send({ jsonrpc: '2.0', id, method, params } as never);
    });
  return { clientSide, request, received };
}

describe('createProxyServer', () => {
  it('negotiates 2025-11-25, lists the snapshot and relays calls', async () => {
    const client = {
      call: vi.fn(async () => ({
        kind: 'refused' as const,
        code: 'LEDGER_NOT_RUNNING' as const,
      })),
      isRunning: vi.fn(async () => false),
    };
    const log = vi.fn();
    const relay = createProxyRelay(
      { descriptorPath: null, host: 'legacy-unnamed', profile: 'full' },
      client,
      log
    );
    const { request, clientSide } = await connect(createProxyServer(relay));

    const init = await request(1, 'initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    });
    expect(init.result.protocolVersion).toBe('2025-11-25');
    expect(init.result.serverInfo.name).toBe('personalflow');
    // The profile's instructions, current with the installed app.
    expect(init.result.instructions).toBe(proxyInstructions('full'));
    expect(init.result.instructions).toContain('follow the server');
    await clientSide.send({
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    } as never);

    const list = await request(2, 'tools/list');
    expect(list.result.tools.map((t: { name: string }) => t.name)).toEqual(
      proxyToolList('full').map((t) => t.name)
    );

    const call = await request(3, 'tools/call', {
      name: 'find-contacts',
      arguments: { query: 'x' },
    });
    expect(readAgentErrorCode(call.result)).toBe('LEDGER_NOT_RUNNING');
    expect(call.result._meta).toEqual({ via: 'PersonalFLOW' });
    expect(client.call).toHaveBeenCalledWith({
      name: 'find-contacts',
      arguments: { query: 'x' },
    });
  });

  it('serves the prompts itself, with no ledger running', async () => {
    const client = {
      call: vi.fn(),
      isRunning: vi.fn(async () => false),
    };
    const relay = createProxyRelay(
      { descriptorPath: null, host: 'claude-desktop', profile: 'full' },
      client as never,
      vi.fn()
    );
    const { request, clientSide } = await connect(createProxyServer(relay));
    const init = await request(1, 'initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    });
    expect(init.result.capabilities.prompts).toEqual({});
    await clientSide.send({
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    } as never);

    const list = await request(2, 'prompts/list');
    expect(list.result.prompts.map((p: { name: string }) => p.name)).toEqual(
      PROMPT_DEFINITIONS.map((p) => p.name)
    );
    expect(
      list.result.prompts.find(
        (p: { name: string }) => p.name === 'just-met-someone'
      ).arguments
    ).toEqual([
      { name: 'person_name', description: "Person's name", required: true },
      {
        name: 'context',
        description: 'Where/how you met them',
        required: true,
      },
      expect.objectContaining({ name: 'details', required: false }),
    ]);

    const got = await request(3, 'prompts/get', {
      name: 'just-met-someone',
      arguments: { person_name: 'Ada', context: 'at a conference' },
    });
    expect(got.result.messages).toHaveLength(1);
    expect(got.result.messages[0].role).toBe('user');
    expect(got.result.messages[0].content.text).toContain(
      'I just met Ada — at a conference.'
    );

    const missing = await request(4, 'prompts/get', {
      name: 'just-met-someone',
      arguments: { person_name: 'Ada' },
    });
    expect(missing.error).toMatchObject({ code: -32602 });

    const unknown = await request(5, 'prompts/get', { name: 'nope' });
    expect(unknown.error).toMatchObject({ code: -32602 });

    expect(client.call).not.toHaveBeenCalled();
    expect(client.isRunning).not.toHaveBeenCalled();
  });

  it('start-personalflow asks the client whether a ledger answers', async () => {
    const client = {
      call: vi.fn(),
      isRunning: vi.fn(async () => true),
    };
    const relay = createProxyRelay(
      { descriptorPath: null, host: 'claude-code', profile: 'full' },
      client as never,
      vi.fn()
    );
    const result = await relay.callTool('start-personalflow', {});
    expect(client.isRunning).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(result)).toContain('already running');
  });
});

describe('runProxy', () => {
  afterEach(() => vi.restoreAllMocks());

  it('an invalid --host returns exit code 1 with a stderr line', () => {
    const log = vi.fn();
    const serve = vi.fn();
    expect(
      runProxy(['node', 'server.js', '--host', 'evil'], { log, serve })
    ).toBe(1);
    expect(log.mock.calls[0][0]).toContain('--host');
    expect(serve).not.toHaveBeenCalled();
  });

  it('--print-skill writes the skill and serves nothing', () => {
    const write = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true);
    const serve = vi.fn();
    expect(
      runProxy(['node', 'server.js', '--print-skill'], { serve })
    ).toBeNull();
    expect(write).toHaveBeenCalled();
    expect(serve).not.toHaveBeenCalled();
  });

  it('an --install-skill that cannot write returns 1 with one fixed stderr line', () => {
    const log = vi.fn();
    const serve = vi.fn();
    const blocker = join(
      mkdtempSync(join(tmpdir(), 'pf-skill-')),
      'not-a-directory'
    );
    writeFileSync(blocker, 'x');
    expect(
      runProxy(['node', 'server.js', '--install-skill', join(blocker, 'sub')], {
        log,
        serve,
      })
    ).toBe(1);
    expect(log).toHaveBeenCalledWith(
      'PersonalFLOW proxy: the agent skill could not be written.'
    );
    expect(serve).not.toHaveBeenCalled();
  });

  it('serves with a server factory, logs ready, and exits when stdin ends', () => {
    const log = vi.fn();
    const exit = vi.fn();
    const factories: Array<() => unknown> = [];
    const before = {
      SIGTERM: process.listeners('SIGTERM'),
      SIGINT: process.listeners('SIGINT'),
    };
    const code = runProxy(
      [
        'node',
        'server.js',
        '--descriptor',
        '/nowhere/d.json',
        '--host',
        'cursor',
      ],
      { log, exit, serve: (factory) => factories.push(factory) }
    );
    expect(code).toBeNull();
    expect(factories).toHaveLength(1);
    expect(factories[0]()).toBeDefined();
    expect(log.mock.calls.at(-1)?.[0]).toMatch(
      /ready \(host cursor, profile full\)/
    );
    process.stdin.emit('end');
    expect(exit).toHaveBeenCalledWith(0);
    for (const signal of ['SIGTERM', 'SIGINT'] as const) {
      for (const listener of process.listeners(signal)) {
        if (!before[signal].includes(listener)) {
          process.removeListener(signal, listener);
        }
      }
    }
  });
});
