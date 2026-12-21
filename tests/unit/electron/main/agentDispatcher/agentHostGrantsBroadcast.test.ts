// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 92.7: every committed grant change (`AgentHostGrantService.notify`)
 * tells the renderer, so an open copyable setup and the Settings host matrix
 * re-read the grants live. Fire and forget; a re-install replaces the
 * earlier subscription.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const log = vi.hoisted(() => ({
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
}));
vi.mock('../../../../../src/utils/logger', () => ({ logger: log }));

const { mockGetMainWindow } = vi.hoisted(() => ({
  mockGetMainWindow: vi.fn(),
}));
vi.mock('../../../../../src/electron/windowManager', () => ({
  getMainWindow: () => mockGetMainWindow(),
}));

const buildPack = vi.hoisted(() => vi.fn());
vi.mock(
  '../../../../../src/core/composition/agentSurface/buildAgentSurfaceServices',
  () => ({ buildAgentSurfaceServices: buildPack })
);
vi.mock('../../../../../src/electron/serviceManager', () => ({
  getElectronServices: vi.fn(() => null),
}));

import { broadcastAgentHostGrantsChanged } from '../../../../../src/electron/main/agentDispatcher/agentHostGrantsBroadcast';
import { installAgentDispatcher } from '../../../../../src/electron/main/agentDispatcher/installAgentDispatcher';
import {
  AGENT_HOST_GRANTS_CHANGED_EVENT,
  IPC_EVENT_CHANNELS,
} from '../../../../../src/shared/ipcChannelAllowlist';
import { AgentHostGrantService } from '../../../../../src/services/kg/privacy/AgentHostGrantService';
import type { ElectronServices } from '../../../../../src/core/composition/types';
import {
  fakeGrants,
  fakeSettings,
  memoryKeychain,
  recordingAuditSink,
  stubPack,
} from './dispatcherTestKit';

function treeWith(grantService: unknown): ElectronServices {
  return {
    userSettings: {
      settingsService: fakeSettings({ mcp_enabled: true }).service,
    },
    privacy: { agentHostGrantService: grantService },
  } as unknown as ElectronServices;
}

async function install(tree: ElectronServices, onChanged: () => void) {
  return installAgentDispatcher({
    getElectronServices: () => tree,
    install: vi.fn(),
    keychain: memoryKeychain().keychain,
    onAgentHostGrantsChanged: onChanged,
  });
}

describe('broadcastAgentHostGrantsChanged', () => {
  beforeEach(() => {
    mockGetMainWindow.mockReset();
    log.warn.mockClear();
  });

  it('sends the app: event, with no payload, to the main window', () => {
    const send = vi.fn();
    mockGetMainWindow.mockReturnValue({
      isDestroyed: () => false,
      webContents: { send },
    });
    broadcastAgentHostGrantsChanged();
    expect(send).toHaveBeenCalledWith(AGENT_HOST_GRANTS_CHANGED_EVENT);
    expect(send.mock.calls[0]).toHaveLength(1);
    expect(AGENT_HOST_GRANTS_CHANGED_EVENT).toBe(
      'app:agent-host-grants-changed'
    );
    expect(IPC_EVENT_CHANNELS).toContain(AGENT_HOST_GRANTS_CHANGED_EVENT);
  });

  it('is a no-op without a live window and never throws', () => {
    mockGetMainWindow.mockReturnValue(null);
    expect(() => broadcastAgentHostGrantsChanged()).not.toThrow();
    mockGetMainWindow.mockReturnValue({ isDestroyed: () => true });
    expect(() => broadcastAgentHostGrantsChanged()).not.toThrow();
    mockGetMainWindow.mockReturnValue({
      isDestroyed: () => false,
      webContents: {
        send: () => {
          throw new Error('gone');
        },
      },
    });
    expect(() => broadcastAgentHostGrantsChanged()).not.toThrow();
    expect(log.warn).toHaveBeenCalledWith(
      'Agent host grants broadcast failed',
      {
        error: 'Error',
      }
    );
  });
});

describe('installAgentDispatcher grant-change subscription', () => {
  beforeEach(() => {
    buildPack
      .mockReset()
      .mockResolvedValue(stubPack(recordingAuditSink().sink));
  });

  it('a notify from the real grant service sends the event once', async () => {
    const service = new AgentHostGrantService({
      repository: {},
      consentService: {},
      auditLogService: null,
      tools: [],
    } as never);
    const onChanged = vi.fn();
    await install(treeWith(service), onChanged);
    (service as unknown as { notify: (host: string) => void }).notify(
      'other-assistant'
    );
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('a first call (ensurePendingGrant) tells the renderer', async () => {
    const grants = fakeGrants();
    const onChanged = vi.fn();
    await install(treeWith(grants.service), onChanged);
    await grants.service.ensurePendingGrant('other-assistant');
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('a re-install replaces the earlier subscription', async () => {
    const grants = fakeGrants();
    const first = vi.fn();
    const second = vi.fn();
    await install(treeWith(grants.service), first);
    await install(treeWith(grants.service), second);
    expect(grants.listenerCount()).toBe(1);
    grants.change('cursor');
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('a throwing broadcast is logged, never thrown into the writer', async () => {
    const grants = fakeGrants();
    await install(treeWith(grants.service), () => {
      throw new Error('renderer gone');
    });
    expect(() => grants.change('cursor')).not.toThrow();
    expect(log.warn).toHaveBeenCalledWith(
      'Agent host grants broadcast failed',
      {
        error: 'Error',
      }
    );
  });

  it('no grant service: nothing to subscribe, the install still succeeds', async () => {
    expect(await install(treeWith(undefined), vi.fn())).toBe(true);
  });
});
