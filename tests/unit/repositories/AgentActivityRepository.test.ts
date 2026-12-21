// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.6 — AgentActivityRepository against real SQLite: only agent_call
 * rows, newest first, filtered and counted in SQL, malformed rows tolerated.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import { AgentActivityRepository } from '../../../src/repositories/AgentActivityRepository';
import { AGENT_CALL_ACTION } from '../../../src/shared/agentSurface/agentCallAudit';
import { dbAccess } from '../services/kg/agentSurface/agentScopeFixture';

let seq = 0;

function insertAudit(
  raw: Database.Database,
  options: {
    event_type?: string;
    timestamp: string;
    meta: unknown;
    is_current?: number;
    rawProperties?: string;
  }
): string {
  seq += 1;
  const id = `audit-${String(seq).padStart(3, '0')}`;
  const properties =
    options.rawProperties ??
    JSON.stringify({
      event_type: options.event_type ?? 'data_access',
      description: 'secret description',
      integration: 'mcp',
      processed_locally: true,
      metadata_json:
        typeof options.meta === 'string'
          ? options.meta
          : JSON.stringify(options.meta),
      timestamp: options.timestamp,
    });
  raw
    .prepare(
      `INSERT INTO entities (id, type, properties, is_current) VALUES (?, 'AuditLog', ?, ?)`
    )
    .run(id, properties, options.is_current ?? 1);
  return id;
}

function call(
  host_id: string,
  outcome: string,
  extra: Record<string, unknown> = {}
) {
  return {
    action: AGENT_CALL_ACTION,
    at: 'x',
    host_id,
    session_id: 's',
    profile: 'full',
    tool: 'find-contacts',
    outcome,
    reason: outcome === 'succeeded' ? null : 'TOOL_OFF',
    entity_ids_returned: [],
    params_hash: 'h',
    ...extra,
  };
}

describe('AgentActivityRepository', () => {
  let raw: Database.Database;
  let repo: AgentActivityRepository;
  let ids: Record<string, string>;

  beforeEach(() => {
    raw = new Database(':memory:');
    raw.exec(`CREATE TABLE entities (
      id TEXT PRIMARY KEY, type TEXT NOT NULL, name TEXT, properties JSON,
      is_current INTEGER DEFAULT 1, created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      deleted_at DATETIME)`);
    repo = new AgentActivityRepository(dbAccess(raw));
    ids = {
      first: insertAudit(raw, {
        timestamp: '2026-11-25T08:00:00.000Z',
        meta: call('cursor', 'refused'),
      }),
      hello: insertAudit(raw, {
        timestamp: '2026-11-25T08:30:00.000Z',
        meta: { action: 'agent_hello', host_id: 'cursor' },
      }),
      second: insertAudit(raw, {
        timestamp: '2026-11-25T09:00:00.000Z',
        meta: call('claude-code', 'succeeded', { tool: 'add-contact' }),
      }),
      consent: insertAudit(raw, {
        event_type: 'consent_change',
        timestamp: '2026-11-25T09:30:00.000Z',
        meta: call('cursor', 'refused'),
      }),
      third: insertAudit(raw, {
        timestamp: '2026-11-25T10:00:00.000Z',
        meta: call('cursor', 'succeeded'),
      }),
      old: insertAudit(raw, {
        timestamp: '2026-11-01T10:00:00.000Z',
        meta: call('cursor', 'succeeded'),
        is_current: 0,
      }),
      bad: insertAudit(raw, {
        timestamp: '2026-11-25T11:00:00.000Z',
        meta: '{not json',
      }),
      badProps: insertAudit(raw, {
        timestamp: 'x',
        meta: null,
        rawProperties: '{broken',
      }),
    };
  });
  afterEach(() => raw.close());

  it('lists agent calls only, newest first, with the total', () => {
    const { rows, total } = repo.listAgentCalls({ limit: 50, offset: 0 });
    expect(rows.map((r) => r.id)).toEqual([ids.third, ids.second, ids.first]);
    expect(total).toBe(3);
    expect(rows[0].timestamp).toBe('2026-11-25T10:00:00.000Z');
    expect(JSON.parse(rows[0].metadata_json).host_id).toBe('cursor');
  });

  it('filters by host and outcome in SQL; the total matches', () => {
    const { rows, total } = repo.listAgentCalls({
      host_id: 'cursor',
      outcome: 'refused',
      limit: 50,
      offset: 0,
    });
    expect(rows.map((r) => r.id)).toEqual([ids.first]);
    expect(total).toBe(1);
  });

  it('pages without thinning', () => {
    const page = repo.listAgentCalls({ limit: 2, offset: 0 });
    expect(page.rows).toHaveLength(2);
    expect(page.total).toBe(3);
    expect(
      repo.listAgentCalls({ limit: 2, offset: 2 }).rows.map((r) => r.id)
    ).toEqual([ids.first]);
  });

  it('counts succeeded calls per tool since a date', () => {
    const counts = repo.countSucceededCallsByTool('2026-11-18T00:00:00.000Z');
    expect(Object.fromEntries(counts.map((c) => [c.tool, c.count]))).toEqual({
      'add-contact': 1,
      'find-contacts': 1,
    });
    expect(repo.countSucceededCallsByTool('2026-11-25T09:30:00.000Z')).toEqual([
      { tool: 'find-contacts', count: 1 },
    ]);
  });
});
