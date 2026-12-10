// SPDX-License-Identifier: EUPL-1.2
/**
 * `kg:settings:connectAssistant` (Story 92.5): grant → switch → writer, in
 * that order, with short-circuits; the switch is written only when the
 * enforced value is off, audited, and never through the legacy grant.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

const calls: string[] = [];
const mockLogEvent = vi.hoisted(() => vi.fn());
const mockNotifyMcpEnabledChanged = vi.hoisted(() => vi.fn());
const mockRestoreHost = vi.hoisted(() => vi.fn());
const mockRegisterAssistant = vi.hoisted(() => vi.fn());

vi.mock('../../../src/electron/main/agentLedger', () => ({
  notifyMcpEnabledChanged: () => mockNotifyMcpEnabledChanged(),
  restoreHost: (hostId: string) => mockRestoreHost(hostId),
}));
vi.mock('../../../src/electron/handlers/migrated/privacyHandlers', () => ({
  getSharedAuditLogService: () => () => ({
    logEvent: (...args: unknown[]) => mockLogEvent(...args),
  }),
}));
vi.mock('../../../src/electron/mcp/hostConfig/registerAssistant', () => ({
  registerAssistant: mockRegisterAssistant,
}));

import { registerAssistantConnectHandlers } from '../../../src/electron/handlers/migrated/assistantConnectHandlers';
import { settingsApproveAssistantSchema } from '../../../src/electron/validation/settingsSchemas';
import { ASSISTANT_HOST_IDS } from '../../../src/shared/agentSurface/agentSurfaceTypes';

const CHANNEL = 'kg:settings:connectAssistant';
const APPROVE_CHANNEL = 'kg:settings:approveAssistant';

const ENV = {
  platform: 'darwin' as const,
  homeDir: '/tmp/h',
  appDataDir: '/tmp/a',
  downloadsDir: '/tmp/d',
};

const REGISTRATION = {
  host_id: 'codex-cli',
  server: { status: 'registered', path: '/tmp/h/.codex/config.toml' },
  skills: { status: 'installed', path: '/tmp/h/.agents/skills' },
  restart_required: true,
};

function setup(
  options: {
    connect?: unknown;
    enforced?: unknown;
    setResult?: unknown;
    grantService?: boolean;
    readFails?: boolean;
    /** The approve handler's grant read (default `pending`; an Error throws). */
    state?: string | Error;
  } = {}
) {
  const loadState = vi.fn(async () => {
    if (options.state instanceof Error) throw options.state;
    return { state: options.state ?? 'pending', row: null };
  });
  const connectHost = vi.fn(async (hostId: string) => {
    calls.push(`grant:${hostId}`);
    if (options.connect instanceof Error) throw options.connect;
    return options.connect ?? { success: true, data: 'created' };
  });
  const enableLegacyOnAgentAccess = vi.fn();
  const getSetting = vi.fn(async () =>
    options.readFails
      ? { success: false, error: 'io' }
      : { success: true, data: options.enforced ?? false }
  );
  const setSetting = vi.fn(async (input: { key: string; value: unknown }) => {
    calls.push(`set:${input.key}=${String(input.value)}`);
    return options.setResult ?? { success: true, data: input };
  });
  const services = {
    db: null,
    noteFileService: null,
    kgSettingsService: { getSetting, setSetting },
    agentHostGrantService:
      options.grantService === false
        ? null
        : { connectHost, enableLegacyOnAgentAccess, loadState },
  };
  const resolveEnv = vi.fn(() => ENV);
  const { factory, registeredHandlers } = makeMockFactory();
  registerAssistantConnectHandlers(factory, services as never, resolveEnv);
  const invoke = (params: unknown) =>
    registeredHandlers.get(CHANNEL)!.handler(params);
  const approve = (params: unknown) =>
    registeredHandlers.get(APPROVE_CHANNEL)!.handler(params);
  return {
    factory,
    invoke,
    approve,
    connectHost,
    enableLegacyOnAgentAccess,
    setSetting,
    resolveEnv,
  };
}

beforeEach(() => {
  calls.length = 0;
  mockLogEvent.mockReset();
  mockLogEvent.mockResolvedValue({ success: true, data: { id: 'audit-1' } });
  mockNotifyMcpEnabledChanged.mockReset();
  mockNotifyMcpEnabledChanged.mockResolvedValue({ state: 'listening' });
  mockRestoreHost.mockReset();
  mockRegisterAssistant.mockReset();
  mockRegisterAssistant.mockImplementation(async (hostId: string) => {
    calls.push(`writer:${hostId}`);
    return REGISTRATION;
  });
});

