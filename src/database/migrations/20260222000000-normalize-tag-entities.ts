import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    BEGIN TRANSACTION;

    -- Step 0: Clean properties.tags arrays (trim whitespace, remove empty/whitespace-only values)
    UPDATE entities
    SET properties = json_set(properties, '$.tags',
      (SELECT json_group_array(TRIM(je0.value))
       FROM json_each(json_extract(properties, '$.tags')) je0
       WHERE TRIM(je0.value) != ''))
    WHERE type IN ('Contact', 'Company')
      AND is_current = 1
      AND json_extract(properties, '$.tags') IS NOT NULL;

    -- Step 1: Create Tag entities from deduplicated tag names (case-insensitive)
    -- Uses default color #3B82F6 for migration-created tags
    -- GROUP BY LOWER() ensures case-insensitive dedup; MIN() picks first occurrence
    INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
    SELECT
      lower(hex(randomblob(16))),
      'Tag',
      ut.tag_name,
      json_object('name', ut.tag_name, 'color', '#3B82F6'),
      1, datetime('now'), datetime('now')
    FROM (
      SELECT MIN(TRIM(je1.value)) as tag_name
      FROM entities e1
      JOIN json_each(json_extract(e1.properties, '$.tags')) je1
      WHERE e1.type IN ('Contact', 'Company') AND e1.is_current = 1
        AND TRIM(je1.value) != ''
      GROUP BY LOWER(TRIM(je1.value))
    ) ut
    WHERE NOT EXISTS (
      SELECT 1 FROM entities e2
      WHERE e2.type = 'Tag' AND LOWER(e2.name) = LOWER(ut.tag_name) AND e2.is_current = 1
    );

    -- Step 2: Create tagged_with relations from properties.tags -> Tag entities
    INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at, updated_at)
    SELECT
      lower(hex(randomblob(16))),
      e.id,
      t.id,
      'tagged_with',
      '{}',
      1, datetime('now'), datetime('now')
    FROM entities e
    JOIN json_each(json_extract(e.properties, '$.tags')) je ON 1=1
    JOIN entities t ON LOWER(t.name) = LOWER(TRIM(je.value))
      AND t.type = 'Tag' AND t.is_current = 1
    WHERE e.type IN ('Contact', 'Company') AND e.is_current = 1
      AND TRIM(je.value) != ''
      AND NOT EXISTS (
        SELECT 1 FROM relations r2
        WHERE r2.from_entity_id = e.id AND r2.to_entity_id = t.id
          AND r2.relation_type = 'tagged_with' AND r2.is_current = 1
      );

    -- Step 3: Migrate has_tag -> tagged_with (create new + soft-delete old)
    INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at, updated_at)
    SELECT
      lower(hex(randomblob(16))),
      r.from_entity_id,
      r.to_entity_id,
      'tagged_with',
      r.properties,
      1, datetime('now'), datetime('now')
    FROM relations r
    WHERE r.relation_type = 'has_tag' AND r.is_current = 1
      AND NOT EXISTS (
        SELECT 1 FROM relations r2
        WHERE r2.from_entity_id = r.from_entity_id AND r2.to_entity_id = r.to_entity_id
          AND r2.relation_type = 'tagged_with' AND r2.is_current = 1
      );

    -- Soft-delete all has_tag relations
    UPDATE relations SET is_current = 0, updated_at = datetime('now')
    WHERE relation_type = 'has_tag' AND is_current = 1;

    COMMIT;
  `);
}

export async function down(_db: Database.Database): Promise<void> {
  // No-op: tag entities and relations are additive, safe to keep
}
