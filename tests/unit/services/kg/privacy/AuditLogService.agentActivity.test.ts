// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.6 — AuditLogService's Agent Activity readers: entries carry tuple
 * fields only (no params_hash, profile or description), malformed rows are
 * dropped, the counter reads succeeded calls per tool.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { AuditLogService } from '../../../../../src/services/kg/privacy/AuditLogService';
import type { AgentActivityReader } from '../../../../../src/services/kg/privacy/agentActivityEntries';
import { AGENT_CALL_ACTION } from '../../../../../src/shared/agentSurface/agentCallAudit';

function meta(extra: Record<string, unknown>): string {
  return JSON.stringify({
    action: AGENT_CALL_ACTION,
    at: '2026-11-25T10:00:00.000Z',
    host_id: 'cursor',
    session_id: 's-1',
    profile: 'full',
    tool: 'find-contacts',
    outcome: 'succeeded',
    reason: null,
    entity_ids_returned: ['e-1'],
    params_hash: 'deadbeef',
    ...extra,
  });
}

function service(reader?: Partial<AgentActivityReader>) {
  return new AuditLogService({} as never, {} as never, reader as never);
}

describe('AuditLogService agent activity (Story 71.6)', () => {
  it('maps rows to entries, forwarding filters and paging', async () => {
    const listAgentCalls = vi.fn().mockReturnValue({
      rows: [
        { id: 'a-2', timestamp: 't2', metadata_json: meta({}) },
        {
          id: 'a-1',
          timestamp: 't1',
          metadata_json: meta({
            session_id: null,
            tool: null,
            outcome: 'refused',
            reason: 'RATE_LIMITED',
            entity_ids_returned: [],
            params_hash: null,
            coalesced: 7,
          }),
        },
        { id: 'a-0', timestamp: 't0', metadata_json: '{bad' },
      ],
      total: 3,
    });
    const result = await service({ listAgentCalls }).getAgentActivity(
      { host_id: 'cursor', outcome: 'refused' },
      { limit: 10, offset: 20 }
    );
    expect(listAgentCalls).toHaveBeenCalledWith({
      host_id: 'cursor',
      outcome: 'refused',
      limit: 10,
      offset: 20,
    });
    expect(result.success).toBe(true);
    expect(result.data?.total).toBe(3);
    expect(result.data?.entries).toEqual([
      {
        id: 'a-2',
        at: '2026-11-25T10:00:00.000Z',
        host_id: 'cursor',
        session_id: 's-1',
        tool: 'find-contacts',
        outcome: 'succeeded',
        reason: null,
        entity_ids_returned: ['e-1'],
        coalesced: null,
      },
      expect.objectContaining({
        id: 'a-1',
        coalesced: 7,
        reason: 'RATE_LIMITED',
      }),
    ]);
    const serialized = JSON.stringify(result.data);
    expect(serialized).not.toContain('deadbeef');
    expect(serialized).not.toContain('params_hash');
    expect(serialized).not.toContain('profile');
  });

  it('defaults to 50 per page from offset 0', async () => {
    const listAgentCalls = vi.fn().mockReturnValue({ rows: [], total: 0 });
    const result = await service({ listAgentCalls }).getAgentActivity();
    expect(listAgentCalls).toHaveBeenCalledWith({
      host_id: undefined,
      outcome: undefined,
      limit: 50,
      offset: 0,
    });
    expect(result.data).toEqual({
      entries: [],
      total: 0,
      limit: 50,
      offset: 0,
    });
  });

  it('counts succeeded calls per tool', async () => {
    const countSucceededCallsByTool = vi
      .fn()
      .mockReturnValue([{ tool: 'find-contacts', count: 5 }]);
    const result = await service({
      countSucceededCallsByTool,
    }).countSucceededAgentCalls('2026-11-18T00:00:00.000Z');
    expect(countSucceededCallsByTool).toHaveBeenCalledWith(
      '2026-11-18T00:00:00.000Z'
    );
    expect(result.data).toEqual([{ tool: 'find-contacts', count: 5 }]);
  });

  it('fails without a reader (headless) instead of answering empty', async () => {
    const list = await service().getAgentActivity();
    expect(list.success).toBe(false);
    const count = await service().countSucceededAgentCalls('x');
    expect(count.success).toBe(false);
  });

  it('a reader that throws fails the result', async () => {
    const result = await service({
      listAgentCalls: () => {
        throw new Error('db gone');
      },
    }).getAgentActivity();
    expect(result.success).toBe(false);
  });
});
