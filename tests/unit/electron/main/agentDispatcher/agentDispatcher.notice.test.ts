// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.9 — the first-call notice through the dispatcher: the gate's
 * decided grant state reaches the notifier seam (wired by
 * `installAgentDispatcher` over the shared snapshots), calls stopped before
 * the gate never reach it, and a notifier that hangs, rejects or throws
 * changes neither the call's result nor its timing.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const buildPack = vi.hoisted(() => vi.fn());

vi.mock(
  '../../../../../src/core/composition/agentSurface/buildAgentSurfaceServices',
  () => ({ buildAgentSurfaceServices: buildPack })
);
vi.mock('../../../../../src/electron/serviceManager', () => ({
  getElectronServices: vi.fn(() => null),
}));
vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { installAgentDispatcher } from '../../../../../src/electron/main/agentDispatcher/installAgentDispatcher';
import { createAgentDispatcher } from '../../../../../src/electron/main/agentDispatcher/agentDispatcher';
import { createHostGrantGate } from '../../../../../src/electron/main/agentDispatcher/hostGrantGate';
import type { AgentDispatchContext } from '../../../../../src/electron/main/agentDispatcher/dispatcherSeams';
import {
  createFirstCallNotifier,
  FIRST_CALL_QUIET_GAP_MS,
  type FirstCallNotifier,
} from '../../../../../src/electron/main/agentNotice/firstCallNotice';
import type { ElectronServices } from '../../../../../src/core/composition/types';
import type { AgentLedgerCallHandler } from '../../../../../src/electron/main/agentLedger';
import {
  agentErrorResult,
  readAgentErrorCode,
  type AssistantHostId,
} from '../../../../../src/shared/agentSurface/agentSurfaceTypes';
import { logger } from '../../../../../src/utils/logger';
import {
  FULL_CONTEXT,
  fakeGrants,
  fakeSettings,
  manualScheduler,
  memoryKeychain,
  recordingAuditSink,
  stubPack,
  testAuditor,
} from './dispatcherTestKit';

const MINUTE = 60_000;
const OK = { content: [{ type: 'text' as const, text: '{"ok":true}' }] };
/** A served read that succeeds over the stub pack's search service. */
const SUMMARY = { name: 'find-contacts', arguments: { query: 'Alex' } };

function fakeNotifications() {
  const shown: Array<{ body: string; click: () => void }> = [];
  const state = { supported: true };
  class FakeNotification {
    static isSupported = () => state.supported;
    private onClick: () => void = () => undefined;
    constructor(private readonly opts: { title: string; body: string }) {}
    on(event: string, listener: () => void) {
      if (event === 'click') this.onClick = listener;
      return this;
    }
    show() {
      shown.push({ body: this.opts.body, click: () => this.onClick() });
    }
  }
  return { FakeNotification, shown, state };
}

/** The seam runs on a later turn (`setImmediate`): let it run. */
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

const as = (host: AssistantHostId, session = 'session-1') => ({
  ...FULL_CONTEXT,
  host_id: host,
  session_id: session,
});

