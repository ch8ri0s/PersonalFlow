// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.5 — AgentScopeRepository against real SQLite: the reads that
 * build an agent's scope, and the relation check.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import type Database from 'better-sqlite3';
import { AgentScopeRepository } from '../../../src/repositories/AgentScopeRepository';
import { createAgentReadScope } from '../../../src/types/kg/agentReadScope';
import {
  createAgentScopeDb,
  dbAccess,
} from '../services/kg/agentSurface/agentScopeFixture';

describe('AgentScopeRepository', () => {
  let raw: Database.Database;
  let repo: AgentScopeRepository;

  beforeEach(() => {
    raw = createAgentScopeDb();
    repo = new AgentScopeRepository(dbAccess(raw));
  });
  afterEach(() => raw.close());

  it('probes entity_sensitivity, and throws once it is gone', () => {
    expect(() => repo.probeSensitivity()).not.toThrow();
    raw.exec('DROP TABLE entity_sensitivity');
    expect(() => repo.probeSensitivity()).toThrow(/entity_sensitivity/);
  });

  it('names the Sensitive Companies (name column and properties.name)', () => {
    raw
      .prepare(
        `INSERT INTO entities (id, type, name, properties, is_current)
         VALUES ('old', 'Company', NULL, '{"name":"Old Name"}', 0)`
      )
      .run();
    raw
      .prepare(
        `INSERT INTO entity_sensitivity (entity_id, marked_at) VALUES ('old', 'x')`
      )
      .run();
    expect(repo.getSensitiveCompanyNames().sort()).toEqual(
      [
        'Acme',
        'Acme',
        'Old Name',
        'Société Générale',
        'Société Générale',
      ].sort()
    );
  });

  it('reads current contacts that carry company text, tolerating invalid JSON', () => {
    raw
      .prepare(
        `INSERT INTO entities (id, type, name, properties)
         VALUES ('broken', 'Contact', 'Broken', '{not json')`
      )
      .run();
    const rows = repo.getContactCompanyTexts();
    expect(rows.map((r) => r.id).sort()).toEqual(['ada', 'lea', 'vera']);
    expect(rows.find((r) => r.id === 'lea')).toEqual({
      id: 'lea',
      company: null,
      company_name: 'societe  generale',
    });
  });

  it('accepts a relation only when current with both endpoints in scope', () => {
    const scope = createAgentReadScope();
    expect(repo.isRelationInScope('r-ada-dora', scope)).toBe(true);
    expect(repo.isRelationInScope('r-ada-carl', scope)).toBe(false);
    expect(repo.isRelationInScope('r-ended', scope)).toBe(false);
    expect(repo.isRelationInScope('missing', scope)).toBe(false);
  });
});
