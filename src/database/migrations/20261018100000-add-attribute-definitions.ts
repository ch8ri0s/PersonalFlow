// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Typed records, slice 1a (ADR-0047 — Proposed in PR #975).
 *
 * The schema registry for user-defined fields: `attribute_definitions` and
 * the options of select / multi_select / status attributes. DDL follows
 * `replica/architecture.md` § Draft DDL. The `field_type` CHECK lists every
 * planned type so later slices need no table rebuild; the attribute service
 * accepts only the types its codec supports (fail closed).
 *
 * `target_kind = 'list'` and `list_id` exist for the later Lists slice; no
 * code in this slice writes them.
 */

export function up(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS attribute_definitions (
      id              TEXT PRIMARY KEY,
      target_kind     TEXT NOT NULL CHECK (target_kind IN ('entity','list')),
      entity_type     TEXT CHECK (entity_type IN ('Contact','Company')),
      list_id         TEXT REFERENCES entities(id) ON DELETE CASCADE,
      api_slug        TEXT NOT NULL,
      title           TEXT NOT NULL,
      description     TEXT,
      field_type      TEXT NOT NULL CHECK (field_type IN (
                        'text','long_text','number','currency','checkbox','rating',
                        'date','timestamp','url','email','phone',
                        'select','multi_select','status','record_ref')),
      is_required     INTEGER NOT NULL DEFAULT 0 CHECK (is_required IN (0,1)),
      is_archived     INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0,1)),
      config          TEXT NOT NULL DEFAULT '{}',
      position        INTEGER NOT NULL DEFAULT 0,
      created_at      INTEGER NOT NULL,
      updated_at      INTEGER NOT NULL,
      CHECK ((target_kind = 'entity' AND entity_type IS NOT NULL AND list_id IS NULL)
          OR (target_kind = 'list'   AND list_id IS NOT NULL AND entity_type IS NULL)),
      CHECK (field_type <> 'status' OR target_kind = 'list')
    );

    CREATE UNIQUE INDEX IF NOT EXISTS idx_attrdef_slug_entity
      ON attribute_definitions(entity_type, api_slug) WHERE target_kind = 'entity';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_attrdef_slug_list
      ON attribute_definitions(list_id, api_slug) WHERE target_kind = 'list';
    CREATE UNIQUE INDEX IF NOT EXISTS idx_attrdef_one_status_per_list
      ON attribute_definitions(list_id) WHERE field_type = 'status' AND is_archived = 0;
    CREATE INDEX IF NOT EXISTS idx_attrdef_list ON attribute_definitions(list_id);

    CREATE TABLE IF NOT EXISTS attribute_options (
      id                  TEXT PRIMARY KEY,
      attribute_id        TEXT NOT NULL REFERENCES attribute_definitions(id) ON DELETE CASCADE,
      title               TEXT NOT NULL,
      color               TEXT NOT NULL DEFAULT 'gray',
      position            INTEGER NOT NULL DEFAULT 0,
      is_archived         INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0,1)),
      target_duration_ms  INTEGER,
      is_terminal         INTEGER NOT NULL DEFAULT 0 CHECK (is_terminal IN (0,1)),
      created_at          INTEGER NOT NULL,
      UNIQUE (attribute_id, title)
    );
    CREATE INDEX IF NOT EXISTS idx_attropt_attr ON attribute_options(attribute_id, position);
  `);
}

export function down(db: Database.Database): void {
  db.exec(`
    DROP TABLE IF EXISTS attribute_options;
    DROP TABLE IF EXISTS attribute_definitions;
  `);
}
