// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.5 — the dispatcher's scope step: after the gate, the call's
 * agent read scope is built and every declared id argument is checked
 * against it before the tool runs.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createAgentDispatcher,
  HANDLER_FAILED_MESSAGE,
  type AgentHandlerFactory,
} from '../../../../../src/electron/main/agentDispatcher/agentDispatcher';
import type { AgentCallGate } from '../../../../../src/electron/main/agentDispatcher/dispatcherSeams';
import { isAgentReadScope } from '../../../../../src/types/kg/agentReadScope';
import {
  FULL_CONTEXT,
  manualScheduler,
  marked,
  recordingAuditSink,
  stubPack,
  testAuditor,
} from './dispatcherTestKit';
import { legacyAgentReads } from '../../../mcp/plugins/legacyAgentReads';

const HIDDEN = 'c-secret';

describe('agent dispatcher scope step (Story 72.5)', () => {
  let audit: ReturnType<typeof recordingAuditSink>;
  let order: string[];
  let handler: ReturnType<typeof vi.fn>;

  const gate: AgentCallGate = {
    check: async () => {
      order.push('gate');
      return null;
    },
  };

  function build(agentReadService: unknown) {
    let clock = 0;
    return createAgentDispatcher({
      services: stubPack(audit.sink, { agentReadService } as never),
      gate,
      createHandler: (() => handler) as unknown as AgentHandlerFactory,
      auditor: testAuditor(audit.sink, {
        now: () => (clock += 20_000),
        schedule: manualScheduler().schedule,
      }),
    });
  }

  function reads(hidden: string[] = [HIDDEN]) {
    const base = legacyAgentReads({}, { hidden }) as unknown as Record<
      string,
      (...args: unknown[]) => unknown
    >;
    return {
      ...base,
      buildScope: () => {
        order.push('scope');
        return base.buildScope();
      },
      filterInScope: async (...args: unknown[]) => {
        order.push('check');
        return base.filterInScope(...args);
      },
    };
  }

  beforeEach(() => {
    audit = recordingAuditSink();
    order = [];
    handler = vi.fn(async (_args: unknown, ctx: { scope: unknown }) => {
      order.push('tool');
      expect(isAgentReadScope(ctx.scope)).toBe(true);
      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify({
              contact: { id: '11111111-1111-4111-8111-111111111111' },
            }),
          },
        ],
      };
    });
  });

  it('runs gate → scope → id check → tool, and hands the tool the scope', async () => {
    const dispatcher = build(reads());
    const result = await dispatcher.call(FULL_CONTEXT, {
      name: 'get-contact',
      arguments: { id: '11111111-1111-4111-8111-111111111111' },
    });
    expect(result.isError).toBeUndefined();
    expect(order).toEqual(['gate', 'scope', 'check', 'tool']);
    expect(audit.records.at(-1)!.meta).toMatchObject({
      outcome: 'succeeded',
      entity_ids_returned: ['11111111-1111-4111-8111-111111111111'],
    });
  });

  it('refuses an out-of-scope id with the not-found text, audited failed / tool_error', async () => {
    const dispatcher = build(reads());
    const result = await dispatcher.call(FULL_CONTEXT, {
      name: 'get-contact',
      arguments: { id: HIDDEN },
    });
    expect(result).toEqual(
      marked({
        content: [
          {
            type: 'text',
            text: `No PersonalFLOW record with id \`${HIDDEN}\` was found.`,
          },
        ],
        isError: true,
      })
    );
    expect(handler).not.toHaveBeenCalled();
    const row = audit.records.at(-1)!;
    expect(row.meta).toMatchObject({
      tool: 'get-contact',
      outcome: 'failed',
      reason: 'tool_error',
      entity_ids_returned: [],
    });
    expect(row.raw).not.toContain(HIDDEN);
  });

  it('fails closed when the scope cannot be built: no tool, failed / internal_error', async () => {
    const dispatcher = build({
      buildScope: () => {
        order.push('scope');
        throw new Error('no such table: entity_sensitivity');
      },
    });
    const result = await dispatcher.call(FULL_CONTEXT, {
      name: 'find-contacts',
      arguments: { query: 'Ada' },
    });
    expect(result).toEqual(
      marked({
        content: [{ type: 'text', text: HANDLER_FAILED_MESSAGE }],
        isError: true,
      })
    );
    expect(order).toEqual(['gate', 'scope']);
    expect(handler).not.toHaveBeenCalled();
    expect(audit.records.at(-1)!.meta).toMatchObject({
      outcome: 'failed',
      reason: 'internal_error',
    });
  });

  it('fails closed when the id check itself throws', async () => {
    const dispatcher = build({
      buildScope: () => legacyAgentReads({}).buildScope(),
      filterInScope: async () => {
        throw new Error('SQLITE_IOERR');
      },
    });
    const result = await dispatcher.call(FULL_CONTEXT, {
      name: 'get-network',
      arguments: { contact_id: 'c-1' },
    });
    expect(result.content[0].text).toBe(HANDLER_FAILED_MESSAGE);
    expect(handler).not.toHaveBeenCalled();
  });

  it('a gate refusal wins: no scope is built', async () => {
    const dispatcher = createAgentDispatcher({
      services: stubPack(audit.sink, { agentReadService: reads() } as never),
      gate: {
        check: async () => ({
          content: [
            {
              type: 'text',
              text: JSON.stringify({
                error: { code: 'TOOL_OFF', message: 'off' },
              }),
            },
          ],
          isError: true,
        }),
      },
      createHandler: (() => handler) as unknown as AgentHandlerFactory,
      auditor: testAuditor(audit.sink),
    });
    await dispatcher.call(FULL_CONTEXT, {
      name: 'crm-summary',
      arguments: {},
    });
    expect(order).toEqual([]);
  });
});