describe('registerAssistantConnectHandlers', () => {
  it('registers exactly kg:settings:connectAssistant and approveAssistant', () => {
    const { factory } = setup();
    expectRegisteredChannels(factory, [CHANNEL, APPROVE_CHANNEL]);
  });

  it('first connect with the switch off: grant, then the audited switch, then the writer', async () => {
    const kit = setup({ enforced: false });
    const result = await kit.invoke({ host_id: 'codex-cli' });

    expect(calls).toEqual([
      'grant:codex-cli',
      'set:mcp_enabled=true',
      'writer:codex-cli',
    ]);
    expect(result).toEqual({
      success: true,
      data: {
        consent: { status: 'granted', outcome: 'created' },
        access: { status: 'turned_on' },
        registration: REGISTRATION,
      },
    });
    // The switch write is audited and notifies the ledger …
    expect(mockLogEvent).toHaveBeenCalledWith(
      'consent_change',
      expect.any(String),
      expect.objectContaining({
        metadata_json: JSON.stringify({
          key: 'mcp_enabled',
          previous: false,
          next: true,
        }),
      })
    );
    expect(mockNotifyMcpEnabledChanged).toHaveBeenCalledTimes(1);
    // … and never creates the legacy-unnamed grant.
    expect(kit.enableLegacyOnAgentAccess).not.toHaveBeenCalled();
    expect(mockRestoreHost).toHaveBeenCalledWith('codex-cli');
    expect(mockRegisterAssistant).toHaveBeenCalledWith('codex-cli', ENV);
  });

  it('switch already on: no settings write, no audit', async () => {
    const kit = setup({ enforced: true });
    const result = await kit.invoke({ host_id: 'claude-desktop' });
    expect(calls).toEqual(['grant:claude-desktop', 'writer:claude-desktop']);
    expect(kit.setSetting).not.toHaveBeenCalled();
    expect(mockLogEvent).not.toHaveBeenCalled();
    expect(result.data.access).toEqual({ status: 'already_on' });
  });

  it('the enforced value decides: { value: true } is on, the string "true" is off', async () => {
    const on = setup({ enforced: { value: true } });
    await on.invoke({ host_id: 'claude-desktop' });
    expect(on.setSetting).not.toHaveBeenCalled();

    const off = setup({ enforced: 'true' });
    const result = await off.invoke({ host_id: 'claude-desktop' });
    expect(off.setSetting).toHaveBeenCalledWith({
      key: 'mcp_enabled',
      value: true,
    });
    expect(result.data.access).toEqual({ status: 'turned_on' });
  });

  it('a kept grant restores no sessions and still runs the writer', async () => {
    const kit = setup({
      connect: { success: true, data: 'kept' },
      enforced: true,
    });
    const result = await kit.invoke({ host_id: 'codex-cli' });
    expect(mockRestoreHost).not.toHaveBeenCalled();
    expect(result.data.consent).toEqual({ status: 'granted', outcome: 'kept' });
    expect(calls).toContain('writer:codex-cli');
  });

  it('a renewed grant restores the host sessions', async () => {
    const kit = setup({ connect: { success: true, data: 'renewed' } });
    await kit.invoke({ host_id: 'codex-cli' });
    expect(mockRestoreHost).toHaveBeenCalledWith('codex-cli');
  });

  it.each([
    ['a failed result', { success: false, error: 'disk' }],
    ['a throw', new Error('boom')],
  ])('grant fails (%s): nothing else runs', async (_label, connect) => {
    const kit = setup({ connect });
    const result = await kit.invoke({ host_id: 'codex-cli' });
    expect(calls).toEqual(['grant:codex-cli']);
    expect(result).toEqual({
      success: true,
      data: {
        consent: { status: 'failed' },
        access: { status: 'skipped' },
        registration: null,
      },
    });
    expect(kit.setSetting).not.toHaveBeenCalled();
    expect(mockRegisterAssistant).not.toHaveBeenCalled();
  });

  it('no grant service: a failed consent, nothing else runs', async () => {
    const kit = setup({ grantService: false });
    const result = await kit.invoke({ host_id: 'codex-cli' });
    expect(result.data.consent).toEqual({ status: 'failed' });
    expect(mockRegisterAssistant).not.toHaveBeenCalled();
  });

  it('switch write fails: the writer does not run', async () => {
    const kit = setup({ setResult: { success: false, error: 'locked' } });
    const result = await kit.invoke({ host_id: 'codex-cli' });
    expect(calls).toEqual(['grant:codex-cli', 'set:mcp_enabled=true']);
    expect(result.data).toEqual({
      consent: { status: 'granted', outcome: 'created' },
      access: { status: 'failed' },
      registration: null,
    });
    expect(kit.enableLegacyOnAgentAccess).not.toHaveBeenCalled();
  });

  it('an unreadable switch fails closed: no write, no writer', async () => {
    const kit = setup({ readFails: true });
    const result = await kit.invoke({ host_id: 'claude-desktop' });
    expect(result.data.access).toEqual({ status: 'failed' });
    expect(kit.setSetting).not.toHaveBeenCalled();
    expect(mockRegisterAssistant).not.toHaveBeenCalled();
  });

  it('a writer failure keeps the grant and reports the writer codes', async () => {
    const failed = {
      host_id: 'claude-desktop',
      server: {
        status: 'failed',
        code: 'CONFIG_MALFORMED',
        retryable: true,
        path: '/x/claude_desktop_config.json',
      },
      skills: { status: 'skipped' },
      restart_required: false,
    };
    mockRegisterAssistant.mockResolvedValue(failed);
    const kit = setup({ enforced: true });
    const result = await kit.invoke({ host_id: 'claude-desktop' });
    expect(result.data).toEqual({
      consent: { status: 'granted', outcome: 'created' },
      access: { status: 'already_on' },
      registration: failed,
    });
  });
});

