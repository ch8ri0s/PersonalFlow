---
name: personalflow-kg-inspector
description: Use when debugging Knowledge Graph state, investigating entity/relation data issues, finding orphaned records, or analyzing database integrity. Provides SQL queries and scripts for PersonalFlow's SQLite KG tables.
allowed-tools: Read, Bash, Grep
---

# PersonalFlow Knowledge Graph Inspector

Queries and scripts for debugging and analyzing PersonalFlow's Knowledge Graph SQLite database.

## When I Activate

- Debugging entity/relation data issues
- Investigating missing or orphaned records
- Checking database integrity after migrations
- User says "check the data", "what's in the DB", "find orphans", "KG state"

## Database Location

Development DB is at the Electron userData path:

```bash
# macOS
ls ~/Library/Application\ Support/personalflow/*.db
```

## Quick Queries

See [queries/](queries/) for organized SQL queries.

### Entity Overview

```sql
SELECT entity_type, COUNT(*) as count,
       SUM(CASE WHEN is_current = 1 THEN 1 ELSE 0 END) as active,
       SUM(CASE WHEN is_current = 0 THEN 1 ELSE 0 END) as deleted
FROM entities
GROUP BY entity_type;
```

### Relation Overview

```sql
SELECT relation_type, COUNT(*) as count,
       SUM(CASE WHEN is_current = 1 THEN 1 ELSE 0 END) as active
FROM relations
GROUP BY relation_type;
```

### Find Orphaned Relations

```sql
SELECT r.id, r.relation_type, r.source_entity_id, r.target_entity_id
FROM relations r
LEFT JOIN entities src ON r.source_entity_id = src.id AND src.is_current = 1
LEFT JOIN entities tgt ON r.target_entity_id = tgt.id AND tgt.is_current = 1
WHERE r.is_current = 1
  AND (src.id IS NULL OR tgt.id IS NULL);
```

### Recent Activity

```sql
SELECT id, entity_type, created_at
FROM entities
WHERE is_current = 1
ORDER BY created_at DESC
LIMIT 20;
```

### Observation Counts

```sql
SELECT e.id, e.entity_type,
       json_extract(e.data, '$.first_name') as first_name,
       COUNT(o.id) as observation_count
FROM entities e
JOIN observations o ON e.id = o.entity_id
WHERE e.is_current = 1
GROUP BY e.id
ORDER BY observation_count DESC
LIMIT 20;
```

### Duplicate Groups

```sql
SELECT dg.id, dg.status, dg.match_type, dg.confidence_score,
       COUNT(dgm.entity_id) as member_count
FROM duplicate_groups dg
JOIN duplicate_group_members dgm ON dg.id = dgm.group_id
WHERE dg.status = 'pending'
GROUP BY dg.id
ORDER BY dg.confidence_score DESC;
```

## Integrity Checks

See [queries/integrity-checks.md](queries/integrity-checks.md) for comprehensive validation queries.

## Gotchas

- Always filter by `is_current = 1` unless investigating deleted records
- Observations are immutable and CASCADE delete with their entity
- The `data` column stores JSON — use `json_extract()` for field access
- Entity IDs are UUIDs (TEXT), not integers
- Timestamps are ISO 8601 strings, not Unix timestamps
- Vector embeddings are stored as BLOBs in a separate table
