# Database Architecture - PersonalFlow CRM

## Overview

PersonalFlow uses SQLite as its embedded database with environment-specific database files for development, production, and testing.

## Database Paths

### Canonical Database Locations

#### Production
```
Path: ~/Library/Application Support/PersonalFlow/database.db
Extension: .db (canonical)
Size: ~800KB
Purpose: Production data storage
```

#### Development
```
Path: ~/Library/Application Support/PersonalFlow/database-dev.db
Extension: .db
Size: ~700KB
Purpose: Development/testing without affecting production data
```

#### Test
```
Path: :memory: (unit tests)
Path: /tmp/personalflow-test-{random}.db (integration tests)
Purpose: Isolated test data that auto-cleans
```

### Environment Detection

```typescript
// src/electron/appSetup.ts
const isDev = process.env.NODE_ENV !== 'production' || process.env.ELECTRON_DEV === 'true';
const dbName = isDev ? 'database-dev.db' : 'database.db';
```

**Environment Variables:**
- `NODE_ENV=development` → uses `database-dev.db`
- `NODE_ENV=production` → uses `database.db`
- `NODE_ENV=test` → uses `:memory:` or temp files
- `DB_PATH=/custom/path.db` → override for migrations

## Database Schema

### Knowledge Graph Tables

```sql
-- Core entity storage
CREATE TABLE entities (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,              -- Contact, Company, Email, Phone, etc.
  name TEXT,
  properties JSON,                 -- Flexible schema storage
  embedding BLOB,                  -- Vector embeddings for AI
  confidence REAL DEFAULT 1.0,
  source TEXT,
  created_at INTEGER DEFAULT (strftime('%s', 'now')),
  updated_at INTEGER DEFAULT (strftime('%s', 'now')),
  deleted_at INTEGER
);

-- Relationships between entities
CREATE TABLE relations (
  id TEXT PRIMARY KEY,
  from_entity_id TEXT NOT NULL,
  to_entity_id TEXT NOT NULL,
  relation_type TEXT NOT NULL,     -- has_email, works_at, tagged_with, etc.
  properties JSON,
  confidence REAL DEFAULT 1.0,
  created_at INTEGER DEFAULT (strftime('%s', 'now')),
  FOREIGN KEY (from_entity_id) REFERENCES entities(id),
  FOREIGN KEY (to_entity_id) REFERENCES entities(id)
);

-- Observations/metadata about entities
CREATE TABLE observations (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL,
  observation_type TEXT NOT NULL,
  value TEXT,
  confidence REAL DEFAULT 1.0,
  source TEXT,
  created_at INTEGER DEFAULT (strftime('%s', 'now')),
  FOREIGN KEY (entity_id) REFERENCES entities(id)
);

-- Full-text search index
CREATE VIRTUAL TABLE entities_fts USING fts5(
  name,
  properties,
  content='entities',
  content_rowid='rowid'
);

-- Migration tracking
CREATE TABLE migrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  executed_at INTEGER DEFAULT (strftime('%s', 'now'))
);

-- Workflow execution tracking
CREATE TABLE workflow_executions (
  id TEXT PRIMARY KEY,
  workflow_name TEXT NOT NULL,
  status TEXT NOT NULL,
  input JSON,
  output JSON,
  error TEXT,
  started_at INTEGER,
  completed_at INTEGER
);
```

## Configuration Architecture

### Single Source of Truth Pattern

```typescript
// src/electron/appSetup.ts - CANONICAL PATH CONFIGURATION
export const paths: ApplicationPaths = {
  get userDataPath() {
    return app.getPath('userData');
  },
  get dbPath() {
    const isDev = process.env.NODE_ENV === 'development';
    const dbName = isDev ? 'database-dev.db' : 'database.db';
    return join(this.userDataPath, dbName);
  },
  // ... other paths
};
```

### All Services Import From appSetup

```typescript
// ✅ CORRECT - Import canonical path
import { paths } from '../electron/appSetup';
const dbPath = paths.dbPath;

// ❌ INCORRECT - Hardcoded path
const dbPath = path.join(app.getPath('userData'), 'database.sqlite');
```

## Database Service Architecture

### MainDatabaseService

The central database service used by all 7 Knowledge Graph services:

```typescript
export class MainDatabaseService {
  private db: Database.Database | null = null;
  private dbPath: string;

  constructor(dbPath?: string) {
    // Use injected path or canonical default
    this.dbPath = dbPath || paths.dbPath;
  }

  async initialize(): Promise<void> {
    this.db = new Database(this.dbPath);
    this.db.pragma('journal_mode = WAL');  // Write-Ahead Logging
    this.db.pragma('foreign_keys = ON');   // Referential integrity
  }
}
```

