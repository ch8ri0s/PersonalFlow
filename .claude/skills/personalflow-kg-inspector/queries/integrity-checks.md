# Knowledge Graph Integrity Checks

Run these queries to validate database consistency.

## Entities with No Observations

```sql
SELECT e.id, e.entity_type, e.created_at
FROM entities e
LEFT JOIN observations o ON e.id = o.entity_id
WHERE e.is_current = 1 AND o.id IS NULL;
```

## Relations with Mismatched Entity Types

```sql
-- e.g., a "works_at" relation where target is not a Company
SELECT r.id, r.relation_type,
       src.entity_type as source_type,
       tgt.entity_type as target_type
FROM relations r
JOIN entities src ON r.source_entity_id = src.id
JOIN entities tgt ON r.target_entity_id = tgt.id
WHERE r.is_current = 1
  AND r.relation_type = 'works_at'
  AND tgt.entity_type != 'Company';
```

## Duplicate Entity Check (by exact name)

```sql
SELECT e1.id as id1, e2.id as id2,
       json_extract(e1.data, '$.first_name') || ' ' || json_extract(e1.data, '$.last_name') as name1,
       json_extract(e2.data, '$.first_name') || ' ' || json_extract(e2.data, '$.last_name') as name2
FROM entities e1
JOIN entities e2 ON e1.id < e2.id
WHERE e1.entity_type = 'Contact' AND e2.entity_type = 'Contact'
  AND e1.is_current = 1 AND e2.is_current = 1
  AND json_extract(e1.data, '$.last_name') = json_extract(e2.data, '$.last_name')
  AND json_extract(e1.data, '$.first_name') = json_extract(e2.data, '$.first_name');
```

## Migration Status

```sql
SELECT * FROM migrations ORDER BY id;
```

## Schema Validation

```sql
SELECT name,
       (SELECT COUNT(*) FROM pragma_table_info(name)) as column_count
FROM sqlite_master
WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
ORDER BY name;
```

## Index Health

```sql
SELECT name, tbl_name, sql
FROM sqlite_master
WHERE type = 'index' AND sql IS NOT NULL
ORDER BY tbl_name, name;
```

## Foreign Key Violations

```sql
PRAGMA foreign_key_check;
```

## Database Size Info

```sql
SELECT page_count * page_size as total_bytes,
       page_count, page_size
FROM pragma_page_count(), pragma_page_size();
```