describe('kg:settings:approveAssistant (Story 92.7)', () => {
  it('a pending host with the switch on: granted, no switch write, never the writer', async () => {
    const kit = setup({ enforced: true });
    const result = await kit.approve({ host_id: 'other-assistant' });
    expect(calls).toEqual(['grant:other-assistant']);
    expect(result).toEqual({
      success: true,
      data: {
        consent: { status: 'granted', outcome: 'created' },
        access: { status: 'already_on' },
      },
    });
    expect(kit.setSetting).not.toHaveBeenCalled();
    expect(mockRegisterAssistant).not.toHaveBeenCalled();
    expect(kit.resolveEnv).not.toHaveBeenCalled();
    expect(mockRestoreHost).toHaveBeenCalledWith('other-assistant');
  });

  it('the switch off: grant, then the audited switch, no legacy grant, never the writer', async () => {
    const kit = setup({ enforced: false });
    const result = await kit.approve({ host_id: 'codex-cli' });
    expect(calls).toEqual(['grant:codex-cli', 'set:mcp_enabled=true']);
    expect(result.data).toEqual({
      consent: { status: 'granted', outcome: 'created' },
      access: { status: 'turned_on' },
    });
    expect(mockNotifyMcpEnabledChanged).toHaveBeenCalledTimes(1);
    expect(kit.enableLegacyOnAgentAccess).not.toHaveBeenCalled();
    expect(mockRegisterAssistant).not.toHaveBeenCalled();
  });

  it('a kept grant restores no sessions', async () => {
    const kit = setup({
      connect: { success: true, data: 'kept' },
      enforced: true,
    });
    await kit.approve({ host_id: 'cursor' });
    expect(mockRestoreHost).not.toHaveBeenCalled();
  });

  it.each([
    ['a failed result', { success: false, error: 'disk' }],
    ['a throw', new Error('boom')],
  ])('grant fails (%s): access is skipped', async (_label, connect) => {
    const kit = setup({ connect });
    const result = await kit.approve({ host_id: 'other-assistant' });
    expect(calls).toEqual(['grant:other-assistant']);
    expect(result).toEqual({
      success: true,
      data: { consent: { status: 'failed' }, access: { status: 'skipped' } },
    });
    expect(kit.setSetting).not.toHaveBeenCalled();
    expect(mockRegisterAssistant).not.toHaveBeenCalled();
  });

  it('the switch write fails: access failed, the grant stays', async () => {
    const kit = setup({ setResult: { success: false, error: 'locked' } });
    const result = await kit.approve({ host_id: 'claude-desktop' });
    expect(result.data).toEqual({
      consent: { status: 'granted', outcome: 'created' },
      access: { status: 'failed' },
    });
    expect(mockRegisterAssistant).not.toHaveBeenCalled();
  });

  it.each([
    ['revoked (Ignored while the dialog was open)', 'revoked'],
    ['none (the host never called)', 'none'],
    ['an unreadable grant', new Error('io')],
  ])(
    'a host that is not waiting is refused (%s): no grant, no switch',
    async (_label, state) => {
      const kit = setup({ state, enforced: false });
      const result = await kit.approve({ host_id: 'other-assistant' });
      expect(result.data).toEqual({
        consent: { status: 'failed' },
        access: { status: 'skipped' },
      });
      expect(kit.connectHost).not.toHaveBeenCalled();
      expect(kit.setSetting).not.toHaveBeenCalled();
      expect(mockRestoreHost).not.toHaveBeenCalled();
    }
  );

  it('an already enabled host is kept (idempotent retry)', async () => {
    const kit = setup({
      state: 'enabled',
      connect: { success: true, data: 'kept' },
      enforced: true,
    });
    const result = await kit.approve({ host_id: 'other-assistant' });
    expect(result.data).toEqual({
      consent: { status: 'granted', outcome: 'kept' },
      access: { status: 'already_on' },
    });
  });

  it('the schema accepts every closed-set host but legacy-unnamed and chatgpt-desktop', () => {
    for (const hostId of ASSISTANT_HOST_IDS) {
      const parsed = settingsApproveAssistantSchema.safeParse({
        host_id: hostId,
      });
      expect(parsed.success).toBe(
        hostId !== 'legacy-unnamed' && hostId !== 'chatgpt-desktop'
      );
    }
    expect(
      settingsApproveAssistantSchema.safeParse({ host_id: 'vscode' }).success
    ).toBe(false);
    expect(
      settingsApproveAssistantSchema.safeParse({
        host_id: 'cursor',
        extra: true,
      }).success
    ).toBe(false);
  });
});
