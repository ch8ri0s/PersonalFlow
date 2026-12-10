// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.6: the Agent Activity vocabulary — the tool-class mirror is
 * pinned to the catalog, the cloud-host map, the weekly counter maths and
 * the record decoder.
 */
import { describe, it, expect } from 'vitest';
import { AGENT_CATALOG } from '../../../../src/mcp/catalog/entries';
import {
  AGENT_TOOL_CLASSES,
  agentActivityCounterSince,
  agentToolClass,
  buildAgentActivityWeeklyCounter,
} from '../../../../src/shared/agentSurface/agentActivity';
import {
  ASSISTANT_HOST_IDS,
  ASSISTANT_HOST_IS_CLOUD,
  isCloudAssistantHost,
} from '../../../../src/shared/agentSurface/agentSurfaceTypes';
import {
  AGENT_CALL_ACTION,
  isAgentCallEntry,
  parseAgentCallRecord,
} from '../../../../src/shared/agentSurface/agentCallAudit';

const RECORD = {
  action: AGENT_CALL_ACTION,
  at: '2026-11-25T10:00:00.000Z',
  host_id: 'cursor',
  session_id: 's-1',
  profile: 'full',
  tool: 'find-contacts',
  outcome: 'succeeded',
  reason: null,
  entity_ids_returned: ['a', 'b'],
  params_hash: 'ab12',
};

describe('Agent Activity vocabulary (Story 71.6)', () => {
  it('the tool-class mirror matches AGENT_CATALOG exactly', () => {
    const catalog = Object.fromEntries(
      AGENT_CATALOG.map((entry) => [entry.name, entry.class])
    );
    expect(AGENT_TOOL_CLASSES).toEqual(catalog);
    expect(Object.keys(AGENT_TOOL_CLASSES)).toHaveLength(19);
    expect(agentToolClass('not-a-tool')).toBeNull();
    expect(agentToolClass(null)).toBeNull();
  });

  it('cloud means every host except lm-studio and anythingllm', () => {
    expect(Object.keys(ASSISTANT_HOST_IS_CLOUD).sort()).toEqual(
      [...ASSISTANT_HOST_IDS].sort()
    );
    const local = ASSISTANT_HOST_IDS.filter((h) => !isCloudAssistantHost(h));
    expect(local.sort()).toEqual(['anythingllm', 'lm-studio']);
    for (const host of [
      'goose',
      'hermes',
      'other-assistant',
      'legacy-unnamed',
    ]) {
      expect(isCloudAssistantHost(host)).toBe(true);
    }
  });

  it('counter: 5 read successes, 2 write successes, Claude Desktop enabled', () => {
    const counter = buildAgentActivityWeeklyCounter({
      succeeded: [
        { tool: 'find-contacts', count: 3 },
        { tool: 'get-contact', count: 2 },
        { tool: 'add-contact', count: 1 },
        { tool: 'add-note', count: 1 },
      ],
      grants: [
        { host_id: 'claude-desktop', state: 'enabled' },
        { host_id: 'cursor', state: 'revoked' },
      ],
      since: '2026-11-18T10:00:00.000Z',
    });
    expect(counter).toEqual({
      questions_answered: 5,
      proposals_made: 2,
      cloud_host_enabled: true,
      since: '2026-11-18T10:00:00.000Z',
    });
  });

  it('counter: propose-only counts as a proposal; unknown tools count nowhere', () => {
    const counter = buildAgentActivityWeeklyCounter({
      succeeded: [
        { tool: 'propose-contact', count: 4 },
        { tool: null, count: 9 },
        { tool: 'gone-tool', count: 9 },
      ],
      grants: [],
      since: 'x',
    });
    expect(counter.questions_answered).toBe(0);
    expect(counter.proposals_made).toBe(4);
  });

  it('counter: only local or non-enabled hosts → no cloud host', () => {
    const counter = buildAgentActivityWeeklyCounter({
      succeeded: [],
      grants: [
        { host_id: 'lm-studio', state: 'enabled' },
        { host_id: 'anythingllm', state: 'enabled' },
        { host_id: 'claude-code', state: 'pending' },
        { host_id: 'cursor', state: 'revoked' },
      ],
      since: 'x',
    });
    expect(counter.cloud_host_enabled).toBe(false);
  });

  it('the window is the last 7 days', () => {
    expect(
      agentActivityCounterSince(new Date('2026-11-25T12:00:00.000Z'))
    ).toBe('2026-11-18T12:00:00.000Z');
  });

  it('decodes an agent_call record and refuses anything else', () => {
    expect(parseAgentCallRecord(JSON.stringify(RECORD))).toEqual(RECORD);
    expect(
      parseAgentCallRecord(
        JSON.stringify({ ...RECORD, tool: null, coalesced: 7 })
      )?.coalesced
    ).toBe(7);
    for (const bad of [
      { ...RECORD, action: 'agent_hello' },
      { ...RECORD, host_id: 'nobody' },
      { ...RECORD, outcome: 'maybe' },
      { ...RECORD, reason: 'NOPE' },
      { ...RECORD, entity_ids_returned: 'a' },
      { ...RECORD, coalesced: 0 },
    ]) {
      expect(parseAgentCallRecord(JSON.stringify(bad))).toBeNull();
    }
    expect(parseAgentCallRecord('{not json')).toBeNull();
    expect(parseAgentCallRecord(null)).toBeNull();
  });

  it('isAgentCallEntry follows the classifier', () => {
    const meta = JSON.stringify(RECORD);
    expect(
      isAgentCallEntry({
        event_type: 'data_access',
        integration: 'mcp',
        metadata_json: meta,
      })
    ).toBe(true);
    expect(
      isAgentCallEntry({
        event_type: 'consent_change',
        integration: 'mcp',
        metadata_json: meta,
      })
    ).toBe(false);
    expect(
      isAgentCallEntry({
        event_type: 'data_access',
        integration: 'mcp',
        metadata_json: JSON.stringify({ action: 'agent_hello' }),
      })
    ).toBe(false);
  });
});