describe('first-call notice through installAgentDispatcher (Story 71.9)', () => {
  let audit: ReturnType<typeof recordingAuditSink>;
  let settings: ReturnType<typeof fakeSettings>;
  let grants: ReturnType<typeof fakeGrants>;
  let notifications: ReturnType<typeof fakeNotifications>;
  let links: {
    openAgentActivity: ReturnType<typeof vi.fn>;
    openAgentAccess: ReturnType<typeof vi.fn>;
  };
  let clock: number;
  let installed: AgentLedgerCallHandler;

  async function install(notifier?: FirstCallNotifier): Promise<void> {
    const tree = {
      userSettings: { settingsService: settings.service },
      privacy: { agentHostGrantService: grants.service },
    } as unknown as ElectronServices;
    await installAgentDispatcher({
      getElectronServices: () => tree,
      install: (handler) => {
        installed = handler!;
      },
      keychain: memoryKeychain().keychain,
      notifier:
        notifier ??
        createFirstCallNotifier({
          links,
          notification: notifications.FakeNotification,
          getLocale: () => 'en-US',
          now: () => clock,
        }),
    });
  }

  beforeEach(async () => {
    audit = recordingAuditSink();
    settings = fakeSettings({ mcp_enabled: true });
    grants = fakeGrants();
    notifications = fakeNotifications();
    links = { openAgentActivity: vi.fn(), openAgentAccess: vi.fn() };
    clock = 5_000_000;
    buildPack.mockReset().mockResolvedValue(
      stubPack(audit.sink, {
        searchService: {
          search: vi.fn(async () => ({ success: true, data: [] })),
        },
      } as never)
    );
    await install();
  });

  const bodies = () => notifications.shown.map((notice) => notice.body);

  /** A call through the installed dispatcher, then the deferred notifier. */
  async function callFlushed(
    ctx: ReturnType<typeof as>,
    params: unknown
  ): ReturnType<AgentLedgerCallHandler['call']> {
    const result = await installed.call(ctx, params);
    await flush();
    return result;
  }

  it('enabled first call: one notice naming the host; the click opens Agent Activity; the result is unchanged', async () => {
    const result = await callFlushed(as('claude-code'), SUMMARY);
    expect((result as { isError?: boolean }).isError).toBeUndefined();
    expect(bodies()).toEqual(['Claude Code started using PersonalFLOW']);
    notifications.shown[0].click();
    expect(links.openAgentActivity).toHaveBeenCalledTimes(1);

    // The same call with no notifier returns the same result.
    const plain = await (async () => {
      const before = installed;
      await installAgentDispatcher({
        getElectronServices: () =>
          ({
            userSettings: { settingsService: settings.service },
            privacy: { agentHostGrantService: grants.service },
          }) as unknown as ElectronServices,
        install: (handler) => {
          installed = handler!;
        },
        keychain: memoryKeychain().keychain,
      });
      const out = await callFlushed(as('claude-code'), SUMMARY);
      installed = before;
      return out;
    })();
    expect(result).toEqual(plain);
  });

  it('second call 5 min later, same or new session: no notice', async () => {
    await callFlushed(as('claude-code', 's1'), SUMMARY);
    clock += 5 * MINUTE;
    await callFlushed(as('claude-code', 's2'), SUMMARY);
    await callFlushed(as('claude-code', 's1'), SUMMARY);
    expect(notifications.shown).toHaveLength(1);
  });

  it('quiet gap: the next call 30 min after the last one raises a new notice', async () => {
    await callFlushed(as('claude-code'), SUMMARY);
    clock += FIRST_CALL_QUIET_GAP_MS;
    await callFlushed(as('claude-code'), SUMMARY);
    expect(notifications.shown).toHaveLength(2);
  });

  it('two hosts within a minute: one notice each', async () => {
    await callFlushed(as('claude-code'), SUMMARY);
    clock += 30_000;
    await callFlushed(as('cursor'), SUMMARY);
    expect(bodies()).toEqual([
      'Claude Code started using PersonalFLOW',
      'Cursor started using PersonalFLOW',
    ]);
  });

  it('pending host: the pending notice, the click opens AI Agent Access, the refusal is unchanged', async () => {
    grants.states.cursor = 'pending';
    const result = await callFlushed(as('cursor'), SUMMARY);
    expect(readAgentErrorCode(result)).toBe('HOST_NOT_ENABLED');
    expect(bodies()).toEqual([
      'Cursor wants to use PersonalFLOW. Review it in AI Agent Access.',
    ]);
    notifications.shown[0].click();
    expect(links.openAgentAccess).toHaveBeenCalledTimes(1);
    expect(links.openAgentActivity).not.toHaveBeenCalled();
  });

  it('an unknown host turned pending on first contact gets the pending notice', async () => {
    grants.states.hermes = 'none';
    const result = await callFlushed(as('hermes'), SUMMARY);
    expect(readAgentErrorCode(result)).toBe('HOST_NOT_ENABLED');
    expect(bodies()).toEqual([
      'Hermes wants to use PersonalFLOW. Review it in AI Agent Access.',
    ]);
  });

  it('an enabled host refused later in the gate (tool off) still raises the notice', async () => {
    grants.modes['find-contacts'] = 'off';
    const result = await callFlushed(as('claude-code'), SUMMARY);
    expect(readAgentErrorCode(result)).toBe('TOOL_OFF');
    expect(notifications.shown).toHaveLength(1);
  });

  it('revoked host: no notice', async () => {
    grants.states['codex-cli'] = 'revoked';
    const result = await callFlushed(as('codex-cli'), SUMMARY);
    expect(readAgentErrorCode(result)).toBe('CONSENT_REVOKED');
    expect(notifications.shown).toHaveLength(0);
  });

  it('agent access off: no notice', async () => {
    settings.values.mcp_enabled = false;
    const result = await callFlushed(as('claude-code'), SUMMARY);
    expect(readAgentErrorCode(result)).toBe('MCP_DISABLED');
    expect(notifications.shown).toHaveLength(0);
  });

  it('stopped before the gate (invalid, unknown tool): no notice; the next gate-reaching call fires it', async () => {
    await callFlushed(as('claude-code'), { bogus: true });
    await callFlushed(as('claude-code'), { name: 'no-such-tool' });
    await callFlushed(as('claude-code'), {
      name: 'find-contacts',
      arguments: { query: 42 },
    });
    expect(notifications.shown).toHaveLength(0);
    await callFlushed(as('claude-code'), SUMMARY);
    expect(notifications.shown).toHaveLength(1);
  });

  it('busy (queue full): no notice', async () => {
    await installed.refuseBusy!(as('claude-code'), SUMMARY);
    await flush();
    expect(notifications.shown).toHaveLength(0);
  });

  it('unsupported: no notice, call unaffected', async () => {
    notifications.state.supported = false;
    const result = await callFlushed(as('claude-code'), SUMMARY);
    expect(readAgentErrorCode(result)).toBeNull();
    expect(notifications.shown).toHaveLength(0);
  });

  it('a notifier that throws: the call result is unaffected and the error logged', async () => {
    const baseline = await callFlushed(as('claude-code'), SUMMARY);
    await install({
      noteCall: () => {
        throw new Error('notifier broke');
      },
    });
    const result = await callFlushed(as('claude-code'), SUMMARY);
    expect(result).toEqual(baseline);
    expect(logger.error).toHaveBeenCalledWith(
      'Agent dispatcher: gate-decided notifier failed',
      { host_id: 'claude-code', error: 'notifier broke' }
    );
  });

  it('no notifier: nothing is wired and calls run as before', async () => {
    await installAgentDispatcher({
      getElectronServices: () =>
        ({
          userSettings: { settingsService: settings.service },
          privacy: { agentHostGrantService: grants.service },
        }) as unknown as ElectronServices,
      install: (handler) => {
        installed = handler!;
      },
      keychain: memoryKeychain().keychain,
    });
    const result = await callFlushed(as('claude-code'), SUMMARY);
    expect(readAgentErrorCode(result)).toBeNull();
  });
});

