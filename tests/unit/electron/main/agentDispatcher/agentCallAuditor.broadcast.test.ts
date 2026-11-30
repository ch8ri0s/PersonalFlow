// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.6: after the auditor writes a row (a call or a coalesced
 * summary), main tells an open Agent Activity panel, so a refused call shows
 * within a second without polling. A failed write tells nobody; a broadcast
 * failure never fails the call.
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

import type { AgentDispatchContext } from '../../../../../src/electron/main/agentDispatcher/dispatcherSeams';
import { getCatalogEntry } from '../../../../../src/mcp/catalog';
import { agentErrorResult } from '../../../../../src/shared/agentSurface/agentSurfaceTypes';
import { broadcastAgentActivityRecorded } from '../../../../../src/electron/main/agentDispatcher/agentActivityBroadcast';
import { AGENT_ACTIVITY_RECORDED_EVENT } from '../../../../../src/shared/ipcChannelAllowlist';
import {
  FULL_CONTEXT,
  manualScheduler,
  recordingAuditSink,
  testAuditor,
} from './dispatcherTestKit';

const CTX: AgentDispatchContext = {
  ...FULL_CONTEXT,
  at: '2026-11-25T10:00:00.000Z',
};
const ENTRY = getCatalogEntry('add-contact');
const refusal = {
  kind: 'tool' as const,
  entry: ENTRY,
  args: {},
  result: agentErrorResult('TOOL_OFF', 'off'),
  status: 'failed' as const,
};

describe('agent call auditor → Agent Activity broadcast (Story 71.6)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('broadcasts after the row is written, not before', async () => {
    const audit = recordingAuditSink();
    const onRecorded = vi.fn(() => {
      expect(audit.records).toHaveLength(1);
    });
    await testAuditor(audit.sink, { onRecorded }).record(CTX, refusal);
    expect(onRecorded).toHaveBeenCalledTimes(1);
  });

  it('broadcasts after a coalesced summary row too', async () => {
    const audit = recordingAuditSink();
    const onRecorded = vi.fn();
    const scheduler = manualScheduler();
    const auditor = testAuditor(audit.sink, {
      onRecorded,
      schedule: scheduler.schedule,
    });
    await auditor.record(CTX, refusal);
    await auditor.record(CTX, refusal);
    await auditor.record(CTX, refusal);
    expect(onRecorded).toHaveBeenCalledTimes(1);
    await auditor.flush();
    expect(audit.records.at(-1)?.meta).toMatchObject({ coalesced: 2 });
    expect(onRecorded).toHaveBeenCalledTimes(2);
  });

  it('a failed write broadcasts nothing', async () => {
    const audit = recordingAuditSink();
    audit.sink.logEvent.mockResolvedValueOnce({ success: false });
    const onRecorded = vi.fn();
    await testAuditor(audit.sink, { onRecorded }).record(CTX, refusal);
    audit.sink.logEvent.mockRejectedValueOnce(new Error('disk'));
    await testAuditor(audit.sink, { onRecorded }).record(CTX, refusal);
    expect(onRecorded).not.toHaveBeenCalled();
  });

  it('a throwing broadcast never fails the call', async () => {
    const audit = recordingAuditSink();
    const onRecorded = vi.fn(() => {
      throw new Error('renderer gone');
    });
    await expect(
      testAuditor(audit.sink, { onRecorded }).record(CTX, refusal)
    ).resolves.toBeUndefined();
    expect(log.warn).toHaveBeenCalledWith('Agent activity broadcast failed', {
      error: 'Error',
    });
  });

  it('broadcastAgentActivityRecorded sends the app: event to the main window', () => {
    const send = vi.fn();
    mockGetMainWindow.mockReturnValue({
      isDestroyed: () => false,
      webContents: { send },
    });
    broadcastAgentActivityRecorded();
    expect(send).toHaveBeenCalledWith(AGENT_ACTIVITY_RECORDED_EVENT);
    expect(AGENT_ACTIVITY_RECORDED_EVENT.startsWith('app:')).toBe(true);
  });

  it('broadcastAgentActivityRecorded is a no-op without a live window and never throws', () => {
    mockGetMainWindow.mockReturnValue(null);
    expect(() => broadcastAgentActivityRecorded()).not.toThrow();
    mockGetMainWindow.mockReturnValue({
      isDestroyed: () => false,
      webContents: {
        send: () => {
          throw new Error('gone');
        },
      },
    });
    expect(() => broadcastAgentActivityRecorded()).not.toThrow();
  });
});
