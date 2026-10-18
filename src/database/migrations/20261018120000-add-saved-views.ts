// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Typed records, slice 1a (ADR-0047 — Proposed in PR #975).
 *
 * Named views over an entity kind (this slice: Contacts) or, later, a List.
 * `config` is JSON validated by the Zod `ViewConfig` before every write.
 * Kanban views exist only on lists (later slice).
 */

export function up(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS saved_views (
      id            TEXT PRIMARY KEY,
      scope_kind    TEXT NOT NULL CHECK (scope_kind IN ('entity','list')),
      entity_type   TEXT CHECK (entity_type IN ('Contact','Company')),
      list_id       TEXT REFERENCES entities(id) ON DELETE CASCADE,
      name          TEXT NOT NULL,
      view_type     TEXT NOT NULL CHECK (view_type IN ('table','kanban')),
      config        TEXT NOT NULL,
      position      INTEGER NOT NULL DEFAULT 0,
      is_default    INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0,1)),
      created_at    INTEGER NOT NULL,
      updated_at    INTEGER NOT NULL,
      CHECK ((scope_kind = 'entity' AND entity_type IS NOT NULL AND list_id IS NULL)
          OR (scope_kind = 'list'   AND list_id IS NOT NULL AND entity_type IS NULL)),
      CHECK (view_type <> 'kanban' OR scope_kind = 'list')
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_views_default_entity
      ON saved_views(entity_type) WHERE is_default = 1 AND scope_kind = 'entity';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_views_default_list
      ON saved_views(list_id) WHERE is_default = 1 AND scope_kind = 'list';
    CREATE INDEX IF NOT EXISTS idx_views_list ON saved_views(list_id);
  `);
}

export function down(db: Database.Database): void {
  db.exec(`DROP TABLE IF EXISTS saved_views;`);
}
