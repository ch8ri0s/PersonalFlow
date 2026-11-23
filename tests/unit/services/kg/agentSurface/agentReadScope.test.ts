// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.5 (D1) — the agent read scope vocabulary.
 *
 * `AGENT_TYPE_VISIBILITY` is a `Record<EntityType, …>`: a new `EntityType`
 * member fails typecheck until it is classified. This test pins the visible
 * set itself, and the SQL fragments' meaning against real SQLite.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import type Database from 'better-sqlite3';
import {
  AGENT_TYPE_VISIBILITY,
  AGENT_VISIBLE_ENTITY_TYPES,
  ATTACHMENT_RELATION_TYPES,
  agentCompanyBlindMatchSql,
  agentConnectedIdsSql,
  agentHiddenEmployerIdsSql,
  agentQueryTokens,
  agentScopedEntitySql,
  agentScopedRelationSql,
  createAgentReadScope,
  isAgentReadScope,
  isAgentVisibleType,
} from '../../../../../src/types/kg/agentReadScope';
import type { EntityType } from '../../../../../src/types/kg/entity.types';
import { createAgentScopeDb, HIDDEN_IDS } from './agentScopeFixture';

describe('agent type allowlist (D1)', () => {
  it('pins the visible set', () => {
    expect([...AGENT_VISIBLE_ENTITY_TYPES].sort()).toEqual(
      [
        'Activity',
        'Call',
        'Company',
        'Contact',
        'Email',
        'Meeting',
        'Note',
        'Phone',
        'SocialProfile',
        'Tag',
      ].sort()
    );
  });

  it('classifies every EntityType member and hides the system types', () => {
    const classified: Record<EntityType, 'visible' | 'hidden'> =
      AGENT_TYPE_VISIBILITY;
    expect(Object.keys(classified)).toHaveLength(22);
    for (const type of ['AuditLog', 'Consent', 'Setting', 'Task', 'User']) {
      expect(isAgentVisibleType(type)).toBe(false);
    }
    expect(isAgentVisibleType('Contact')).toBe(true);
    expect(isAgentVisibleType('contact')).toBe(false);
    expect(isAgentVisibleType(undefined)).toBe(false);
  });

  it('hides what hangs off a Sensitive entity through attachment relations', () => {
    expect(ATTACHMENT_RELATION_TYPES).toEqual([
      'has_email',
      'has_phone',
      'has_social_profile',
      'has_note',
    ]);
  });
});

describe('AgentReadScope token', () => {
  it('is built only by its constructor and is frozen', () => {
    const scope = createAgentReadScope({
      legacy_hidden_company_contact_ids: ['c1'],
      hidden_company_keys: ['acme'],
    });
    expect(isAgentReadScope(scope)).toBe(true);
    expect(isAgentReadScope({ ...scope })).toBe(false);
    expect(isAgentReadScope(null)).toBe(false);
    expect(Object.isFrozen(scope)).toBe(true);
    expect(scope.legacy_hidden_company_contact_ids).toEqual(['c1']);
    expect(createAgentReadScope().hidden_company_keys).toEqual([]);
  });

  it('splits a query into whitespace tokens', () => {
    expect(agentQueryTokens('  Ada   Lovelace ')).toEqual(['Ada', 'Lovelace']);
    expect(agentQueryTokens('   ')).toEqual([]);
  });
});

describe('scope SQL fragments (real SQLite)', () => {
  let raw: Database.Database;
  const ids = (sql: string, ...params: unknown[]) =>
    (raw.prepare(sql).all(...params) as Array<{ id: string }>)
      .map((r) => r.id)
      .sort();

  beforeEach(() => {
    raw = createAgentScopeDb();
  });
  afterEach(() => raw.close());

  it('keeps an entity only when current, allowlisted, not Sensitive, not attached to one', () => {
    const visible = ids(
      `SELECT e.id FROM entities e WHERE ${agentScopedEntitySql('e')}`
    );
    for (const hidden of HIDDEN_IDS) expect(visible).not.toContain(hidden);
    expect(visible).toContain('note-a');
    expect(visible).toContain('email-a');
  });

  it('keeps a relation only when current with both endpoints in scope', () => {
    const relations = ids(
      `SELECT r.id FROM relations r WHERE ${agentScopedRelationSql('r')}`
    );
    expect(relations).toEqual(
      [
        'r-ada-dora',
        'r-ada-email',
        'r-ada-note',
        'r-ada-openco',
        'r-dora-bob',
        'r-dora-openco',
      ].sort()
    );
    const connected = (
      raw.prepare(agentConnectedIdsSql()).all() as Array<{
        from_entity_id: string;
      }>
    ).map((r) => r.from_entity_id);
    expect(connected).not.toContain('carl');
    expect(connected).toContain('bob');
  });

  it('lists hidden-employer contacts from works_at and the D7 ids', () => {
    const scope = createAgentReadScope({
      legacy_hidden_company_contact_ids: ['lea'],
    });
    const hidden = agentHiddenEmployerIdsSql(scope);
    const rows = raw.prepare(hidden.sql).all(...hidden.params) as Array<{
      from_entity_id: string;
    }>;
    expect(rows.map((r) => r.from_entity_id).sort()).toEqual(['lea', 'vera']);
  });

  it('matches a hidden-employer contact only on company-blind text, every token', () => {
    const scope = createAgentReadScope();
    const run = (tokens: string[]) => {
      const blind = agentCompanyBlindMatchSql('e', scope, tokens);
      return ids(
        `SELECT e.id FROM entities e WHERE e.id IN ('vera', 'ada') AND ${blind.sql}`,
        ...blind.params
      );
    };
    expect(run(['Acme'])).toEqual(['ada']);
    expect(run(['Vera', 'Engineer'])).toEqual(['ada', 'vera']);
    expect(run(['Vera', 'Acme'])).toEqual(['ada']);
    expect(run([])).toEqual(['ada']);
  });
});
