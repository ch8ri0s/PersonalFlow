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
  fakeSettings,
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

    expect(
      await installAgentDispatcher({
        getElectronServices: () => tree,
        install: (handler) => {
          installed = handler;
        },
      })
    ).toBe(true);
    expect(buildPack).toHaveBeenCalledWith(tree);

    const call = { name: 'crm-summary' };
    expect(readAgentErrorCode(await installed!.call(FULL_CONTEXT, call))).toBe(
      'MCP_DISABLED'
    );
    // Services torn down later: the gate fails closed.
    tree = null;
    expect(readAgentErrorCode(await installed!.call(FULL_CONTEXT, call))).toBe(
      'MCP_DISABLED'
    );
    expect(audit.records).toHaveLength(2);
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
