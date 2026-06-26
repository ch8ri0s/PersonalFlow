// SPDX-License-Identifier: EUPL-1.2
import { Umzug } from 'umzug';
import * as path from 'node:path';
import * as fs from 'node:fs';
import type BetterSqlite3 from 'better-sqlite3';
import { logger } from '../utils/logger';

// Type alias for the database
type Database = BetterSqlite3.Database;

// Simple logger to avoid circular dependencies
const simpleLogger = {
  info: (message: string, ...args: any[]) =>
    logger.info(`[INFO] ${message}`, ...args),
  warn: (message: string, ...args: any[]) =>
    logger.warn(`[WARN] ${message}`, ...args),
  error: (message: string, ...args: any[]) =>
    logger.error(`[ERROR] ${message}`, ...args),
  debug: (message: string, ...args: any[]) =>
    logger.debug(`[DEBUG] ${message}`, ...args),
};

/**
 * A custom storage implementation for Umzug that uses better-sqlite3
 */
class BetterSqliteStorage {
  private db: Database;
  private tableName: string;

  constructor(db: Database, tableName: string = 'migrations') {
    this.db = db;
    this.tableName = tableName;
    this.ensureMigrationTable();
  }

  private ensureMigrationTable(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS ${this.tableName} (
        name TEXT PRIMARY KEY,
        executed_at TEXT NOT NULL
      )
    `);
  }

  async logMigration({ name }: { name: string }): Promise<void> {
    try {
      const stmt = this.db.prepare(`
        INSERT INTO ${this.tableName} (name, executed_at) 
        VALUES (?, ?)
      `);
      stmt.run(name, new Date().toISOString());
      simpleLogger.info(`Migration logged: ${name}`);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      simpleLogger.error(`Failed to log migration: ${name}`, errorMessage);
      throw error;
    }
  }

  async unlogMigration({ name }: { name: string }): Promise<void> {
    try {
      const stmt = this.db.prepare(`
        DELETE FROM ${this.tableName}
        WHERE name = ?
      `);
      stmt.run(name);
      simpleLogger.info(`Migration unlogged: ${name}`);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      simpleLogger.error(`Failed to unlog migration: ${name}`, errorMessage);
      throw error;
    }
  }

  async executed(): Promise<string[]> {
    try {
      const stmt = this.db.prepare(`
        SELECT name FROM ${this.tableName}
        ORDER BY executed_at
      `);
      const rows = stmt.all() as { name: string }[];
      // Normalize extensions: Electron records .ts, compiled MCP uses .js.
      // Return both variants so umzug matches either file extension.
      const names = new Set<string>();
      for (const row of rows) {
        names.add(row.name);
        if (row.name.endsWith('.ts')) {
          names.add(row.name.replace(/\.ts$/, '.js'));
        } else if (row.name.endsWith('.js')) {
          names.add(row.name.replace(/\.js$/, '.ts'));
        }
      }
      return Array.from(names);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      simpleLogger.error('Failed to get executed migrations', errorMessage);
      throw error;
    }
  }
}

/**
 * Get the appropriate migrations directory path and file glob pattern.
 * Handles dev (TypeScript source), compiled MCP (dist-mcp), and packaged app scenarios.
 */
function getMigrationsConfig(): { dir: string; glob: string } {
  const selfDir = __dirname;

  // Packaged Electron app — migrations are shipped as .ts files in asar
  // __dirname is .../app.asar/dist-electron/main, migrations are at .../app.asar/src/database/migrations
  if (selfDir.includes('dist-electron')) {
    const appRoot = selfDir.replace(/dist-electron.*$/, '');
    const migrationsDir = path.join(appRoot, 'src', 'database', 'migrations');
    // In packaged apps, migrations may not be importable (no ts-node).
    // If the directory doesn't exist, return it anyway — createMigrator
    // will handle the missing dir gracefully (no pending migrations).
    return { dir: migrationsDir, glob: '*.ts' };
  }

  // Compiled MCP (dist-mcp) — migrations are compiled .js files next to this file
  if (selfDir.includes('dist-mcp') || selfDir.includes('dist/')) {
    return { dir: path.join(selfDir, 'migrations'), glob: '*.js' };
  }

  // Dev/CLI mode — use TypeScript source files from project root
  const projectRoot = process.cwd();
  return {
    dir: path.join(projectRoot, 'src', 'database', 'migrations'),
    glob: '*.ts',
  };
}

/**
 * Create an Umzug instance configured for better-sqlite3
 *
 * @param db The better-sqlite3 database instance
 * @returns An Umzug instance configured for the project
 */
export function createMigrator(db: Database) {
  const { dir: migrationsDir, glob: migrationGlob } = getMigrationsConfig();

  // If migrations directory doesn't exist (e.g. packaged app), no migrations to run
  if (!fs.existsSync(migrationsDir)) {
    simpleLogger.info(
      `Migrations directory not found: ${migrationsDir} — skipping`
    );
  }

  // Load migration module: use require() for compiled CJS (.js), import() for TS source
  const loadMigration = async (migrationPath: string) => {
    if (migrationPath.endsWith('.js')) {
      return require(migrationPath);
    }
    const migrationUrl = `file://${migrationPath}`;
    return import(migrationUrl);
  };

