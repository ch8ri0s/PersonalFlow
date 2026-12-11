// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 92.10 (FR-L30): the refusals an assistant relays for each FR-L30
 * case, plus the tool-off, protocol-mismatch and timeout refusals, each
 * driven through its real producer:
 *
 * - access off: the ledger gate, the headless `mcp_enabled` gate, the
 *   ledger's access-off notice, the proxy relay and `start-personalflow`;
 * - not granted: the ledger gate and the headless gate;
 * - revoked: both gates and the ledger's mid-session revoke;
 * - not running: the proxy relay with no ledger (every snapshot tool), the
 *   ledger's quit notice;
 * - start while closed: `start-personalflow`;
 * - other: tool off (gate), protocol mismatch and timeout (proxy relay).
 *
 * Not covered here (not FR-L30 cases): the writer-lock refusal,
 * `NOT_AVAILABLE_TO_HOSTS`, the ledger's hello-time protocol mismatch and
 * the rate-limit refusal.
 *
 * Each message is one line of at most 240 characters (D2), names what the
 * user must do, and carries no path, stack or `{`: static text only.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';

vi.unmock('fs');
vi.unmock('node:fs');

vi.mock('../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ChildProcess } from 'node:child_process';
import { createHostGrantGate } from '../../../src/electron/main/agentDispatcher/hostGrantGate';
import { AgentLedgerServer } from '../../../src/electron/main/agentLedger/agentLedgerServer';
import {
  resolveLedgerEndpoint,
  type LedgerEndpointPaths,
} from '../../../src/electron/main/agentLedger/endpointPath';
import type { AgentLedgerCallHandler } from '../../../src/electron/main/agentLedger';
import { getCatalogEntry } from '../../../src/mcp/catalog';
import { checkMcpEnabled } from '../../../src/mcp/consent';
import { createHeadlessHostGate } from '../../../src/mcp/hostGrantGate';
import { CONSENT_REVOKED_MESSAGE } from '../../../src/mcp/hostGrantMessages';
import { LedgerClient } from '../../../src/mcp/proxy/ledgerClient';
import type { LedgerRefusalCode } from '../../../src/mcp/proxy/ledgerClient';
import { createProxyRelay } from '../../../src/mcp/proxy/proxyServer';
import {
  ALREADY_RUNNING_MESSAGE,
  NO_APP_BINARY_MESSAGE,
  START_PERSONALFLOW_TOOL,
  startPersonalflow,
} from '../../../src/mcp/proxy/startPersonalflow';
import {
  PROXY_REFUSAL_MESSAGES,
  createToolRelay,
  proxyToolList,
} from '../../../src/mcp/proxy/toolRelay';
import {
  LEGACY_UNNAMED_HOST_ID,
  type AgentErrorCode,
} from '../../../src/shared/agentSurface/agentSurfaceTypes';
import {
  FULL_CONTEXT,
  fakeGrants,
  fakeSettings,
} from '../electron/main/agentDispatcher/dispatcherTestKit';
import {
  LedgerTestClient,
  readKey,
  waitFor,
  type WireFrame,
} from '../electron/main/agentLedger/ledgerTestClient';

const MAX_LENGTH = 240;
const SETTINGS_PATH = 'Settings → Integrations → AI Agent Access';

/** A phrase naming what the user (or the assistant, for them) must do. */
const ACTION =
  /Settings → Integrations → AI Agent Access|\bopen PersonalFLOW\b|start-personalflow|\bRestart (?:your|the) assistant\b|\btry (?:your request )?again\b|\bcheck PersonalFLOW\b|in the PersonalFLOW app/i;
/** A filesystem path: `/x`, `~/x` or `C:\x`. */
const PATH = /(?:^|[\s(])(?:\/|~\/|[A-Za-z]:\\)\S/;
/** A stack frame or a source location. */
const STACK = /\bat \S+ \(|\.(?:[cm]?js|ts):\d+/;

/** The message and code of a tool result: a typed error, or plain text. */
function readResult(result: unknown): {
  code: AgentErrorCode | null;
  message: string;
} {
  const text = (result as { content: { type: string; text: string }[] })
    .content[0].text;
  try {
    const body = JSON.parse(text) as {
      error?: { code: AgentErrorCode; message: string };
    };
    if (body.error)
      return { code: body.error.code, message: body.error.message };
  } catch {
    // Plain text (start-personalflow's success answers).
  }
  return { code: null, message: text };
}

/** Asserts `message` is short, static, one line, and names an action. */
function expectRelayableText(message: string, needsAction = true): void {
  expect(message).not.toContain('\n');
  expect(message.length).toBeGreaterThan(0);
  expect(message.length).toBeLessThanOrEqual(MAX_LENGTH);
  expect(message).not.toContain('{');
  expect(message).not.toMatch(PATH);
  expect(message).not.toMatch(STACK);
  if (needsAction) expect(message).toMatch(ACTION);
}

/** Asserts `result` is the typed refusal `code` with a relayable message. */
function expectRelayable(result: unknown, code: AgentErrorCode): string {
  const read = readResult(result);
  expect(read.code).toBe(code);
  expectRelayableText(read.message);
  return read.message;
}

const FIND = getCatalogEntry('find-contacts');
const END = getCatalogEntry('remove-relation');

function mainGate(
  options: {
    mcp_enabled?: unknown;
    settingsUnreadable?: boolean;
    host?: string;
    state?: 'none' | 'pending' | 'enabled' | 'revoked';
    modes?: Record<string, string>;
  } = {}
) {
  const settings = fakeSettings({ mcp_enabled: options.mcp_enabled ?? true });
  settings.state.unreadable = options.settingsUnreadable ?? false;
  const grants = fakeGrants();
  const host = options.host ?? FULL_CONTEXT.host_id;
  // eslint-disable-next-line security/detect-object-injection -- test fixture
  if (options.state) grants.states[host] = options.state;
  Object.assign(grants.modes, options.modes ?? {});
  const gate = createHostGrantGate({
    getSettingsService: () => settings.service,
    getGrantService: () => grants.service as never,
  });
  return {
    grants,
    check: (entry = FIND) =>
      gate.check({ ...FULL_CONTEXT, host_id: host as never }, entry),
  };
}

function headlessGate(state: 'none' | 'pending' | 'revoked' | 'unreadable') {
  return createHeadlessHostGate({
    readState: async () => {
      if (state === 'unreadable') throw new Error('no such table at /db');
      return (
        state === 'none'
          ? { state, row: null }
          : {
              state,
              row: {
                host_id: LEGACY_UNNAMED_HOST_ID,
                display_name: null,
                tool_modes: {},
                merge_mode: 'off',
                redacted_fields: [],
                summaries_only: false,
                created_at: 't',
                updated_at: 't',
              },
            }
      ) as never;
    },
  });
}

/** The relay as the proxy wires it, with every ledger call refused `code`. */
function relayRefusing(code: LedgerRefusalCode) {
  return createToolRelay({
    profile: 'full',
    callLedger: async () => ({ kind: 'refused', code }),
    startPersonalflow: async () => ({}),
    log: () => {},
  });
}

function fakeChild(event: 'spawn' | 'error'): ChildProcess {
  const child = new EventEmitter() as EventEmitter & { unref: () => void };
  child.unref = vi.fn();
  setImmediate(() =>
    event === 'spawn'
      ? child.emit('spawn')
      : child.emit('error', new Error('ENOENT at /Applications/secret'))
  );
  return child as unknown as ChildProcess;
}

/** The proxy's relay over a real ledger client, with no app running. */
function downRelay(root: string) {
  const args = {
    descriptorPath: join(root, 'nowhere', 'descriptor.json'),
    host: 'claude-code' as const,
    profile: 'full' as const,
  };
  const client = new LedgerClient({ ...args, log: () => {} });
  return { relay: createProxyRelay(args, client, () => {}), client };
}

const ELECTRON = { ...process.versions, electron: '42.0.0' };

/** A real ledger whose call handler holds every call until released. */
async function ledgerWithHeldCalls(root: string) {
  const endpoint: LedgerEndpointPaths = resolveLedgerEndpoint({
    userDataPath: join(root, 'ud'),
  });
  const releases: Array<() => void> = [];
  const handler: AgentLedgerCallHandler = {
    catalog: async () => ({}),
    call: () =>
      new Promise((resolve) => releases.push(() => resolve({ ok: true }))),
  };
  const server = new AgentLedgerServer({
    endpoint,
    audit: () => ({ logEvent: async () => ({ success: true }) }),
    callHandler: () => handler,
  });
  await server.start();
  const client = await LedgerTestClient.connect(endpoint.socketPath);
  await client.hello(readKey(endpoint.descriptorPath), { host: 'cursor' });
  /** Holds one call, so the session stays open through a notice. */
  async function holdOneCall(): Promise<void> {
    client.send('call', { tool: 'find-contacts' }, 1);
    await waitFor(() => releases.length === 1);
  }
  /** Sends a call after the notice and returns its inline answer. */
  async function callAfterNotice(): Promise<WireFrame> {
    const notice = await client.receive();
    expect(notice.method).toBe('notify');
    client.send('call', { tool: 'find-contacts' }, 2);
    return client.receive();
  }
  return {
    server,
    client,
    holdOneCall,
    callAfterNotice,
    releaseAll: () => releases.splice(0).forEach((release) => release()),
  };
}

describe('relayable refusals (Story 92.10, FR-L30)', () => {
  let root: string;

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'pf-rr-'));
  });
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  /**
   * One row per in-process producer: [FR-L30 case, producer, result, typed
   * code, text the message must contain or equal]. The socket-bound ledger
   * notices and the no-ledger relay loop follow the table.
   */
  type Row = readonly [
    group: string,
    producer: string,
    produce: () => Promise<unknown>,
    code: AgentErrorCode,
    expected: { contains?: string; equals?: string },
  ];
  const settingsOff = () => fakeSettings({ mcp_enabled: false }).service;
  const settingsUnreadable = () => {
    const settings = fakeSettings({ mcp_enabled: true });
    settings.state.unreadable = true;
    return settings.service;
  };
  const TABLE: readonly Row[] = [
    // Access off.
    [
      'access off',
      'ledger gate',
      () => mainGate({ mcp_enabled: false }).check(),
      'MCP_DISABLED',
      { contains: SETTINGS_PATH },
    ],
    [
      'access off',
      'ledger gate, switch unreadable',
      () => mainGate({ settingsUnreadable: true }).check(),
      'MCP_DISABLED',
      { contains: SETTINGS_PATH },
    ],
    [
      'access off',
      'headless switch',
      () => checkMcpEnabled(settingsOff()),
      'MCP_DISABLED',
      { contains: SETTINGS_PATH },
    ],
    [
      'access off',
      'headless switch, unreadable',
      () => checkMcpEnabled(settingsUnreadable()),
      'MCP_DISABLED',
      { contains: SETTINGS_PATH },
    ],
    [
      'access off',
      'proxy relay (D1)',
      () => relayRefusing('MCP_DISABLED').callTool('find-contacts', {}),
      'MCP_DISABLED',
      { equals: PROXY_REFUSAL_MESSAGES.MCP_DISABLED },
    ],
    [
      'access off',
      'start-personalflow',
      () =>
        startPersonalflow({
          isRunning: async () => false,
          isDisabled: () => true,
        }),
      'MCP_DISABLED',
      { equals: PROXY_REFUSAL_MESSAGES.MCP_DISABLED },
    ],
    // Not granted.
    [
      'not granted',
      'ledger gate, unknown host',
      () => mainGate({ host: 'codex-cli', state: 'none' }).check(),
      'HOST_NOT_ENABLED',
      { contains: SETTINGS_PATH },
    ],
    [
      'not granted',
      'ledger gate, pending host',
      () => mainGate({ state: 'pending' }).check(),
      'HOST_NOT_ENABLED',
      { contains: SETTINGS_PATH },
    ],
    [
      'not granted',
      'ledger gate, grantless legacy host',
      () => mainGate({ host: LEGACY_UNNAMED_HOST_ID, state: 'none' }).check(),
      'HOST_NOT_ENABLED',
      { contains: SETTINGS_PATH },
    ],
    [
      'not granted',
      'headless gate, no grant',
      () => headlessGate('none').check(FIND),
      'HOST_NOT_ENABLED',
      { contains: SETTINGS_PATH },
    ],
    [
      'not granted',
      'headless gate, pending',
      () => headlessGate('pending').check(FIND),
      'HOST_NOT_ENABLED',
      { contains: SETTINGS_PATH },
    ],
    [
      'not granted',
      'headless gate, unreadable grant',
      () => headlessGate('unreadable').check(FIND),
      'HOST_NOT_ENABLED',
      { contains: 'open PersonalFLOW' },
    ],
    // Revoked.
    [
      'revoked',
      'ledger gate',
      () => mainGate({ state: 'revoked' }).check(),
      'CONSENT_REVOKED',
      { equals: CONSENT_REVOKED_MESSAGE },
    ],
    [
      'revoked',
      'headless gate',
      () => headlessGate('revoked').check(FIND),
      'CONSENT_REVOKED',
      { equals: CONSENT_REVOKED_MESSAGE },
    ],
    // Not running.
    [
      'not running',
      'proxy relay',
      () => relayRefusing('LEDGER_NOT_RUNNING').callTool('find-contacts', {}),
      'LEDGER_NOT_RUNNING',
      { equals: PROXY_REFUSAL_MESSAGES.LEDGER_NOT_RUNNING },
    ],
    // Start while closed.
    [
      'start while closed',
      'start-personalflow, no app binary',
      () =>
        startPersonalflow({
          isRunning: async () => false,
          versions: { ...process.versions, electron: undefined } as never,
        }),
      'NOT_AVAILABLE_TO_HOSTS',
      { equals: NO_APP_BINARY_MESSAGE },
    ],
    [
      'start while closed',
      'start-personalflow, spawn failed',
      () =>
        startPersonalflow({
          isRunning: async () => false,
          versions: ELECTRON,
          execPath: '/Applications/PersonalFLOW.app/x',
          env: {},
          spawn: () => fakeChild('error'),
        }),
      'LEDGER_NOT_RUNNING',
      { contains: 'Open PersonalFLOW yourself' },
    ],
    // Other gate and relay refusals.
    [
      'other',
      'ledger gate, tool off',
      () => mainGate({ modes: { 'find-contacts': 'off' } }).check(),
      'TOOL_OFF',
      { contains: SETTINGS_PATH },
    ],
    [
      'other',
      'ledger gate, end-relationship off',
      () => mainGate({ modes: { 'remove-relation': 'off' } }).check(END),
      'TOOL_OFF',
      { contains: 'in the PersonalFLOW app' },
    ],
    [
      'other',
      'proxy relay, protocol mismatch',
      () => relayRefusing('PROTOCOL_MISMATCH').callTool('find-contacts', {}),
      'PROTOCOL_MISMATCH',
      { equals: PROXY_REFUSAL_MESSAGES.PROTOCOL_MISMATCH },
    ],
    [
      'other',
      'proxy relay, timeout',
      () => relayRefusing('TIMEOUT').callTool('find-contacts', {}),
      'TIMEOUT',
      { equals: PROXY_REFUSAL_MESSAGES.TIMEOUT },
    ],
  ];

  it.each(TABLE)(
    '%s · %s answers %s with a relayable message',
    async (_group, _producer, produce, code, expected) => {
      const message = expectRelayable(await produce(), code);
      if (expected.equals !== undefined) expect(message).toBe(expected.equals);
      if (expected.contains !== undefined)
        expect(message).toContain(expected.contains);
    }
  );

  it('the shared revoke text names where to re-enable and keeps "do not retry"', () => {
    expect(CONSENT_REVOKED_MESSAGE).toContain(SETTINGS_PATH);
    expect(CONSENT_REVOKED_MESSAGE).toContain('do not retry');
  });

  it('an unknown host gets a pending row (92.7); a grantless legacy host does not', async () => {
    const unknown = mainGate({ host: 'codex-cli', state: 'none' });
    await unknown.check();
    expect(unknown.grants.ensured).toEqual(['codex-cli']);
    expectRelayable(await unknown.check(), 'HOST_NOT_ENABLED');
    const legacy = mainGate({ host: LEGACY_UNNAMED_HOST_ID, state: 'none' });
    await legacy.check();
    expect(legacy.grants.ensured).toEqual([]);
  });

  describe('ledger notices on a live session (Unix socket)', () => {
    it('access off: a call after the notice answers MCP_DISABLED, marked', async () => {
      const ledger = await ledgerWithHeldCalls(join(root, 'a'));
      try {
        await ledger.holdOneCall();
        const stopped = ledger.server.stop('disabled');
        const answer = await ledger.callAfterNotice();
        expectRelayable(answer.result, 'MCP_DISABLED');
        expect(answer.result?._meta).toEqual({ via: 'PersonalFLOW' });
        ledger.releaseAll();
        await stopped;
      } finally {
        ledger.client.close();
        ledger.releaseAll();
        await ledger.server.stop();
      }
    });

    it('revoked mid-session: a call answers CONSENT_REVOKED with the shared text, marked', async () => {
      const ledger = await ledgerWithHeldCalls(join(root, 'b'));
      try {
        expect(ledger.server.revokeHost('cursor')).toBe(1);
        const answer = await ledger.callAfterNotice();
        expect(expectRelayable(answer.result, 'CONSENT_REVOKED')).toBe(
          CONSENT_REVOKED_MESSAGE
        );
        expect(answer.result?._meta).toEqual({ via: 'PersonalFLOW' });
      } finally {
        ledger.client.close();
        ledger.releaseAll();
        await ledger.server.stop();
      }
    });

    it('quitting: a call after the notice answers LEDGER_NOT_RUNNING, marked', async () => {
      const ledger = await ledgerWithHeldCalls(join(root, 'c'));
      try {
        await ledger.holdOneCall();
        ledger.server.beginShutdownSync();
        const answer = await ledger.callAfterNotice();
        expect(expectRelayable(answer.result, 'LEDGER_NOT_RUNNING')).toContain(
          'start-personalflow'
        );
        expect(answer.result?._meta).toEqual({ via: 'PersonalFLOW' });
      } finally {
        ledger.client.close();
        ledger.releaseAll();
        await ledger.server.stop('shutdown');
      }
    });
  });

  describe('the proxy with no ledger (real ledger client)', () => {
    const SENTINEL = 'sentinel-ada-lovelace-7f3a';

    it('every snapshot tool answers LEDGER_NOT_RUNNING and never echoes its arguments', async () => {
      const { relay, client } = downRelay(root);
      try {
        const tools = proxyToolList('full').filter(
          (tool) => tool.name !== START_PERSONALFLOW_TOOL.name
        );
        expect(tools.length).toBeGreaterThan(5);
        for (const tool of tools) {
          // Every argument the tool declares, each set to the sentinel.
          const properties = (tool.inputSchema.properties ?? {}) as Record<
            string,
            unknown
          >;
          const args = Object.fromEntries(
            Object.keys(properties).map((key) => [key, SENTINEL])
          );
          const result = await relay.callTool(tool.name, args);
          const message = expectRelayable(result, 'LEDGER_NOT_RUNNING');
          expect(message).toBe(PROXY_REFUSAL_MESSAGES.LEDGER_NOT_RUNNING);
          expect(message).toContain('start-personalflow');
          expect(JSON.stringify(result)).not.toContain(SENTINEL);
          expect(result._meta).toEqual({ via: 'PersonalFLOW' });
        }
      } finally {
        client.close();
      }
    });

    it('start-personalflow under plain Node spawns nothing and answers statically', async () => {
      const { relay, client } = downRelay(root);
      try {
        const result = await relay.callTool(START_PERSONALFLOW_TOOL.name, {});
        expect(expectRelayable(result, 'NOT_AVAILABLE_TO_HOSTS')).toBe(
          NO_APP_BINARY_MESSAGE
        );
      } finally {
        client.close();
      }
    });
  });

  describe('start-personalflow success texts and description', () => {
    it('a spawned app answers a static "starting" text, never contact data', async () => {
      const result = await startPersonalflow({
        isRunning: async () => false,
        versions: ELECTRON,
        execPath: '/Applications/PersonalFLOW.app/x',
        env: {},
        spawn: () => fakeChild('spawn'),
      });
      const read = readResult(result);
      expect(read.code).toBeNull();
      expectRelayableText(read.message);
    });

    it('an app already running answers a static text (not a refusal)', async () => {
      const result = await startPersonalflow({ isRunning: async () => true });
      const read = readResult(result);
      expect(read).toEqual({ code: null, message: ALREADY_RUNNING_MESSAGE });
      expectRelayableText(read.message, false);
    });

    it('its description says to call it only after a not-running answer, at the user’s request', () => {
      expect(START_PERSONALFLOW_TOOL.description).toMatch(
        /only after a PersonalFLOW tool reported that the app is not running/
      );
      expect(START_PERSONALFLOW_TOOL.description).toMatch(
        /only when the user asks you to open PersonalFLOW/
      );
    });
  });
});
