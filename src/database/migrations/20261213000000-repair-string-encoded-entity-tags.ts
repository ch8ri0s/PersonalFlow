// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Repairs `properties.tags` stored as a JSON string instead of an array.
 *
 * `20260222000000-normalize-tag-entities` cleans the tags with
 * `json_set(properties, '$.tags', (SELECT json_group_array(...)))`. On the
 * SQLite bundled with better-sqlite3 13.2.0 (3.54.1, PR #1215) the subquery
 * result reaches json_set without its JSON subtype, so the array is stored as
 * text: `"tags":"[\"VIP\",\"Sales\"]"`. Under 13.0.3 the same migration
 * stored `"tags":["VIP","Sales"]` (its integration test passed in the
 * 2026-12-10 nightly).
 *
 * Who needs this: a database that runs 20260222 for the first time on the new
 * driver while holding tagged contacts, i.e. an upgrade from a build older
 * than February 2026. A fresh install has no entities at that point. The
 * shipped migration stays untouched (fix forward); this one runs after it.
 *
 * Only a text value that parses to a JSON array is rewritten, so the step is
 * idempotent and leaves every other shape alone.
 */
export function up(db: Database.Database): void {
  db.exec(`
    UPDATE entities
    SET properties = json_set(properties, '$.tags', json(json_extract(properties, '$.tags')))
    WHERE type IN ('Contact', 'Company')
      AND json_valid(properties)
      AND json_type(properties, '$.tags') = 'text'
      AND json_valid(json_extract(properties, '$.tags'))
      AND json_type(json_extract(properties, '$.tags')) = 'array';
  `);
}

/** No-op: re-encoding the arrays as strings would only bring the bug back. */
export function down(_db: Database.Database): void {}
