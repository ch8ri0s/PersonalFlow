// SPDX-License-Identifier: EUPL-1.2
/** The agent-call audit vocabulary and classifier (Story 71.2). */
import { describe, it, expect } from 'vitest';

import {
  AGENT_CALL_ACTION,
  AGENT_CALL_OUTCOMES,
  AGENT_CALL_REASONS,
  AGENT_SESSION_ACTIONS,
  classifyAgentAuditEntry,
  isAgentCallOutcome,
  isAgentCallReason,
  type AgentCallAuditRecord,
  type AgentCallOutcomeValue,
  type AgentCallReason,
} from '../../../../src/shared/agentSurface/agentCallAudit';
import { AGENT_ERROR_CODES } from '../../../../src/shared/agentSurface/agentSurfaceTypes';
import {
  AGENT_HELLO_ACTION,
  AGENT_HELLO_REFUSED_ACTION,
} from '../../../../src/electron/main/agentLedger/ledgerAudit';

describe('agent call audit vocabulary', () => {
  it('closes the outcome union', () => {
    expect(AGENT_CALL_OUTCOMES).toEqual(['succeeded', 'refused', 'failed']);
    expect(isAgentCallOutcome('refused')).toBe(true);
    expect(isAgentCallOutcome('invalid')).toBe(false);
    expect(isAgentCallOutcome(1)).toBe(false);
  });

  it('closes the reason union: every typed code plus seven extras, one member per meaning', () => {
    expect(AGENT_CALL_REASONS).toEqual([
      ...AGENT_ERROR_CODES,
      'queue_full',
      'session_ceiling',
      'invalid',
      'tool_error',
      'internal_error',
      'pending_cap',
      'over_limit',
    ]);
    expect(new Set(AGENT_CALL_REASONS).size).toBe(AGENT_CALL_REASONS.length);
    expect(AGENT_CALL_REASONS).not.toContain('not_available_to_hosts');
    expect(isAgentCallReason('TOOL_OFF')).toBe(true);
    expect(isAgentCallReason('not available to hosts')).toBe(false);
  });

  it('rejects out-of-union literals at compile time', () => {
    // @ts-expect-error -- not an outcome
    const outcome: AgentCallOutcomeValue = 'invalid';
    // @ts-expect-error -- the lowercase duplicate was dropped
    const reason: AgentCallReason = 'not_available_to_hosts';
    const record: AgentCallAuditRecord = {
      action: AGENT_CALL_ACTION,
      at: '2026-11-18T10:00:00.000Z',
      host_id: 'claude-code',
      session_id: 's',
      profile: 'full',
      tool: 'find-contacts',
      outcome: 'succeeded',
      // @ts-expect-error -- free text is not a reason
      reason: 'it broke',
      entity_ids_returned: [],
      params_hash: 'ab',
    };
    expect(isAgentCallOutcome(outcome)).toBe(false);
    expect(isAgentCallReason(reason)).toBe(false);
    expect(isAgentCallReason(record.reason)).toBe(false);
  });

  it('names the ledger session actions 70.1 writes', () => {
    expect(AGENT_SESSION_ACTIONS).toEqual([
      AGENT_HELLO_ACTION,
      AGENT_HELLO_REFUSED_ACTION,
    ]);
  });
});

describe('classifyAgentAuditEntry', () => {
  const row = (
    metadata: unknown,
    overrides: { event_type?: string; integration?: string | null } = {}
  ) => ({
    event_type: overrides.event_type ?? 'data_access',
    integration:
      overrides.integration === undefined ? 'mcp' : overrides.integration,
    metadata_json: metadata === undefined ? null : JSON.stringify(metadata),
  });

  it('agent_call rows', () => {
    expect(classifyAgentAuditEntry(row({ action: 'agent_call' }))).toBe(
      'agent_call'
    );
  });

  it('70.1 hello rows are sessions', () => {
    expect(classifyAgentAuditEntry(row({ action: 'agent_hello' }))).toBe(
      'agent_session'
    );
    expect(
      classifyAgentAuditEntry(row({ action: 'agent_hello_refused' }))
    ).toBe('agent_session');
  });

  it('existing mcp rows without an action are "before upgrade"', () => {
    expect(
      classifyAgentAuditEntry(
        row({ tool: 'find-contacts', outcome: 'succeeded', arg_shape: {} })
      )
    ).toBe('before_upgrade');
    expect(classifyAgentAuditEntry(row(undefined))).toBe('before_upgrade');
    expect(
      classifyAgentAuditEntry({ ...row(undefined), metadata_json: '{bad' })
    ).toBe('before_upgrade');
    expect(classifyAgentAuditEntry(row([1]))).toBe('before_upgrade');
  });

  it("the user's consent_change rows are not agent rows", () => {
    expect(
      classifyAgentAuditEntry(
        row({ setting: 'mcp_enabled' }, { event_type: 'consent_change' })
      )
    ).toBe('not_agent');
    expect(
      classifyAgentAuditEntry(
        row({ action: 'agent_call' }, { event_type: 'consent_change' })
      )
    ).toBe('not_agent');
  });

  it('rows of other integrations, or with another action, are not agent rows', () => {
    expect(
      classifyAgentAuditEntry(row({ tool: 'x' }, { integration: 'gmail' }))
    ).toBe('not_agent');
    expect(classifyAgentAuditEntry(row(undefined, { integration: null }))).toBe(
      'not_agent'
    );
    expect(classifyAgentAuditEntry(row({ action: 'other' }))).toBe('not_agent');
  });
});
