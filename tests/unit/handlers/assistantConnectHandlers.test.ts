// SPDX-License-Identifier: EUPL-1.2
/**
 * `kg:settings:connectAssistant` (Story 92.5): grant → switch → writer, in
 * that order, with short-circuits; the switch is written only when the
 * enforced value is off, audited, and never through the legacy grant.
 *
 * `kg:settings:revokeAssistant` (Story 92.8): revoke → live sessions told →
 * removal; a failed revoke touches no file; a retry runs only while revoked.
 *
 * `kg:settings:revealSkillPack`: saves the current Skill Pack to Downloads,
 * shows it, and records the skill as handed over (as a Claude Desktop
 * connect that saved the ZIP does), clearing `skill_outdated`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

const calls: string[] = [];
const mockLogEvent = vi.hoisted(() => vi.fn());
const mockNotifyMcpEnabledChanged = vi.hoisted(() => vi.fn());
const mockRestoreHost = vi.hoisted(() => vi.fn());
const mockRegisterAssistant = vi.hoisted(() => vi.fn());
const mockUnregisterAssistant = vi.hoisted(() => vi.fn());
const mockLedgerRevokeHost = vi.hoisted(() => vi.fn());
const mockShowItemInFolder = vi.hoisted(() => vi.fn());

vi.mock('electron', () => ({
  app: { getPath: vi.fn(() => '/tmp') },
  shell: { showItemInFolder: mockShowItemInFolder },
}));

vi.mock('../../../src/electron/main/agentLedger', () => ({
  notifyMcpEnabledChanged: () => mockNotifyMcpEnabledChanged(),
  restoreHost: (hostId: string) => mockRestoreHost(hostId),
  revokeHost: (hostId: string) => mockLedgerRevokeHost(hostId),
}));
vi.mock('../../../src/electron/handlers/migrated/privacyHandlers', () => ({
  getSharedAuditLogService: () => () => ({
    logEvent: (...args: unknown[]) => mockLogEvent(...args),
  }),
}));
vi.mock('../../../src/electron/mcp/hostConfig/registerAssistant', () => ({
  registerAssistant: mockRegisterAssistant,
}));
vi.mock('../../../src/electron/mcp/hostConfig/unregisterAssistant', () => ({
  unregisterAssistant: mockUnregisterAssistant,
}));

import { logger } from '../../../src/utils/logger';
import { registerAssistantConnectHandlers } from '../../../src/electron/handlers/migrated/assistantConnectHandlers';
import {
  settingsApproveAssistantSchema,
  settingsRevokeAssistantSchema,
  settingsGetAssistantRepairsSchema,
} from '../../../src/electron/validation/settingsSchemas';
import { ASSISTANT_HOST_IDS } from '../../../src/shared/agentSurface/agentSurfaceTypes';
import { runForHost } from '../../../src/electron/mcp/hostConfig/hostWriteQueue';
import {
  listAssistantRepairOutcomes,
  resetAssistantRepairStore,
  setAssistantRepairOutcome,
  setSkillOutdated,
} from '../../../src/electron/mcp/hostConfig/assistantRepairStore';
import { currentSkillFingerprint } from '../../../src/electron/mcp/hostConfig/assistantSkills';
import { SKILL_MD } from '../../../src/mcp/skill/skillContent';
import {
  renderSkillPackFiles,
  renderSkillPackZip,
} from '../../../src/mcp/skill/skillPack';

const CHANNEL = 'kg:settings:connectAssistant';
const APPROVE_CHANNEL = 'kg:settings:approveAssistant';
const REVOKE_CHANNEL = 'kg:settings:revokeAssistant';
const REPAIRS_CHANNEL = 'kg:settings:getAssistantRepairs';
const REVEAL_CHANNEL = 'kg:settings:revealSkillPack';

const ENV = {
  platform: 'darwin' as const,
  homeDir: '/tmp/h',
  appDataDir: '/tmp/a',
  downloadsDir: '/tmp/d',
};

const REMOVAL = {
  host_id: 'codex-cli',
  server: {
    status: 'removed',
    path: '/tmp/h/.codex/config.toml',
    backup_path: null,
  },
  skills: { status: 'removed', path: '/tmp/h/.agents/skills' },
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
    /** `revokeHost`'s answer (default success; an Error throws). */
    revoke?: unknown;
  } = {}
) {
  const revokeHost = vi.fn(async (hostId: string) => {
    calls.push(`revoke:${hostId}`);
    if (options.revoke instanceof Error) throw options.revoke;
    return options.revoke ?? { success: true, data: { host_id: hostId } };
  });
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
        : { connectHost, enableLegacyOnAgentAccess, loadState, revokeHost },
  };
  const resolveEnv = vi.fn(() => ENV);
  const { factory, registeredHandlers } = makeMockFactory();
  registerAssistantConnectHandlers(factory, services as never, resolveEnv);
  const invoke = (params: unknown) =>
    registeredHandlers.get(CHANNEL)!.handler(params);
  const approve = (params: unknown) =>
    registeredHandlers.get(APPROVE_CHANNEL)!.handler(params);
  const revoke = (params: unknown) =>
    registeredHandlers.get(REVOKE_CHANNEL)!.handler(params);
  const repairs = (params?: unknown) =>
    registeredHandlers.get(REPAIRS_CHANNEL)!.handler(params);
  return {
    factory,
    invoke,
    approve,
    revoke,
    repairs,
    revokeHost,
    connectHost,
    enableLegacyOnAgentAccess,
    setSetting,
    resolveEnv,
  };
}

