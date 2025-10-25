import { Umzug } from 'umzug';
import * as path from 'path';
import * as fs from 'fs';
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
      return rows.map((row) => row.name);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      simpleLogger.error('Failed to get executed migrations', errorMessage);
      throw error;
    }
  }
}

/**
 * Get the appropriate migrations directory path
 * Handles both development and packaged app scenarios
 */
function getMigrationsDirectory(): string {
  // Always use the project root + src/database/migrations for CLI
  const projectRoot = process.cwd();
  return path.join(projectRoot, 'src', 'database', 'migrations');
}

/**
 * Create an Umzug instance configured for better-sqlite3
 *
 * @param db The better-sqlite3 database instance
 * @returns An Umzug instance configured for the project
 */
export function createMigrator(db: Database) {
  const migrationsDir = getMigrationsDirectory();

  // Ensure migrations directory exists
  if (!fs.existsSync(migrationsDir)) {
    fs.mkdirSync(migrationsDir, { recursive: true });
  }

  // Register ts-node if not already registered (for loading .ts migrations)
  const tsNodeSymbol = Symbol.for('ts-node.register.instance');
  if (!(process as any)[tsNodeSymbol]) {
    try {
      require('ts-node').register({
        transpileOnly: true,
        compilerOptions: {
          module: 'commonjs',
        },
      });
      simpleLogger.info('ts-node registered for migrations');
    } catch {
      simpleLogger.warn(
        'ts-node not available, migrations must be pre-compiled'
      );
    }
  }

  return new Umzug({
    migrations: {
      glob: ['*.ts', { cwd: migrationsDir }],
      resolve: (params) => {
        return {
          name: params.name,
          up: async () => {
            simpleLogger.info(`Running migration up: ${params.name}`);
            try {
              // Try to load the migration module with error handling
              const migrationPath = path.join(migrationsDir, params.name);
              delete require.cache[require.resolve(migrationPath)];
              const migration = require(migrationPath);

              if (typeof migration.up === 'function') {
                return migration.up(db);
              }
              if (typeof migration.default?.up === 'function') {
                return migration.default.up(db);
              }
              const error = new Error(
                `Migration ${params.name} does not have an up function`
              );
              simpleLogger.error('Migration validation failed:', error.message);
              throw error;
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
              // Try to load the migration module with error handling
              const migrationPath = path.join(migrationsDir, params.name);
              delete require.cache[require.resolve(migrationPath)];
              const migration = require(migrationPath);

              if (typeof migration.down === 'function') {
                return migration.down(db);
              }
              if (typeof migration.default?.down === 'function') {
                return migration.default.down(db);
              }
              const error = new Error(
                `Migration ${params.name} does not have a down function`
              );
              simpleLogger.error('Migration validation failed:', error.message);
              throw error;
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

  const migrationsDir = getMigrationsDirectory();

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
