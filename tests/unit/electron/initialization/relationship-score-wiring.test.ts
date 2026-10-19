// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 11.2 — composition wiring of the RelationshipScoreScheduler (AD-19):
 * built from the db, subscribed to the contact-interaction event, started.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import Database from 'better-sqlite3';
import { startRelationshipScoreScheduler } from '../../../../src/electron/initialization/relationship-score-wiring';
import { emitContactInteractionInserted } from '../../../../src/repositories/contactInteractionEvents';

describe('startRelationshipScoreScheduler', () => {
  let raw: Database.Database;
  beforeEach(() => {
    vi.useFakeTimers();
    raw = new Database(':memory:');
    raw.exec(`
      CREATE TABLE entities (id TEXT PRIMARY KEY, type TEXT, properties JSON, is_current INTEGER DEFAULT 1);
      INSERT INTO entities (id, type) VALUES ('c1', 'Contact');
      CREATE TABLE relationship_scores (
        contact_id TEXT PRIMARY KEY, score INTEGER, band TEXT, recency REAL,
        frequency REAL, mix REAL, coattend REAL, days_since_last INTEGER,
        interactions_12m INTEGER, last_interaction_at TEXT, has_email_12m INTEGER,
        has_calendar_12m INTEGER, meeting_count INTEGER, formula_version INTEGER,
        computed_at INTEGER);
      CREATE TABLE contact_interactions (
        id TEXT PRIMARY KEY, contact_id TEXT, source TEXT, interaction_type TEXT,
        occurred_at TEXT, source_ref TEXT);
      CREATE TABLE relations (id TEXT PRIMARY KEY, from_entity_id TEXT, to_entity_id TEXT,
        relation_type TEXT, properties JSON, is_current INTEGER DEFAULT 1, deleted_at TEXT);
    `);
  });
  afterEach(() => {
    raw.close();
    vi.useRealTimers();
  });

  it('starts a running scheduler that recomputes a contact after an interaction event', async () => {
    const scheduler = await startRelationshipScoreScheduler({
      db: { db: raw, prepare: (s: string) => raw.prepare(s) } as any,
    });
    expect(scheduler.isRunning()).toBe(true);
    emitContactInteractionInserted('c1');
    await vi.advanceTimersByTimeAsync(30_001);
    const row = raw
      .prepare(`SELECT contact_id, band FROM relationship_scores`)
      .get();
    expect(row).toEqual({ contact_id: 'c1', band: 'none' });
    scheduler.stop();
    expect(scheduler.isRunning()).toBe(false);
  });
});
