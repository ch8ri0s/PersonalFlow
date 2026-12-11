// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4: the ledger's response filter wired as production wires it —
 * the real gate and `createGrantResponseFilter` sharing one snapshot store —
 * over a handler that returns a real `find-contacts` payload.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  createAgentDispatcher,
  type AgentHandlerFactory,
} from '../../../../../src/electron/main/agentDispatcher/agentDispatcher';
import { createGrantResponseFilter } from '../../../../../src/electron/main/agentDispatcher/dispatcherSeams';
import { createHostGrantGate } from '../../../../../src/electron/main/agentDispatcher/hostGrantGate';
import { createHostGrantSnapshots } from '../../../../../src/electron/main/agentDispatcher/hostGrantSnapshots';
import type { AgentLedgerCallHandler } from '../../../../../src/electron/main/agentLedger';
import { mapEntityToContact, textResponse } from '../../../../../src/mcp/utils';
import {
  FULL_CONTEXT,
  fakeGrants,
  fakeSettings,
  manualScheduler,
  parseText,
  recordingAuditSink,
  stubPack,
  testAuditor,
} from './dispatcherTestKit';

const ALEX = {
  id: '11111111-1111-4111-8111-111111111111',
  type: 'Contact',
  properties: {
    first_name: 'Alex',
    last_name: 'Rivera',
    company: 'Acme Corp',
    job_title: 'VP Engineering',
    tags: [],
    emails: [{ address: 'alex@acme.example' }],
  },
};

type Json = Record<string, any>;

describe('ledger response filter (Story 72.4)', () => {
  let audit: ReturnType<typeof recordingAuditSink>;
  let grants: ReturnType<typeof fakeGrants>;
  let handler: ReturnType<typeof vi.fn>;
  let report: ReturnType<typeof vi.fn>;
  let dispatcher: AgentLedgerCallHandler;
  let clock: number;

  beforeEach(() => {
    clock = 0;
    audit = recordingAuditSink();
    grants = fakeGrants();
    grants.redaction.redacted_fields = [
      'email',
      'phone',
      'notes',
      'observations',
    ];
    handler = vi.fn(async () =>
      textResponse({ contacts: [mapEntityToContact(ALEX)], total: 1 })
    );
    report = vi.fn();
    const snapshots = createHostGrantSnapshots();
    const settings = fakeSettings({ mcp_enabled: true });
    dispatcher = createAgentDispatcher({
      services: stubPack(audit.sink),
      gate: createHostGrantGate({
        getSettingsService: () => settings.service,
        getGrantService: () => grants.service as any,
        snapshots,
      }),
      filter: createGrantResponseFilter({ snapshots, report }),
      createHandler: (() => handler) as unknown as AgentHandlerFactory,
      auditor: testAuditor(audit.sink, {
        now: () => (clock += 20_000),
        schedule: manualScheduler().schedule,
      }),
    });
  });

  const findContacts = () =>
    dispatcher.call(FULL_CONTEXT, {
      name: 'find-contacts',
      arguments: { query: 'Alex' },
    });

  it('default host: no emails, the envelope and the marker; the audit row holds the shown refs', async () => {
    const result = await findContacts();
    expect(result._meta).toEqual({ via: 'PersonalFLOW' });
    const body = parseText(result) as Json;
    expect(body.contacts[0].emails).toBeUndefined();
    expect(body.contacts[0].company).toBe('Acme Corp');
    expect(body.omitted_fields).toEqual([
      'email',
      'phone',
      'notes',
      'observations',
    ]);
    expect(body.entity_refs).toEqual([{ id: ALEX.id, type: 'Contact' }]);
    expect(audit.records[0].meta.entity_ids_returned).toEqual([ALEX.id]);
    expect(audit.records[0].raw).not.toContain('alex@acme.example');
  });

  it('hands the tool the settings the filter applies (Story 90.6: lookups match only what is shown)', async () => {
    grants.redaction.redacted_fields = ['phone'];
    await findContacts();
    expect(handler.mock.calls[0][1].filter_settings).toEqual({
      redacted_fields: ['phone'],
      summaries_only: false,
    });
  });

  it('a saved change applies to the next call (cache cleared by the grant write)', async () => {
    await findContacts();
    grants.redaction.summaries_only = true;
    grants.change('claude-code');
    const body = parseText(await findContacts()) as Json;
    expect(body.summaries_only).toBe(true);
    expect(body.contacts[0]).toEqual({
      id: ALEX.id,
      type: 'Contact',
      name: 'Alex Rivera',
      company: 'Acme Corp',
      summary: 'VP Engineering at Acme Corp',
    });
  });

  it('applies the snapshot the gate admitted the call with, even if a write lands mid-call', async () => {
    handler.mockImplementationOnce(async () => {
      grants.redaction.redacted_fields = [];
      grants.change('claude-code');
      return textResponse({ contacts: [mapEntityToContact(ALEX)], total: 1 });
    });
    const during = parseText(await findContacts()) as Json;
    expect(during.contacts[0].emails).toBeUndefined();
    const next = parseText(await findContacts()) as Json;
    expect(next.contacts[0].emails).toEqual(['alex@acme.example']);
  });

  it('malformed stored values: four default kinds, Summaries Only ON, call served, logged once', async () => {
    grants.redaction.redacted_fields = null;
    grants.redaction.summaries_only = null;
    const first = parseText(await findContacts()) as Json;
    await findContacts();
    expect(first.omitted_fields).toEqual([
      'email',
      'phone',
      'notes',
      'observations',
    ]);
    expect(first.summaries_only).toBe(true);
    expect(Object.keys(first.contacts[0])).toEqual([
      'id',
      'type',
      'name',
      'company',
      'summary',
    ]);
    expect(report).toHaveBeenCalledTimes(2);
  });

  it('refusals carry the marker and keep their text', async () => {
    grants.states['claude-code'] = 'revoked';
    const result = await findContacts();
    expect(result.isError).toBe(true);
    expect(result._meta).toEqual({ via: 'PersonalFLOW' });
    expect((parseText(result) as Json).error.code).toBe('CONSENT_REVOKED');
    expect(handler).not.toHaveBeenCalled();
  });

  it('an invalid envelope still carries the marker', async () => {
    const result = await dispatcher.call(FULL_CONTEXT, 42);
    expect(result._meta).toEqual({ via: 'PersonalFLOW' });
  });
});

describe('createGrantResponseFilter without a snapshot', () => {
  it('applies the strictest settings (fail closed)', async () => {
    const filter = createGrantResponseFilter({
      snapshots: { forCall: () => undefined },
      report: vi.fn(),
    });
    const result = await filter.apply(
      { ...FULL_CONTEXT, at: 't' },
      { name: 'find-contacts' } as never,
      textResponse({ contacts: [mapEntityToContact(ALEX)], total: 1 })
    );
    const body = parseText(result) as Json;
    expect(body.summaries_only).toBe(true);
    expect(body.contacts[0].emails).toBeUndefined();
  });
});
