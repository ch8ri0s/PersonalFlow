// SPDX-License-Identifier: EUPL-1.2
/**
 * installAgentDispatcher (Story 70.2): builds the pack from the live tree and
 * installs the dispatcher; never throws.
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
import type { ElectronServices } from '../../../../../src/core/composition/types';
import type { AgentLedgerCallHandler } from '../../../../../src/electron/main/agentLedger';
import { readAgentErrorCode } from '../../../../../src/shared/agentSurface/agentSurfaceTypes';
import {
  FULL_CONTEXT,
  fakeGrants,
  fakeSettings,
  memoryKeychain,
  recordingAuditSink,
  stubPack,
} from './dispatcherTestKit';

describe('installAgentDispatcher', () => {
  let audit: ReturnType<typeof recordingAuditSink>;

  beforeEach(() => {
    audit = recordingAuditSink();
    buildPack.mockReset().mockResolvedValue(stubPack(audit.sink));
  });

  it('does nothing before services are ready', async () => {
    const install = vi.fn();
    expect(
      await installAgentDispatcher({ getElectronServices: () => null, install })
    ).toBe(false);
    expect(install).not.toHaveBeenCalled();
    expect(buildPack).not.toHaveBeenCalled();
  });

  it('reads the service manager by default', async () => {
    const install = vi.fn();
    const manager = await import('../../../../../src/electron/serviceManager');
    expect(await installAgentDispatcher({ install })).toBe(false);
    expect(manager.getElectronServices).toHaveBeenCalled();
  });

  it('installs a dispatcher whose gate reads the live settings service', async () => {
    const settings = fakeSettings({ mcp_enabled: false });
    let tree: ElectronServices | null = {
      userSettings: { settingsService: settings.service },
    } as unknown as ElectronServices;
    let installed: AgentLedgerCallHandler | null = null;

    const { keychain, store } = memoryKeychain();
    expect(
      await installAgentDispatcher({
        getElectronServices: () => tree,
        install: (handler) => {
          installed = handler;
        },
        keychain,
      })
    ).toBe(true);
    expect(buildPack).toHaveBeenCalledWith(tree);

    const call = { name: 'crm-summary' };
    expect(readAgentErrorCode(await installed!.call(FULL_CONTEXT, call))).toBe(
      'MCP_DISABLED'
    );
    expect(readAgentErrorCode(await installed!.call(FULL_CONTEXT, call))).toBe(
      'MCP_DISABLED'
    );
    // Same host and reason within 10 s: one row, the repeat coalesced.
    expect(audit.records).toHaveLength(1);
    expect(audit.records[0].meta).toMatchObject({
      action: 'agent_call',
      outcome: 'refused',
      reason: 'MCP_DISABLED',
    });
    // The per-install key was minted in the keychain it was given.
    expect([...store.keys()]).toEqual([
      'personalflow-agent-audit:params-hash-key',
    ]);
    installed!.flush?.();
    await vi.waitFor(() => expect(audit.records).toHaveLength(2));
    expect(audit.records[1].meta.coalesced).toBe(1);

    // Services torn down later: no sink, so the call fails closed before
    // the gate or the tool, and nothing is written.
    tree = null;
    const result = await installed!.call(FULL_CONTEXT, call);
    expect((result as { isError?: boolean }).isError).toBe(true);
    expect(readAgentErrorCode(result)).toBeNull();
    const gateReads = (settings.service.getSetting as ReturnType<typeof vi.fn>)
      .mock.calls.length;
    await installed!.call(FULL_CONTEXT, call);
    expect(settings.service.getSetting).toHaveBeenCalledTimes(gateReads);
    expect(audit.records).toHaveLength(2);
  });

  it("gates on the live tree's per-host grants (Story 71.3)", async () => {
    const settings = fakeSettings({ mcp_enabled: true });
    const grants = fakeGrants();
    grants.states['claude-code'] = 'revoked';
    const tree = {
      userSettings: { settingsService: settings.service },
      privacy: { agentHostGrantService: grants.service },
    } as unknown as ElectronServices;
    let installed: AgentLedgerCallHandler | null = null;
    await installAgentDispatcher({
      getElectronServices: () => tree,
      install: (handler) => {
        installed = handler;
      },
      keychain: memoryKeychain().keychain,
    });
    const result = await installed!.call(FULL_CONTEXT, { name: 'crm-summary' });
    expect(readAgentErrorCode(result)).toBe('CONSENT_REVOKED');
    expect(grants.service.loadState).toHaveBeenCalledWith('claude-code');
  });

  it('installs the grant response filter: a default host gets no email (Story 72.4)', async () => {
    const settings = fakeSettings({ mcp_enabled: true });
    const grants = fakeGrants();
    grants.redaction.redacted_fields = [
      'email',
      'phone',
      'notes',
      'observations',
    ];
    buildPack.mockResolvedValue(
      stubPack(audit.sink, {
        searchService: {
          search: vi.fn(async () => ({
            success: true,
            data: [
              {
                id: '11111111-1111-4111-8111-111111111111',
                type: 'Contact',
                properties: {
                  first_name: 'Alex',
                  emails: [{ address: 'alex@acme.example' }],
                },
              },
            ],
          })),
        },
      } as never)
    );
    const tree = {
      userSettings: { settingsService: settings.service },
      privacy: { agentHostGrantService: grants.service },
    } as unknown as ElectronServices;
    let installed: AgentLedgerCallHandler | null = null;
    await installAgentDispatcher({
      getElectronServices: () => tree,
      install: (handler) => {
        installed = handler;
      },
      keychain: memoryKeychain().keychain,
    });
    const result = await installed!.call(FULL_CONTEXT, {
      name: 'find-contacts',
      arguments: { query: 'Alex' },
    });
    expect(result._meta).toEqual({ via: 'PersonalFLOW' });
    const text = result.content[0].text;
    expect(text).not.toContain('alex@acme.example');
    expect(JSON.parse(text).omitted_fields).toEqual([
      'email',
      'phone',
      'notes',
      'observations',
    ]);
  });

  it('fails closed when the key cannot be stored', async () => {
    const settings = fakeSettings({ mcp_enabled: true });
    const tree = {
      userSettings: { settingsService: settings.service },
    } as unknown as ElectronServices;
    const { keychain, state } = memoryKeychain();
    state.failSave = true;
    let installed: AgentLedgerCallHandler | null = null;
    await installAgentDispatcher({
      getElectronServices: () => tree,
      install: (handler) => {
        installed = handler;
      },
      keychain,
    });
    const result = await installed!.call(FULL_CONTEXT, { name: 'crm-summary' });
    expect((result as { isError?: boolean }).isError).toBe(true);
    expect(readAgentErrorCode(result)).toBeNull();
    expect(audit.records).toHaveLength(0);
  });

  it('leaves the default handler in place when the pack fails to build', async () => {
    buildPack.mockRejectedValue(new Error('broken'));
    const install = vi.fn();
    expect(
      await installAgentDispatcher({
        getElectronServices: () => ({}) as ElectronServices,
        install,
      })
    ).toBe(false);
    expect(install).not.toHaveBeenCalled();
  });
});
