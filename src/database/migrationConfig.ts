import { Umzug, SequelizeStorage } from 'umzug';
import path from 'path';
import fs from 'fs';
import { Database } from 'better-sqlite3';
import { logger } from '../utils/logger.js';
import { app } from 'electron';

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
      logger.info(`Migration logged: ${name}`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error(`Failed to log migration: ${name}`, { error: errorMessage });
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
      logger.info(`Migration unlogged: ${name}`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error(`Failed to unlog migration: ${name}`, { error: errorMessage });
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
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to get executed migrations', { error: errorMessage });
      throw error;
    }
  }
}

/**
 * Get the appropriate migrations directory path
 * Handles both development and packaged app scenarios
 */
function getMigrationsDirectory(): string {
  // Check if we're running from ASAR (packaged app)
  if (process.env.NODE_ENV === 'production' && __dirname.includes('app.asar')) {
    // In packaged app, migrations are unpacked to app.asar.unpacked
    const asarPath = __dirname.replace('app.asar', 'app.asar.unpacked');
    return path.join(asarPath, 'migrations');
  } else {
    // Development mode - use the source migrations directory
    return path.join(__dirname, 'migrations');
  }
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

  return new Umzug({
    migrations: {
      glob: ['*.ts', { cwd: migrationsDir }],
      resolve: (params) => {
        // Load the migration module
        const migration = require(path.join(migrationsDir, params.name));
        return {
          name: params.name,
          up: async () => {
            logger.info(`Running migration up: ${params.name}`);
            if (typeof migration.up === 'function') {
              return migration.up(db);
            }
            if (typeof migration.default?.up === 'function') {
              return migration.default.up(db);
            }
            throw new Error(
              `Migration ${params.name} does not have an up function`
            );
          },
          down: async () => {
            logger.info(`Running migration down: ${params.name}`);
            if (typeof migration.down === 'function') {
              return migration.down(db);
            }
            if (typeof migration.default?.down === 'function') {
              return migration.default.down(db);
            }
            throw new Error(
              `Migration ${params.name} does not have a down function`
            );
          },
        };
      },
    },
    storage: new BetterSqliteStorage(db),
    logger: {
      info: (message) => logger.info(String(message)),
      warn: (message) => logger.warn(String(message)),
      error: (message) => logger.error(String(message)),
      debug: (message) => logger.debug(String(message)),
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
  const migrationsDir = getMigrationsDirectory();

  // Ensure migrations directory exists
  if (!fs.existsSync(migrationsDir)) {
    fs.mkdirSync(migrationsDir, { recursive: true });
  }

  const filename = generateMigrationName(name);
  const filePath = path.join(migrationsDir, filename);

  const template = `/**
 * Migration: ${name}
 * Created at: ${new Date().toISOString()}
 */
import { Database } from 'better-sqlite3';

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
  logger.info(`Created migration file: ${filePath}`);
  return filePath;
}