beforeEach(() => {
  calls.length = 0;
  resetAssistantRepairStore();
  mockLogEvent.mockReset();
  mockLogEvent.mockResolvedValue({ success: true, data: { id: 'audit-1' } });
  mockNotifyMcpEnabledChanged.mockReset();
  mockNotifyMcpEnabledChanged.mockResolvedValue({ state: 'listening' });
  mockRestoreHost.mockReset();
  mockLedgerRevokeHost.mockReset();
  mockLedgerRevokeHost.mockImplementation((hostId: string) => {
    calls.push(`notify:${hostId}`);
    return 1;
  });
  mockUnregisterAssistant.mockReset();
  mockUnregisterAssistant.mockImplementation(async (hostId: string) => {
    calls.push(`remove:${hostId}`);
    return { ...REMOVAL, host_id: hostId };
  });
  mockRegisterAssistant.mockReset();
  mockRegisterAssistant.mockImplementation(async (hostId: string) => {
    calls.push(`writer:${hostId}`);
    return REGISTRATION;
  });
});

describe('registerAssistantConnectHandlers', () => {
  it('registers exactly connectAssistant, approveAssistant, revokeAssistant, revealSkillPack and getAssistantRepairs', () => {
    const { factory } = setup();
    expectRegisteredChannels(factory, [
      CHANNEL,
      APPROVE_CHANNEL,
      REVOKE_CHANNEL,
      REVEAL_CHANNEL,
      REPAIRS_CHANNEL,
    ]);
  });

  describe('revealSkillPack', () => {
    async function revealIn(downloadsDir: string, services: object = {}) {
      const { factory, registeredHandlers } = makeMockFactory();
      registerAssistantConnectHandlers(factory, services as never, () => ({
        ...ENV,
        downloadsDir,
      }));
      return registeredHandlers.get(REVEAL_CHANNEL)!.handler({});
    }

    beforeEach(() => mockShowItemInFolder.mockReset());

    it('saves the current Skill Pack over an older ZIP, shows it, and records it as handed over', async () => {
      const dir = await mkdtemp(join(tmpdir(), 'pf-reveal-'));
      const zip = join(dir, 'use-personalflow.zip');
      const setSetting = vi.fn(async () => ({ success: true }));
      setSkillOutdated('claude-desktop', true);
      try {
        await writeFile(zip, 'an older zip');
        expect(
          await revealIn(dir, { kgSettingsService: { setSetting } })
        ).toEqual({ success: true, data: true });
        expect(await readFile(zip)).toEqual(
          renderSkillPackZip(renderSkillPackFiles(SKILL_MD))
        );
        expect(mockShowItemInFolder).toHaveBeenCalledWith(zip);
        expect(setSetting).toHaveBeenCalledWith(
          expect.objectContaining({
            key: 'assistant_skill_delivered.claude-desktop',
            value: currentSkillFingerprint(),
          })
        );
        expect(listAssistantRepairOutcomes()).toEqual([]);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });

    it('saves the ZIP again when it was moved away', async () => {
      const dir = await mkdtemp(join(tmpdir(), 'pf-reveal-'));
      try {
        expect(await revealIn(dir)).toEqual({ success: true, data: true });
        expect(mockShowItemInFolder).toHaveBeenCalledWith(
          join(dir, 'use-personalflow.zip')
        );
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });

    it('a ZIP path it may not write answers the writer code, opens and records nothing', async () => {
      const dir = await mkdtemp(join(tmpdir(), 'pf-reveal-'));
      const setSetting = vi.fn(async () => ({ success: true }));
      setSkillOutdated('claude-desktop', true);
      try {
        await writeFile(join(dir, 'elsewhere.zip'), 'x');
        await symlink(
          join(dir, 'elsewhere.zip'),
          join(dir, 'use-personalflow.zip')
        );
        expect(
          await revealIn(dir, { kgSettingsService: { setSetting } })
        ).toMatchObject({ success: false, code: 'CONFIG_SYMLINK' });
        expect(mockShowItemInFolder).not.toHaveBeenCalled();
        expect(setSetting).not.toHaveBeenCalled();
        expect(listAssistantRepairOutcomes()).toEqual([
          { host_id: 'claude-desktop', status: 'skill_outdated' },
        ]);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });
  });

  it('a Claude Desktop connect that saved the ZIP records the skill as handed over', async () => {
    mockRegisterAssistant.mockImplementation(async (hostId: string) => {
      calls.push(`writer:${hostId}`);
      return {
        host_id: hostId,
        server: { status: 'registered', path: '/tmp/a/claude.json' },
        skills: {
          status: 'one_step_left',
          path: '/tmp/d/use-personalflow.zip',
        },
        restart_required: true,
      };
    });
    setSkillOutdated('claude-desktop', true);
    const kit = setup({ enforced: true });
    await kit.invoke({ host_id: 'claude-desktop' });
    expect(calls).toEqual([
      'grant:claude-desktop',
      'writer:claude-desktop',
      `set:assistant_skill_delivered.claude-desktop=${currentSkillFingerprint()}`,
    ]);
    expect(listAssistantRepairOutcomes()).toEqual([]);
  });

  it('a connect whose skills step did not save the ZIP records nothing', async () => {
    const kit = setup({ enforced: true });
    await kit.invoke({ host_id: 'codex-cli' });
    expect(calls).toEqual(['grant:codex-cli', 'writer:codex-cli']);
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

describe('kg:settings:revokeAssistant (Story 92.8)', () => {
  const warnings = () =>
    vi.mocked(logger.warn).mock.calls.map(([message]) => message);

  beforeEach(() => {
    vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
  });

  it('a clean removal logs no warning', async () => {
    const kit = setup({ state: 'enabled' });
    await kit.revoke({ host_id: 'codex-cli' });
    expect(warnings()).toEqual([]);
  });

  it('a failed removal is logged at warn with codes, never paths', async () => {
    mockUnregisterAssistant.mockImplementationOnce(async () => ({
      host_id: 'codex-cli',
      server: {
        status: 'failed',
        code: 'CONFIG_MALFORMED',
        retryable: true,
        path: '/tmp/h/.codex/config.toml',
      },
      skills: { status: 'removed', path: '/tmp/h/.agents/skills' },
    }));
    const kit = setup({ state: 'enabled' });
    await kit.revoke({ host_id: 'codex-cli' });
    expect(logger.warn).toHaveBeenCalledWith(
      'Assistant entry not fully removed',
      { host_id: 'codex-cli', server: 'CONFIG_MALFORMED', skills: 'removed' }
    );
  });

  it('a failed skills step alone is logged too', async () => {
    mockUnregisterAssistant.mockImplementationOnce(async () => ({
      host_id: 'codex-cli',
      server: { status: 'absent', path: '/tmp/h/.codex/config.toml' },
      skills: {
        status: 'failed',
        code: 'CONFIG_SYMLINK',
        retryable: true,
        path: '/tmp/h/.agents/skills',
      },
    }));
    const kit = setup({ state: 'enabled' });
    await kit.revoke({ host_id: 'codex-cli' });
    expect(logger.warn).toHaveBeenCalledWith(
      'Assistant entry not fully removed',
      { host_id: 'codex-cli', server: 'absent', skills: 'CONFIG_SYMLINK' }
    );
  });

  it('a failed revoke is logged at warn', async () => {
    const kit = setup({
      state: 'enabled',
      revoke: { success: false, error: 'disk' },
    });
    await kit.revoke({ host_id: 'codex-cli' });
    expect(warnings()).toEqual(['Assistant grant not revoked']);
  });

  it('a removal that throws after the revoke is a retryable leftover', async () => {
    mockUnregisterAssistant.mockRejectedValueOnce(new Error('/home/u: boom'));
    const kit = setup({ state: 'enabled' });
    const result = await kit.revoke({ host_id: 'codex-cli' });
    expect(result).toEqual({
      success: true,
      data: {
        consent: { status: 'revoked', outcome: 'revoked' },
        removal: {
          host_id: 'codex-cli',
          server: {
            status: 'failed',
            code: 'WRITE_FAILED',
            retryable: true,
            path: null,
          },
          skills: { status: 'skipped' },
        },
      },
    });
    expect(logger.warn).toHaveBeenCalledWith('Assistant entry removal threw', {
      host_id: 'codex-cli',
      error: 'Error',
    });
  });

  it('a retry without a grant service is refused', async () => {
    const kit = setup({ grantService: false });
    const result = await kit.revoke({
      host_id: 'codex-cli',
      retry_removal: true,
    });
    expect(result.data).toEqual({
      consent: { status: 'failed' },
      removal: null,
    });
    expect(mockUnregisterAssistant).not.toHaveBeenCalled();
  });

  it('revokes first, tells live sessions, then removes the entry', async () => {
    const kit = setup({ state: 'enabled' });
    const result = await kit.revoke({ host_id: 'codex-cli' });
    expect(calls).toEqual([
      'revoke:codex-cli',
      'notify:codex-cli',
      'remove:codex-cli',
    ]);
    expect(mockUnregisterAssistant).toHaveBeenCalledWith('codex-cli', ENV);
    expect(result).toEqual({
      success: true,
      data: {
        consent: { status: 'revoked', outcome: 'revoked' },
        removal: REMOVAL,
      },
    });
  });

  it('the removal starts only after the revoke resolved', async () => {
    let resolveRevoke: (value: unknown) => void = () => undefined;
    const kit = setup({ state: 'enabled' });
    kit.revokeHost.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRevoke = resolve;
        })
    );
    const pending = kit.revoke({ host_id: 'claude-desktop' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mockUnregisterAssistant).not.toHaveBeenCalled();
    expect(kit.resolveEnv).not.toHaveBeenCalled();
    resolveRevoke({ success: true, data: {} });
    await pending;
    expect(mockUnregisterAssistant).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a failed result', { success: false, error: 'disk' }],
    ['a throw', new Error('boom')],
  ])('a failed revoke (%s) touches no file', async (_label, revoke) => {
    const kit = setup({ state: 'enabled', revoke });
    const result = await kit.revoke({ host_id: 'codex-cli' });
    expect(result).toEqual({
      success: true,
      data: { consent: { status: 'failed' }, removal: null },
    });
    expect(mockUnregisterAssistant).not.toHaveBeenCalled();
    expect(kit.resolveEnv).not.toHaveBeenCalled();
    expect(mockLedgerRevokeHost).not.toHaveBeenCalled();
  });

  it('no grant service: failed, no file touched', async () => {
    const kit = setup({ grantService: false });
    const result = await kit.revoke({ host_id: 'codex-cli' });
    expect(result.data).toEqual({
      consent: { status: 'failed' },
      removal: null,
    });
    expect(mockUnregisterAssistant).not.toHaveBeenCalled();
  });

  it('an already revoked host is not written again; the removal still runs', async () => {
    const kit = setup({ state: 'revoked' });
    const result = await kit.revoke({ host_id: 'claude-desktop' });
    expect(kit.revokeHost).not.toHaveBeenCalled();
    expect(mockLedgerRevokeHost).not.toHaveBeenCalled();
    expect(calls).toEqual(['remove:claude-desktop']);
    expect(result.data).toMatchObject({
      consent: { status: 'revoked', outcome: 'already' },
    });
  });

  it('an unreadable state still revokes (the safe direction)', async () => {
    const kit = setup({ state: new Error('io') });
    await kit.revoke({ host_id: 'codex-cli' });
    expect(calls).toEqual([
      'revoke:codex-cli',
      'notify:codex-cli',
      'remove:codex-cli',
    ]);
  });

  it('a ledger notify failure never fails the revoke', async () => {
    mockLedgerRevokeHost.mockImplementation(() => {
      throw new Error('ledger down');
    });
    const kit = setup({ state: 'enabled' });
    const result = await kit.revoke({ host_id: 'codex-cli' });
    expect(result.data).toMatchObject({
      consent: { status: 'revoked', outcome: 'revoked' },
    });
    expect(mockUnregisterAssistant).toHaveBeenCalledTimes(1);
  });

  it('retry_removal on a revoked host skips the revoke and repeats the removal', async () => {
    const kit = setup({ state: 'revoked' });
    const result = await kit.revoke({
      host_id: 'codex-cli',
      retry_removal: true,
    });
    expect(kit.revokeHost).not.toHaveBeenCalled();
    expect(calls).toEqual(['remove:codex-cli']);
    expect(result.data).toMatchObject({
      consent: { status: 'revoked', outcome: 'already' },
      removal: REMOVAL,
    });
  });

  it.each([
    ['enabled (re-enabled meanwhile)', 'enabled'],
    ['pending', 'pending'],
    ['none', 'none'],
    ['an unreadable grant', new Error('io')],
  ])('retry_removal is refused when the host is %s', async (_label, state) => {
    const kit = setup({ state });
    const result = await kit.revoke({
      host_id: 'codex-cli',
      retry_removal: true,
    });
    expect(result.data).toEqual({
      consent: { status: 'failed' },
      removal: null,
    });
    expect(kit.revokeHost).not.toHaveBeenCalled();
    expect(mockUnregisterAssistant).not.toHaveBeenCalled();
    expect(kit.resolveEnv).not.toHaveBeenCalled();
  });

  it('a host without a row: revoked, then the removal says manual', async () => {
    mockUnregisterAssistant.mockImplementationOnce(async (hostId: string) => ({
      host_id: hostId,
      server: { status: 'manual', reason: 'no_row', path: null },
      skills: { status: 'skipped' },
    }));
    const kit = setup({ state: 'enabled' });
    const result = await kit.revoke({ host_id: 'other-assistant' });
    expect(result.data).toEqual({
      consent: { status: 'revoked', outcome: 'revoked' },
      removal: {
        host_id: 'other-assistant',
        server: { status: 'manual', reason: 'no_row', path: null },
        skills: { status: 'skipped' },
      },
    });
  });

  it('revoking one host touches only that host', async () => {
    const kit = setup({ state: 'enabled' });
    await kit.revoke({ host_id: 'claude-desktop' });
    expect(kit.revokeHost.mock.calls).toEqual([['claude-desktop']]);
    expect(mockUnregisterAssistant.mock.calls.map(([id]) => id)).toEqual([
      'claude-desktop',
    ]);
    expect(kit.connectHost).not.toHaveBeenCalled();
  });

  it('a failed removal keeps the grant revoked and is reported', async () => {
    const failed = {
      host_id: 'codex-cli',
      server: {
        status: 'failed',
        code: 'CONFIG_READ_ONLY',
        retryable: true,
        path: '/tmp/h/.codex/config.toml',
      },
      skills: { status: 'removed', path: '/tmp/h/.agents/skills' },
    };
    mockUnregisterAssistant.mockImplementationOnce(async () => failed);
    const kit = setup({ state: 'enabled' });
    const result = await kit.revoke({ host_id: 'codex-cli' });
    expect(result.data).toEqual({
      consent: { status: 'revoked', outcome: 'revoked' },
      removal: failed,
    });
  });

  it('the schema takes any closed-set host and an optional retry flag', () => {
    for (const hostId of ASSISTANT_HOST_IDS) {
      expect(
        settingsRevokeAssistantSchema.safeParse({ host_id: hostId }).success
      ).toBe(true);
    }
    expect(
      settingsRevokeAssistantSchema.safeParse({
        host_id: 'codex-cli',
        retry_removal: true,
      }).success
    ).toBe(true);
    expect(
      settingsRevokeAssistantSchema.safeParse({ host_id: 'vscode' }).success
    ).toBe(false);
    expect(
      settingsRevokeAssistantSchema.safeParse({
        host_id: 'cursor',
        extra: 1,
      }).success
    ).toBe(false);
  });
});

describe('write chain and repair outcomes (Story 92.9)', () => {
  const FAILED_REMOVAL = {
    host_id: 'codex-cli',
    server: {
      status: 'failed',
      code: 'CONFIG_READ_ONLY',
      retryable: true,
      path: '/tmp/h/.codex/config.toml',
    },
    skills: { status: 'absent', path: '/tmp/h/.agents/skills' },
  };

  function hold(hostId: string) {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    const done = runForHost(hostId, () => held);
    return { release, done };
  }

  it('a revoke waits for an earlier step on the same host (the launch repair)', async () => {
    const kit = setup({ state: 'enabled' });
    const step = hold('codex-cli');
    const revoking = kit.revoke({ host_id: 'codex-cli' });
    await new Promise((r) => setTimeout(r, 0));
    expect(kit.revokeHost).not.toHaveBeenCalled();
    step.release();
    await step.done;
    await revoking;
    expect(calls).toEqual([
      'revoke:codex-cli',
      'notify:codex-cli',
      'remove:codex-cli',
    ]);
  });

  it('a connect waits for an earlier step on the same host, not on another host', async () => {
    const kit = setup({ enforced: true });
    const other = hold('claude-desktop');
    await kit.invoke({ host_id: 'codex-cli' });
    expect(calls).toEqual(['grant:codex-cli', 'writer:codex-cli']);
    const same = hold('codex-cli');
    const connecting = kit.invoke({ host_id: 'codex-cli' });
    await new Promise((r) => setTimeout(r, 0));
    expect(kit.connectHost).toHaveBeenCalledTimes(1);
    same.release();
    other.release();
    await connecting;
    expect(kit.connectHost).toHaveBeenCalledTimes(2);
  });

  it('a revoke whose removal failed stores the leftover; the read channel returns it', async () => {
    mockUnregisterAssistant.mockImplementationOnce(async () => FAILED_REMOVAL);
    const kit = setup({ state: 'enabled' });
    await kit.revoke({ host_id: 'codex-cli' });
    expect(await kit.repairs()).toEqual({
      success: true,
      data: [
        {
          host_id: 'codex-cli',
          status: 'removal_failed',
          removal: FAILED_REMOVAL,
        },
      ],
    });
  });

  it('a clean retry clears the leftover; a failed revoke leaves the outcome as it was', async () => {
    setAssistantRepairOutcome({
      host_id: 'codex-cli',
      status: 'removal_failed',
      removal: FAILED_REMOVAL as never,
    });
    const refused = setup({ state: 'enabled' });
    await refused.revoke({ host_id: 'codex-cli', retry_removal: true });
    expect(listAssistantRepairOutcomes()).toHaveLength(1);

    const kit = setup({ state: 'revoked' });
    await kit.revoke({ host_id: 'codex-cli', retry_removal: true });
    expect(listAssistantRepairOutcomes()).toEqual([]);
  });

  it('a granted connect clears the host outcome; a failed grant keeps it', async () => {
    setAssistantRepairOutcome({ host_id: 'codex-cli', status: 'repaired' });
    await setup({ connect: { success: false, error: 'db' } }).invoke({
      host_id: 'codex-cli',
    });
    expect(listAssistantRepairOutcomes()).toHaveLength(1);
    await setup({ enforced: true }).invoke({ host_id: 'codex-cli' });
    expect(listAssistantRepairOutcomes()).toEqual([]);
  });

  it('the read channel takes no params and answers an empty list by default', async () => {
    const kit = setup();
    expect(await kit.repairs()).toEqual({ success: true, data: [] });
    expect(settingsGetAssistantRepairsSchema.safeParse({}).success).toBe(true);
    expect(settingsGetAssistantRepairsSchema.safeParse({ x: 1 }).success).toBe(
      false
    );
  });
});