### Service Dependency Injection

```typescript
// src/electron/serviceManager.ts
export async function initializeServices(): Promise<Services> {
  // Single database instance
  const db = new MainDatabaseService(paths.dbPath);
  await db.initialize();

  // Inject into all 7 KG services
  const kgEntityService = new EntityService(db);
  const kgRelationshipService = new RelationshipService(db);
  const kgSearchService = new SearchService(db);
  const kgIntelligenceService = new IntelligenceService(db);
  const kgWorkflowService = new WorkflowService(db);
  const kgSettingsService = new SettingsService(db);
  const kgUserService = new UserService(db);

  return {
    db,
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    kgIntelligenceService,
    kgWorkflowService,
    kgSettingsService,
    kgUserService,
  };
}
```

## Database Operations

### WAL Mode (Write-Ahead Logging)

**Benefits:**
- Concurrent reads while writing
- Better performance for writes
- Crash-safe transactions

**Files Created:**
- `database.db` - Main database file
- `database.db-shm` - Shared memory file (WAL index)
- `database.db-wal` - Write-ahead log (pending changes)

**Checkpoint Strategy:**
```typescript
// On graceful shutdown
await db.run('PRAGMA wal_checkpoint(TRUNCATE)');
await db.close();
```

### Transaction Management

```typescript
// Single service transaction
await entityService.createEntity('Contact', data);

// Cross-service transaction (future enhancement)
await db.transaction(async () => {
  const contact = await entityService.createEntity('Contact', data);
  const email = await entityService.createEntity('Email', emailData);
  await relationshipService.createRelation(contact.id, email.id, 'has_email');
});
```

## Migration Management

### Running Migrations

```bash
# Check pending migrations
npm run migration:pending

# Run migrations
npm run migration:up

# Rollback last migration
npm run migration:down

# Create new migration
npm run migration:create my-migration-name
```

### Migration CLI Configuration

```typescript
// src/database/migrationCli.ts
const dbPath = process.env.DB_PATH || paths.dbPath;
```

**Environment Variable Override:**
```bash
# Target specific database
DB_PATH=/path/to/custom/database.db npm run migration:up

# Target production (explicit)
DB_PATH=~/Library/Application\ Support/PersonalFlow/database.db npm run migration:up

# Target development (explicit)
DB_PATH=~/Library/Application\ Support/PersonalFlow/database-dev.db npm run migration:up
```

## Testing Strategy

### Unit Tests
```typescript
// Use in-memory database
const testDb = new MainDatabaseService(':memory:');
await testDb.initialize();
```

### Integration Tests
```typescript
// Use temporary file with cleanup
import { tmpdir } from 'os';
import { join } from 'path';

const testDbPath = join(tmpdir(), `test-${Date.now()}-${process.pid}.db`);
const testDb = new MainDatabaseService(testDbPath);

afterAll(async () => {
  await testDb.close();
  fs.unlinkSync(testDbPath);
});
```

### Test Database Location
```
Path: /Users/olivier/Projects/PersonalFlow/test-data/test.db
Purpose: Clean KG-first database with test seed data
Seed Script: src/database/seeds/test-seed.ts
Note: Should be in .gitignore
```

### Test Database Seeding
```bash
# Create and seed test database
npm run test:seed

# Or manually
TEST_DB_PATH=test-data/test.db npm run migration:up
TEST_DB_PATH=test-data/test.db npx ts-node src/database/seeds/test-seed.ts
```

**Test Seed Data Includes:**
- 4 contacts (including Roger Federer/Fedrer duplicates)
- 2 companies (Test Corp, Acme Inc)
- 5 emails with relations
- 3 phones with relations
- 4 tags (VIP, Engineer, Manager, Athlete)
- Tag and employment relationships

## Backup Strategy

### Automatic Backups

```
Path: ~/Library/Application Support/PersonalFlow/backups/
Format: database-backup-{timestamp}.db
Retention: Last 10 backups
```

### Manual Backup

```bash
# Backup production database
cp ~/Library/Application\ Support/PersonalFlow/database.db \
   ~/Library/Application\ Support/PersonalFlow/backups/manual-backup-$(date +%Y%m%d).db

# Backup development database
cp ~/Library/Application\ Support/PersonalFlow/database-dev.db \
   ~/Library/Application\ Support/PersonalFlow/backups/dev-backup-$(date +%Y%m%d).db
```

## Database Health Monitoring

### Integrity Check
```sql
PRAGMA integrity_check;
```

### WAL Status
```sql
PRAGMA wal_checkpoint(FULL);
```

### Database Size
```sql
SELECT
  page_count * page_size / 1024.0 / 1024.0 AS size_mb
FROM pragma_page_count(), pragma_page_size();
```

