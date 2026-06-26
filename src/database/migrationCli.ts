// SPDX-License-Identifier: EUPL-1.2
/**
 * Command-line tool for managing database migrations.
 *
 * Usage:
 *   npm run migration:create <migration-name>
 *   npm run migration:up
 *   npm run migration:down
 *   npm run migration:pending
 *   npm run migration:executed
 */
import { join } from 'node:path';
import { homedir } from 'node:os';
import * as Database from 'better-sqlite3-multiple-ciphers';
import { createMigrator, createMigrationFile } from './migrationConfig';
import { safeExecute } from '../utils/modernErrorHandling';
import { logger } from '../utils/logger';

const dbPath =
  process.env.DB_PATH ||
  join(
    homedir(),
    'Library',
    'Application Support',
    'PersonalFlow',
    'database.db'
  );

/**
 * Get the migration database path (respects DB_PATH override)
 * Exported for testing purposes
 */
export function getMigrationDbPath(): string {
  return (
    process.env.DB_PATH ||
    join(
      homedir(),
      'Library',
      'Application Support',
      'PersonalFlow',
      'database.db'
    )
  );
}

/**
 * Main CLI entry point
 */
async function main() {
  const result = await safeExecute(
    async () => {
      const command = process.argv[2];
      const args = process.argv.slice(3);

      if (!command) {
        throw new Error('No command specified');
      }

      // Connect to the database directly, without encryption for CLI purposes
      // In production environment, you'd want to use the DatabaseService properly
      const db = new (Database as any)(dbPath);
      const migrator = createMigrator(db);

      return { command, args, db, migrator };
    },
    {
      service: 'MigrationCLI',
      operation: 'initialize',
    }
  );

  if (!result.success) {
    logger.error('Initialization failed:', { error: result.error });
    printUsage();
    process.exit(1);
  }

  const { command, args, migrator } = result.data!;

  const commandResult = await safeExecute(
    async () => {
      switch (command) {
        case 'create':
          return handleCreateCommand(args);
        case 'up':
          return handleUpCommand(migrator);
        case 'down':
          return handleDownCommand(migrator);
        case 'pending':
          return handlePendingCommand(migrator);
        case 'executed':
          return handleExecutedCommand(migrator);
        default:
          throw new Error(`Unknown command: ${command}`);
      }
    },
    {
      service: 'MigrationCLI',
      operation: 'executeCommand',
    }
  );

  if (!commandResult.success) {
    logger.error('Command failed:', { error: commandResult.error });
    if (
      commandResult.error?.includes('Migration name is required') ||
      commandResult.error?.includes('Unknown command')
    ) {
      printUsage();
    }
    process.exit(1);
  }
}

/**
 * Handle create migration command
 */
function handleCreateCommand(args: string[]): void {
  if (args.length === 0) {
    throw new Error('Migration name is required');
  }
  const name = args[0];
  const migrationPath = createMigrationFile(name);
  logger.info(`Created migration: ${migrationPath}`);
}

/**
 * Handle up migration command
 */
async function handleUpCommand(migrator: any): Promise<void> {
  logger.info('Running pending migrations...');
  const results = await migrator.up();
  if (results.length === 0) {
    logger.info('No migrations to run');
  } else {
    logger.info(`Ran ${results.length} migrations:`);
    results.forEach((migration: any) => logger.info(`- ${migration.name}`));
  }
}

/**
 * Handle down migration command
 */
async function handleDownCommand(migrator: any): Promise<void> {
  logger.info('Reverting last migration...');
  const downResult = await migrator.down();
  if (downResult.length === 0) {
    logger.info('No migrations to revert');
  } else {
    logger.info(`Reverted: ${downResult[0].name}`);
  }
}

/**
 * Handle pending migrations command
 */
async function handlePendingCommand(migrator: any): Promise<void> {
  logger.info('Pending migrations:');
  const pending = await migrator.pending();
  if (pending.length === 0) {
    logger.info('No pending migrations');
  } else {
    pending.forEach((migration: any) => logger.info(`- ${migration.name}`));
  }
}

/**
 * Handle executed migrations command
 */
async function handleExecutedCommand(migrator: any): Promise<void> {
  logger.info('Executed migrations:');
  const executed = await migrator.executed();
  if (executed.length === 0) {
    logger.info('No executed migrations');
  } else {
    executed.forEach((name: string) => logger.info(`- ${name}`));
  }
}

/**
 * Prints usage information
 */
function printUsage() {
  logger.info(`
  Migration CLI Usage:
    npm run migration:create <migration-name>  - Create a new migration file
    npm run migration:up                       - Run all pending migrations
    npm run migration:down                     - Revert the most recent migration
    npm run migration:pending                  - List pending migrations
    npm run migration:executed                 - List executed migrations
  `);
}

// Run the CLI with modern error handling
main().catch((error) => {
  logger.error('Unhandled error:', {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exit(1);
});
