# Database Development Guide

Database-specific guidance for PersonalFlow KG schema, migrations, and query optimization.

**Naming Convention**: Database uses `snake_case` for all columns and JSON fields.
→ See [Naming Conventions](/docs/04-specification/patterns/naming-conventions.md)

**KG Architecture**: 3 tables only (entities, relations, observations).
→ See `@personalflow-architect` agent for complete architecture patterns

## Database Locations (CRITICAL)

PersonalFlow stores databases in Electron's `userData` directory:

| Environment | File |
|-------------|------|
| Development | `{userData}/database-dev.db` |
| Production | `{userData}/database.db` |

**Platform paths:**
- **macOS**: `~/Library/Application Support/PersonalFlow/`
- **Windows**: `%APPDATA%/PersonalFlow/`
- **Linux**: `~/.config/PersonalFlow/`

**DO NOT** use project-local databases - they're for E2E testing only.

```bash
# Quick access (macOS)
sqlite3 ~/Library/Application\ Support/PersonalFlow/database-dev.db
```

## Migration Commands

```bash
npm run migration:create <name>   # Create new migration
npm run migration:up              # Run pending migrations
npm run migration:down            # Revert last migration
npm run migration:status          # Check status
```

### Migration Template

```typescript
import type { Database } from 'better-sqlite3';

export function up(db: Database): void {
  db.exec(`
    ALTER TABLE entities ADD COLUMN new_field TEXT;
    CREATE INDEX idx_entities_new_field ON entities(new_field);
  `);
}

export function down(db: Database): void {
  db.exec(`
    DROP INDEX IF EXISTS idx_entities_new_field;
    ALTER TABLE entities DROP COLUMN new_field;
  `);
}
```

## Query Optimization

### Use Indexed Fields

```sql
-- CORRECT - Uses idx_entities_type_deleted
SELECT * FROM entities
WHERE entity_type = 'Contact' AND deleted_at IS NULL;

-- WRONG - JSON extraction without index is slow
SELECT * FROM entities
WHERE json_extract(data, '$.email') LIKE '%@example.com';
```

**Available indexes**: `idx_entities_type_deleted`, `idx_entities_created`, `idx_relations_source_type`, `idx_relations_target_type`

### Batch Operations

```typescript
// CORRECT - Single transaction (100x faster)
const insertMany = db.transaction((entities) => {
  const stmt = db.prepare('INSERT INTO entities (id, entity_type, data) VALUES (?, ?, ?)');
  for (const entity of entities) {
    stmt.run(entity.id, entity.entity_type, JSON.stringify(entity.data));
  }
});
insertMany(contacts);
```

### Avoid N+1 Queries

```typescript
// Use batch query instead of loop
const contactIds = contacts.map(c => c.id);
const placeholders = contactIds.map(() => '?').join(',');
const relations = db.prepare(`
  SELECT * FROM relations WHERE source_id IN (${placeholders})
`).all(...contactIds);
```

→ **Performance Details**: See [`/docs/05-implementation/database-performance-optimizations.md`](/docs/05-implementation/database-performance-optimizations.md)

## Troubleshooting

**SQLITE_CORRUPT**: Reset development database
```bash
rm ~/Library/Application\ Support/PersonalFlow/database-dev.db
npm run migration:up
```

**SQLITE_LOCKED**: Use singleton database instance
```typescript
const db = DatabaseManager.getInstance(); // Correct
```

**Slow queries (>100ms)**: Verify indexes exist
```bash
sqlite3 database.db "PRAGMA index_list('entities');"
```

---

→ **Return to**: [Main CLAUDE.md](/CLAUDE.md)
→ **See also**: [Backend Guide](/backend/CLAUDE.md) | [Frontend Guide](/frontend/CLAUDE.md)
