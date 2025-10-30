/**
 * Migration Generator
 *
 * Generates database migration files with timestamp
 */

const fs = require('fs');
const path = require('path');

function generateMigration(args) {
  if (args.length === 0) {
    throw new Error('Migration description is required. Usage: npm run generate migration <description>');
  }

  const description = args.join('-');
  const timestamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0];
  const fileName = `${timestamp}-${description}.ts`;

  const migrationsPath = path.join(process.cwd(), 'src', 'database', 'migrations');

  if (!fs.existsSync(migrationsPath)) {
    fs.mkdirSync(migrationsPath, { recursive: true });
  }

  const migrationPath = path.join(migrationsPath, fileName);

  const template = generateMigrationTemplate(description, timestamp);

  fs.writeFileSync(migrationPath, template, 'utf8');

  console.log(`✨ Created migration: ${migrationPath}`);
  console.log(`\nNext steps:`);
  console.log(`1. Implement up() and down() methods in ${fileName}`);
  console.log(`2. Test migration: npm run migration:up`);
  console.log(`3. Test rollback: npm run migration:down`);
  console.log(`4. Commit the migration file`);
}

function generateMigrationTemplate(description, timestamp) {
  const migrationName = description
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join('');

  return `/**
 * Migration: ${description}
 *
 * Generated: ${new Date().toISOString()}
 */

import type { Database } from 'better-sqlite3';

export const migrationId = '${timestamp}';
export const migrationName = '${description}';

/**
 * Apply migration
 */
export function up(db: Database): void {
  console.log(\`Running migration: \${migrationName}\`);

  // TODO: Implement migration logic here
  //
  // Examples:
  //
  // 1. Create table:
  // db.exec(\`
  //   CREATE TABLE example (
  //     id TEXT PRIMARY KEY,
  //     name TEXT NOT NULL,
  //     created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  //   )
  // \`);
  //
  // 2. Add column:
  // db.exec(\`
  //   ALTER TABLE entities
  //   ADD COLUMN new_field TEXT
  // \`);
  //
  // 3. Create index:
  // db.exec(\`
  //   CREATE INDEX idx_entities_new_field
  //   ON entities(new_field)
  // \`);
  //
  // 4. Data migration:
  // const stmt = db.prepare(\`
  //   UPDATE entities
  //   SET new_field = ?
  //   WHERE id = ?
  // \`);
  //
  // const entities = db.prepare('SELECT id FROM entities').all();
  // for (const entity of entities) {
  //   stmt.run('default_value', entity.id);
  // }

  throw new Error('Migration not implemented yet');
}

/**
 * Rollback migration
 */
export function down(db: Database): void {
  console.log(\`Rolling back migration: \${migrationName}\`);

  // TODO: Implement rollback logic here
  //
  // Examples:
  //
  // 1. Drop table:
  // db.exec('DROP TABLE IF EXISTS example');
  //
  // 2. Remove column (SQLite limitation - requires table recreation):
  // db.exec(\`
  //   BEGIN TRANSACTION;
  //
  //   CREATE TABLE entities_backup AS
  //   SELECT id, name, created_at
  //   FROM entities;
  //
  //   DROP TABLE entities;
  //
  //   ALTER TABLE entities_backup RENAME TO entities;
  //
  //   COMMIT;
  // \`);
  //
  // 3. Drop index:
  // db.exec('DROP INDEX IF EXISTS idx_entities_new_field');
  //
  // 4. Reverse data migration:
  // db.exec(\`
  //   UPDATE entities
  //   SET new_field = NULL
  // \`);

  throw new Error('Rollback not implemented yet');
}

/**
 * Migration metadata
 */
export const metadata = {
  id: migrationId,
  name: migrationName,
  description: '${description.replace(/-/g, ' ')}',
  timestamp: '${timestamp}',
  createdAt: new Date('${new Date().toISOString()}'),
};
`;
}

module.exports = generateMigration;