describe('the gate-decided seam in createAgentDispatcher (Story 71.9)', () => {
  let audit: ReturnType<typeof recordingAuditSink>;
  let settings: ReturnType<typeof fakeSettings>;
  let grants: ReturnType<typeof fakeGrants>;
  let handler: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.mocked(logger.error).mockClear();
    audit = recordingAuditSink();
    settings = fakeSettings({ mcp_enabled: true });
    grants = fakeGrants();
    handler = vi.fn().mockResolvedValue(OK);
  });

  function build(
    onGateDecided: (ctx: AgentDispatchContext) => void | Promise<void>,
    limited = false
  ) {
    return createAgentDispatcher({
      services: stubPack(audit.sink),
      gate: createHostGrantGate({
        getSettingsService: () => settings.service,
        getGrantService: () => grants.service as never,
      }),
      limiter: {
        check: async () =>
          limited
            ? {
                result: agentErrorResult('RATE_LIMITED', 'slow down'),
                reason: 'RATE_LIMITED' as const,
              }
            : null,
      },
      createHandler: () => handler,
      auditor: testAuditor(audit.sink, {
        schedule: manualScheduler().schedule,
      }),
      onGateDecided,
    });
  }

  it('is called once per gate-reaching call, with the call context', async () => {
    const seam = vi.fn();
    const dispatcher = build(seam);
    await dispatcher.call(as('claude-code'), SUMMARY);
    await flush();
    expect(seam).toHaveBeenCalledTimes(1);
    expect(seam.mock.calls[0][0]).toMatchObject({
      host_id: 'claude-code',
      session_id: 'session-1',
    });
  });

  it('a rate-limited call never reaches it', async () => {
    const seam = vi.fn();
    const dispatcher = build(seam, true);
    const result = await dispatcher.call(as('claude-code'), SUMMARY);
    expect(readAgentErrorCode(result)).toBe('RATE_LIMITED');
    await flush();
    expect(seam).not.toHaveBeenCalled();
  });

  it('a gate throw (fail closed) still reaches it after the decision', async () => {
    grants.state.unreadable = true;
    const seam = vi.fn();
    const dispatcher = build(seam);
    const result = await dispatcher.call(as('claude-code'), SUMMARY);
    expect((result as { isError?: boolean }).isError).toBe(true);
    await flush();
    expect(seam).toHaveBeenCalledTimes(1);
  });

  it('a notifier that hangs: the call returns without waiting for it', async () => {
    let settle: () => void = () => undefined;
    const hanging = new Promise<void>((resolve) => {
      settle = resolve;
    });
    const seam = vi.fn(() => hanging);
    const dispatcher = build(seam);
    const outcome = await Promise.race([
      dispatcher.call(as('claude-code'), SUMMARY).then(() => 'returned'),
      new Promise((resolve) => setTimeout(() => resolve('timed out'), 1000)),
    ]);
    expect(outcome).toBe('returned');
    await flush();
    expect(seam).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledTimes(1);
    settle();
  });

  it('a slow synchronous notifier runs only after the call has returned', async () => {
    const order: string[] = [];
    const dispatcher = build(() => {
      order.push('notifier');
    });
    await dispatcher.call(as('claude-code'), SUMMARY);
    order.push('returned');
    await flush();
    expect(order).toEqual(['returned', 'notifier']);
  });

  it('a notifier that rejects or throws: the result is unchanged and the error logged', async () => {
    const baseline = await build(() => undefined).call(
      as('claude-code'),
      SUMMARY
    );
    const rejecting = await build(() =>
      Promise.reject(new Error('rejected'))
    ).call(as('claude-code'), SUMMARY);
    const throwing = await build(() => {
      throw new Error('thrown');
    }).call(as('claude-code'), SUMMARY);
    expect(rejecting).toEqual(baseline);
    expect(throwing).toEqual(baseline);
    await vi.waitFor(() => {
      expect(logger.error).toHaveBeenCalledWith(
        'Agent dispatcher: gate-decided notifier failed',
        { host_id: 'claude-code', error: 'rejected' }
      );
      expect(logger.error).toHaveBeenCalledWith(
        'Agent dispatcher: gate-decided notifier failed',
        { host_id: 'claude-code', error: 'thrown' }
      );
    });
  });
});
