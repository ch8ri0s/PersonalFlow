// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.3 — the `agent_host_grants` migration and AgentHostGrantRepository
 * against real SQLite: columns and constraints, insert-if-absent, whole-row
 * upsert, a corrupt gate column throwing (fail closed), and the two
 * redaction columns decoding leniently (Story 72.4, D7).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { AgentHostGrantRepository } from '../../../src/repositories/AgentHostGrantRepository';
import {
  up,
  down,
} from '../../../src/database/migrations/20261118000000-add-agent-host-grants';

const NOW = '2026-11-19T10:00:00.000Z';
const LATER = '2026-11-19T11:00:00.000Z';

const pending = (host_id: string) => ({
  host_id,
  display_name: null,
  tool_modes: {},
  merge_mode: 'off' as const,
  redacted_fields: ['email', 'phone'],
  summaries_only: false,
  now: NOW,
});

describe('AgentHostGrantRepository', () => {
  let raw: Database.Database;
  let repo: AgentHostGrantRepository;

  beforeEach(() => {
    raw = new Database(':memory:');
    up(raw as never);
    repo = new AgentHostGrantRepository({
      db: raw,
      prepare: (s: string) => raw.prepare(s),
    } as never);
  });
  afterEach(() => raw.close());

  it('creates the table keyed by host_id with the grant columns; down drops it', () => {
    const columns = raw
      .prepare(`PRAGMA table_info(agent_host_grants)`)
      .all() as { name: string; pk: number }[];
    expect(columns.map((c) => c.name)).toEqual([
      'host_id',
      'display_name',
      'tool_modes',
      'merge_mode',
      'redacted_fields',
      'summaries_only',
      'created_at',
      'updated_at',
    ]);
    expect(columns.find((c) => c.pk === 1)?.name).toBe('host_id');
    down(raw as never);
    expect(
      raw
        .prepare(
          `SELECT name FROM sqlite_master WHERE name = 'agent_host_grants'`
        )
        .all()
    ).toHaveLength(0);
  });

  it('refuses a merge_mode outside off / propose', () => {
    expect(() =>
      raw
        .prepare(
          `INSERT INTO agent_host_grants (host_id, merge_mode, redacted_fields, created_at, updated_at)
           VALUES ('cursor', 'direct', '[]', 't', 't')`
        )
        .run()
    ).toThrow(/CHECK/);
  });

  it('get returns null for an unknown host and the decoded row otherwise', () => {
    expect(repo.get('cursor')).toBeNull();
    expect(repo.insertPending(pending('cursor'))).toBe(true);
    expect(repo.get('cursor')).toEqual({
      host_id: 'cursor',
      display_name: null,
      tool_modes: {},
      merge_mode: 'off',
      redacted_fields: ['email', 'phone'],
      summaries_only: false,
      created_at: NOW,
      updated_at: NOW,
    });
  });

  it('insertPending never touches an existing row', () => {
    repo.insertPending(pending('cursor'));
    repo.upsert({
      ...repo.get('cursor')!,
      tool_modes: { 'find-contacts': 'off' },
      updated_at: LATER,
    });
    expect(
      repo.insertPending({ ...pending('cursor'), display_name: 'Other' })
    ).toBe(false);
    expect(repo.get('cursor')).toMatchObject({
      display_name: null,
      tool_modes: { 'find-contacts': 'off' },
    });
  });

  it('upsert inserts, then replaces every configurable column but created_at', () => {
    repo.upsert({
      host_id: 'goose',
      display_name: 'Goose',
      tool_modes: { 'add-note': 'propose' },
      merge_mode: 'propose',
      redacted_fields: [],
      summaries_only: true,
      created_at: NOW,
      updated_at: NOW,
    });
    repo.upsert({
      ...repo.get('goose')!,
      merge_mode: 'off',
      summaries_only: false,
      created_at: LATER,
      updated_at: LATER,
    });
    expect(repo.get('goose')).toMatchObject({
      display_name: 'Goose',
      merge_mode: 'off',
      summaries_only: false,
      created_at: NOW,
      updated_at: LATER,
    });
  });

  it('list returns every row ordered by host_id', () => {
    repo.insertPending(pending('goose'));
    repo.insertPending(pending('cursor'));
    expect(repo.list().map((r) => r.host_id)).toEqual(['cursor', 'goose']);
  });

  it.each([
    ['tool_modes', 'not json'],
    ['tool_modes', '["a"]'],
    ['tool_modes', '{"find-contacts": 1}'],
  ])('throws on a corrupt %s (%s)', (column, value) => {
    repo.insertPending(pending('cursor'));
    raw
      .prepare(`UPDATE agent_host_grants SET ${column} = ? WHERE host_id = ?`)
      .run(value, 'cursor');
    expect(() => repo.get('cursor')).toThrow(column);
  });

  // Story 72.4 (D7): the two redaction columns decode leniently; the
  // response filter resolves { malformed } to the strict defaults and logs it.
  it.each(['x', '{}', '[1]', 'null'])(
    'decodes a malformed redacted_fields (%s) as { malformed: raw } instead of throwing',
    (value) => {
      repo.insertPending(pending('cursor'));
      raw
        .prepare(
          `UPDATE agent_host_grants SET redacted_fields = ? WHERE host_id = ?`
        )
        .run(value, 'cursor');
      const row = repo.get('cursor');
      expect(row?.redacted_fields).toEqual({ malformed: value });
      expect(row?.summaries_only).toBe(false);
      expect(repo.list()).toHaveLength(1);
    }
  );

  it('keeps an unknown kind in a well-formed array (the filter judges kinds)', () => {
    repo.insertPending(pending('cursor'));
    raw
      .prepare(
        `UPDATE agent_host_grants SET redacted_fields = ? WHERE host_id = ?`
      )
      .run('["email","foo"]', 'cursor');
    expect(repo.get('cursor')?.redacted_fields).toEqual(['email', 'foo']);
  });

  it.each([7, -1, 'yes'])(
    'decodes a malformed summaries_only (%s) as { malformed: raw } instead of throwing',
    (value) => {
      repo.insertPending(pending('cursor'));
      raw
        .prepare(
          `UPDATE agent_host_grants SET summaries_only = ? WHERE host_id = ?`
        )
        .run(value, 'cursor');
      const row = repo.get('cursor');
      expect(row?.summaries_only).toEqual({ malformed: value });
      expect(row?.redacted_fields).toEqual(['email', 'phone']);
    }
  );

  it('decodes a stored 1 as Summaries Only on', () => {
    repo.insertPending({ ...pending('cursor'), summaries_only: true });
    expect(repo.get('cursor')?.summaries_only).toBe(true);
  });

  it('throws when the table is missing (headless servers run no migrations)', () => {
    down(raw as never);
    expect(() => repo.get('legacy-unnamed')).toThrow();
  });
});