  return new Umzug({
    migrations: {
      glob: [migrationGlob, { cwd: migrationsDir }],
      resolve: (params) => {
        return {
          name: params.name,
          up: async () => {
            simpleLogger.info(`Running migration up: ${params.name}`);
            try {
              const migrationPath = path.join(migrationsDir, params.name);
              const migration = await loadMigration(migrationPath);

              const upFn =
                typeof migration.up === 'function'
                  ? migration.up
                  : typeof migration.default?.up === 'function'
                    ? migration.default.up
                    : null;

              if (!upFn) {
                const error = new Error(
                  `Migration ${params.name} does not have an up function`
                );
                simpleLogger.error(
                  'Migration validation failed:',
                  error.message
                );
                throw error;
              }

              // Wrap in transaction for atomicity
              // NOTE: Migration functions must NOT start their own transactions
              // (SQLite does not support nested transactions via BEGIN)
              db.exec('BEGIN');
              try {
                await upFn(db);
                db.exec('COMMIT');
              } catch (txError) {
                db.exec('ROLLBACK');
                throw txError;
              }
            } catch (error) {
              const errorMessage =
                error instanceof Error ? error.message : String(error);
              simpleLogger.error(
                `Failed to load migration ${params.name}:`,
                errorMessage
              );
              throw error;
            }
          },
          down: async () => {
            simpleLogger.info(`Running migration down: ${params.name}`);
            try {
              const migrationPath = path.join(migrationsDir, params.name);
              const migration = await loadMigration(migrationPath);

              const downFn =
                typeof migration.down === 'function'
                  ? migration.down
                  : typeof migration.default?.down === 'function'
                    ? migration.default.down
                    : null;

              if (!downFn) {
                const error = new Error(
                  `Migration ${params.name} does not have a down function`
                );
                simpleLogger.error(
                  'Migration validation failed:',
                  error.message
                );
                throw error;
              }

              // Wrap in transaction for atomicity
              // NOTE: Migration functions must NOT start their own transactions
              // (SQLite does not support nested transactions via BEGIN)
              db.exec('BEGIN');
              try {
                await downFn(db);
                db.exec('COMMIT');
              } catch (txError) {
                db.exec('ROLLBACK');
                throw txError;
              }
            } catch (error) {
              const errorMessage =
                error instanceof Error ? error.message : String(error);
              simpleLogger.error(
                `Failed to load migration ${params.name}:`,
                errorMessage
              );
              throw error;
            }
          },
        };
      },
    },
    storage: new BetterSqliteStorage(db),
    logger: {
      info: (message) => simpleLogger.info(String(message)),
      warn: (message) => simpleLogger.warn(String(message)),
      error: (message) => simpleLogger.error(String(message)),
      debug: (message) => simpleLogger.debug(String(message)),
    },
  });
}

/**
 * Generate a timestamped migration filename
 *
 * @param name The descriptive name of the migration
 * @returns A timestamped filename for the migration
 */
export function generateMigrationName(name: string): string {
  const timestamp = new Date()
    .toISOString()
    .replace(/[^0-9]/g, '')
    .slice(0, 14);

  return `${timestamp}-${name}.ts`;
}

/**
 * Creates a new migration file
 *
 * @param name The descriptive name of the migration
 * @returns The path to the created migration file
 */
export function createMigrationFile(name: string): string {
  // Validate migration name
  if (!name || typeof name !== 'string' || name.trim().length === 0) {
    const error = new Error(
      'Migration name is required and must be a non-empty string'
    );
    simpleLogger.error('Migration creation failed:', error.message);
    throw error;
  }

  // Sanitize migration name
  const sanitizedName = name.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  if (sanitizedName !== name.trim()) {
    simpleLogger.warn(
      `Migration name sanitized from '${name}' to '${sanitizedName}'`
    );
  }

  const { dir: migrationsDir } = getMigrationsConfig();

  // Ensure migrations directory exists
  if (!fs.existsSync(migrationsDir)) {
    fs.mkdirSync(migrationsDir, { recursive: true });
  }

  const filename = generateMigrationName(sanitizedName);
  const filePath = path.join(migrationsDir, filename);

  // Check if file already exists
  if (fs.existsSync(filePath)) {
    const error = new Error(`Migration file already exists: ${filename}`);
    simpleLogger.error('Migration creation failed:', error.message);
    throw error;
  }

  const template = `/**
 * Migration: ${name}
 * Created at: ${new Date().toISOString()}
 *
 * IMPORTANT: Never use SELECT * in data migration queries.
 * Always list columns explicitly to prevent column count mismatches.
 * For table recreation, prefer the safeTableRecreate helper from migrationHelpers.ts.
 */
import type BetterSqlite3 from 'better-sqlite3';

type Database = BetterSqlite3.Database;

export async function up(db: Database): Promise<void> {
  // Implement schema changes for migration up
  db.exec(\`
    -- Add your SQL statements here
  \`);
}

export async function down(db: Database): Promise<void> {
  // Implement schema changes for migration down (reverting the up changes)
  db.exec(\`
    -- Add your SQL statements here to revert the changes
  \`);
}
`;

  fs.writeFileSync(filePath, template);
  simpleLogger.info(`Created migration file: ${filePath}`);
  return filePath;
}
