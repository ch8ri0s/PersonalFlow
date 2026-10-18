// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Story 11.2 (Epic 11): `relationship_scores` satellite.
 *
 * One derived row per contact holding the explainable relationship-strength
 * score (replica/architecture.md "Score formula (M12)"). It is a satellite, not
 * entity properties and not a denormalised `entities` column: the score is
 * derived data that is recomputed wholesale, and it must vanish with the contact
 * (GDPR erase) — the FK cascade does that.
 *
 * Every formula component is stored so the UI can say why ("last met 3 days
 * ago, 14 interactions this year") without recomputing. `formula_version` marks
 * which revision of the formula produced the row, so a future change can find
 * stale rows. `idx_relationship_scores_score` backs the strength sort.
 */

export async function up(db: Database.Database): Promise<void> {
  console.log('Creating relationship_scores table...');

  db.exec(`
    CREATE TABLE IF NOT EXISTS relationship_scores (
      contact_id          TEXT PRIMARY KEY,
      score               INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
      band                TEXT NOT NULL
                          CHECK (band IN ('strong','good','weak','cold','none')),
      recency             REAL NOT NULL,
      frequency           REAL NOT NULL,
      mix                 REAL NOT NULL,
      coattend            REAL NOT NULL,
      days_since_last     INTEGER,
      interactions_12m    INTEGER NOT NULL DEFAULT 0,
      last_interaction_at TEXT,
      has_email_12m       INTEGER NOT NULL DEFAULT 0,
      has_calendar_12m    INTEGER NOT NULL DEFAULT 0,
      meeting_count       INTEGER NOT NULL DEFAULT 0,
      formula_version     INTEGER NOT NULL,
      computed_at         INTEGER NOT NULL,
      FOREIGN KEY (contact_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `);

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_relationship_scores_score
      ON relationship_scores(score DESC);
  `);

  console.log('relationship_scores table + index created');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping relationship_scores table...');
  db.exec(`DROP INDEX IF EXISTS idx_relationship_scores_score;`);
  db.exec(`DROP TABLE IF EXISTS relationship_scores;`);
  console.log('relationship_scores table dropped');
}