### Entity Counts
```sql
SELECT type, COUNT(*) as count
FROM entities
WHERE deleted_at IS NULL
GROUP BY type
ORDER BY count DESC;
```

## Known Issues & Resolutions

### Issue: Multiple Database Files

**Problem:** Code previously referenced both `database.db` and `database.sqlite`

**Root Cause:**
- `appSetup.ts` uses `.db` extension
- `serviceManager.ts` and `MainDatabaseService.ts` hardcoded `.sqlite`
- Data fragmented across two files

**Resolution:**
- Standardized on `.db` extension (see commit 5304307)
- Fixed `serviceManager.ts` to import from `appSetup.ts`
- Updated `MainDatabaseService.ts` default path
- Legacy `database.sqlite` retained for migration only

**Cleanup:**
```bash
# After verifying database.db is authoritative
mv database.sqlite database.sqlite.old
```

### Issue: Case-Sensitive Paths

**Problem:** Migration CLI used lowercase `personalflow` instead of `PersonalFlow`

**Resolution:**
```typescript
// Fixed in src/database/migrationCli.ts (commit: migrationCli.ts:18-26)
const dbPath = process.env.DB_PATH || join(
  homedir(),
  'Library',
  'Application Support',
  'PersonalFlow',  // ✅ Correct casing
  'database.db'
);
```

### Issue: DEV Database Migration Created Extra Entities

**Problem:** Migration created 57 Contact entities instead of expected 19

**Root Cause:** Entities table contained existing data before migration

**Resolution:**
- Migration script correctly migrated 19 contacts from legacy tables
- Extra entities were pre-existing in the entities table
- All legacy tables successfully dropped after migration

## Security Considerations

### File Permissions
```bash
# Database files should be user-readable/writable only
chmod 600 ~/Library/Application\ Support/PersonalFlow/*.db
```

### Encryption at Rest
- SQLite database files are NOT encrypted by default
- macOS FileVault provides disk-level encryption
- Future: Consider SQLCipher for application-level encryption

### SQL Injection Prevention
```typescript
// ✅ CORRECT - Parameterized queries
db.prepare('SELECT * FROM entities WHERE id = ?').get(id);

// ❌ INCORRECT - String concatenation
db.prepare(`SELECT * FROM entities WHERE id = '${id}'`).get();
```

## Performance Optimization

### Indexes
```sql
-- Entity lookup by type
CREATE INDEX idx_entities_type ON entities(type);

-- Entity lookup by type and name
CREATE INDEX idx_entities_type_name ON entities(type, name);

-- Relationship traversal
CREATE INDEX idx_relations_from ON relations(from_entity_id);
CREATE INDEX idx_relations_to ON relations(to_entity_id);
CREATE INDEX idx_relations_type ON relations(relation_type);

-- Full-text search
CREATE VIRTUAL TABLE entities_fts USING fts5(...);
```

### Query Optimization
```typescript
// Use prepared statements for repeated queries
const getEntityStmt = db.prepare('SELECT * FROM entities WHERE id = ?');
const entities = ids.map(id => getEntityStmt.get(id));

// Use transactions for bulk operations
db.transaction(() => {
  for (const entity of entities) {
    insertStmt.run(entity);
  }
})();
```

## Troubleshooting

### Database Locked Error
```
Error: database is locked
```

**Causes:**
- Multiple processes accessing same database
- Long-running transaction blocking writes
- WAL checkpoint in progress

**Solutions:**
```typescript
// Increase busy timeout
db.pragma('busy_timeout = 5000');

// Check for stuck transactions
db.pragma('wal_checkpoint(RESTART)');
```

### Migration Failures
```bash
# Check migration status
npm run migration:pending

# View migration history
sqlite3 database.db "SELECT * FROM migrations ORDER BY executed_at DESC"

# Manual rollback if needed
sqlite3 database.db "DELETE FROM migrations WHERE name = 'problematic-migration'"
```

### Data Recovery
```bash
# Export all data to SQL
sqlite3 database.db .dump > backup.sql

# Restore from SQL
sqlite3 new-database.db < backup.sql

# Export entities to JSON
sqlite3 database.db "SELECT json_group_array(json_object(
  'id', id, 'type', type, 'name', name, 'properties', properties
)) FROM entities" > entities.json
```

## References

- SQLite Documentation: https://www.sqlite.org/docs.html
- WAL Mode: https://www.sqlite.org/wal.html
- FTS5: https://www.sqlite.org/fts5.html
- Better-SQLite3: https://github.com/WiseLibs/better-sqlite3
- Electron userData: https://www.electronjs.org/docs/latest/api/app#appgetpathname

---

**Last Updated:** 2025-09-27
**Reviewed By:** architect-review agent
**Status:** Active