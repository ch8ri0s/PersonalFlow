// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11.2 AC-011 — recordInteraction announces a NEW row (and only a new
 * row) so the relationship-score scheduler can debounce a recompute.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { ContactInteractionRepository } from '../../../src/repositories/ContactInteractionRepository';
import { onContactInteractionInserted } from '../../../src/repositories/contactInteractionEvents';

describe('ContactInteractionRepository insert event', () => {
  let raw: Database.Database;
  let repo: ContactInteractionRepository;
  const input = {
    contact_id: 'c1',
    source: 'gmail',
    interaction_type: 'email',
    occurred_at: '2026-10-01T10:00:00Z',
    source_ref: 'm1',
  };

  beforeEach(() => {
    raw = new Database(':memory:');
    raw.exec(`
      CREATE TABLE entities (id TEXT PRIMARY KEY, type TEXT, name TEXT,
        is_current INTEGER DEFAULT 1, last_interaction_at TEXT,
        last_interaction_type TEXT);
      INSERT INTO entities (id, type, name) VALUES ('c1', 'Contact', 'c1');
      CREATE TABLE contact_interactions (
        id TEXT PRIMARY KEY, contact_id TEXT NOT NULL, source TEXT NOT NULL,
        interaction_type TEXT NOT NULL, occurred_at TEXT NOT NULL,
        source_ref TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')));
      CREATE UNIQUE INDEX d ON contact_interactions(contact_id, source, source_ref);
    `);
    repo = new ContactInteractionRepository({
      db: raw,
      prepare: (s: string) => raw.prepare(s),
    } as any);
  });
  afterEach(() => raw.close());

  it('notifies listeners with the contact id when a row is inserted', () => {
    const seen: string[] = [];
    const off = onContactInteractionInserted((id) => seen.push(id));
    repo.recordInteraction(input);
    off();
    expect(seen).toEqual(['c1']);
  });

  it('does not notify on a conflict no-op', () => {
    repo.recordInteraction(input);
    const seen: string[] = [];
    const off = onContactInteractionInserted((id) => seen.push(id));
    repo.recordInteraction(input);
    off();
    expect(seen).toEqual([]);
  });

  it('does not notify for an unparseable timestamp (row rejected)', () => {
    const seen: string[] = [];
    const off = onContactInteractionInserted((id) => seen.push(id));
    repo.recordInteraction({ ...input, occurred_at: 'garbage' });
    off();
    expect(seen).toEqual([]);
  });

  it('a throwing listener cannot fail the insert; the unsubscribe works', () => {
    const off = onContactInteractionInserted(() => {
      throw new Error('listener bug');
    });
    expect(() => repo.recordInteraction(input)).not.toThrow();
    off();
    const seen: string[] = [];
    const off2 = onContactInteractionInserted((id) => seen.push(id));
    off2();
    repo.recordInteraction({ ...input, source_ref: 'm2' });
    expect(seen).toEqual([]);
  });
});
