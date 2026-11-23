// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.5 — the agent-scoped SQL builders of `EntityQueryRepository`,
 * executed against the agent-scope fixture.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import type Database from 'better-sqlite3';
import {
  agentScopedByIdsSql,
  agentScopedSearchScoredSql,
} from '../../../../src/repositories/entity/agentScopedEntityQueries';
import { createAgentReadScope } from '../../../../src/types/kg/agentReadScope';
import { createAgentScopeDb } from '../../services/kg/agentSurface/agentScopeFixture';

describe('agentScopedEntityQueries (Story 72.5)', () => {
  let raw: Database.Database;
  const scope = createAgentReadScope({
    legacy_hidden_company_contact_ids: ['lea'],
  });

  beforeEach(() => {
    raw = createAgentScopeDb();
  });
  afterEach(() => raw.close());

  it('reads only in-scope rows by id', () => {
    const rows = raw
      .prepare(agentScopedByIdsSql('e.id', '?,?,?,?'))
      .all('ada', 'carl', 'note-c', 'audit') as Array<{ id: string }>;
    expect(rows.map((r) => r.id)).toEqual(['ada']);
  });

  it('scores, filters by type, pages, and keeps the D2 rule', () => {
    const search = (
      query: string,
      extra: Partial<{
        entity_types: string[];
        limit: number;
        offset: number;
      }> = {}
    ) => {
      const { sql, params } = agentScopedSearchScoredSql(
        {
          query,
          limit: extra.limit ?? 50,
          offset: extra.offset ?? 0,
          confidence_threshold: 0.1,
          entity_types: extra.entity_types,
        },
        scope
      );
      return raw.prepare(sql).all(...params) as Array<{
        id: string;
        score: number;
      }>;
    };

    expect(
      search('Visible', { entity_types: ['Contact'] }).map((r) => r.id)
    ).toEqual(['ada', 'bob', 'dora']);
    expect(
      search('Visible', { entity_types: ['Contact'], limit: 1, offset: 1 }).map(
        (r) => r.id
      )
    ).toEqual(['bob']);
    expect(search('Memo', { entity_types: ['Note'] }).map((r) => r.id)).toEqual(
      ['note-a']
    );
    expect(search('Acme').map((r) => r.id)).toEqual([]);
    expect(search('Legacy').map((r) => r.id)).toEqual(['lea']);
    expect(search('Secret').map((r) => r.id)).toEqual(['walt']);
    expect(search('Visible')[0].score).toBe(10);
  });
});
