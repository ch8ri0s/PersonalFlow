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
import { join } from 'path';
import * as Database from 'better-sqlite3';
import { createMigrator, createMigrationFile } from './migrationConfig';
import { safeExecute, createFailureResult } from '../utils/modernErrorHandling';

const dbPath = 
  process.env.DB_PATH || join(process.cwd(), 'userData', 'database.db');

/**
 * Main CLI entry point
 */
async function main() {
  const result = await safeExecute(async () => {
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
  }, {
    service: 'MigrationCLI',
    operation: 'initialize'
  });

  if (!result.success) {
    console.error('Initialization failed:', result.error);
    printUsage();
    process.exit(1);
  }

  const { command, args, db, migrator } = result.data!;

  const commandResult = await safeExecute(async () => {

    switch (command) {
      case 'create': {
        if (args.length === 0) {
          throw new Error('Migration name is required');
        }
        const name = args[0];
        const migrationPath = createMigrationFile(name);
        console.log(`Created migration: ${migrationPath}`);
        break;
      }

      case 'up': {
        console.log('Running pending migrations...');
        const results = await migrator.up();
        if (results.length === 0) {
          console.log('No migrations to run');
        } else {
          console.log(`Ran ${results.length} migrations:`);
          results.forEach((migration) => console.log(`- ${migration.name}`));
        }
        break;
      }

      case 'down': {
        console.log('Reverting last migration...');
        const downResult = await migrator.down();
        if (downResult.length === 0) {
          console.log('No migrations to revert');
        } else {
          console.log(`Reverted: ${downResult[0].name}`);
        }
        break;
      }

      case 'pending': {
        console.log('Pending migrations:');
        const pending = await migrator.pending();
        if (pending.length === 0) {
          console.log('No pending migrations');
        } else {
          pending.forEach((migration) => console.log(`- ${migration.name}`));
        }
        break;
      }

      case 'executed': {
        console.log('Executed migrations:');
        const executed = await migrator.executed();
        if (executed.length === 0) {
          console.log('No executed migrations');
        } else {
          executed.forEach((name) => console.log(`- ${name}`));
        }
        break;
      }

      default:
        throw new Error(`Unknown command: ${command}`);
    }

    // Close the database connection
    db.close();
  }, {
    service: 'MigrationCLI',
    operation: 'executeCommand'
  });

  if (!commandResult.success) {
    console.error('Command failed:', commandResult.error);
    if (commandResult.error?.includes('Migration name is required') || commandResult.error?.includes('Unknown command')) {
      printUsage();
    }
    process.exit(1);
  }
}

/**
 * Prints usage information
 */
function printUsage() {
  console.log(`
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
  console.error('Unhandled error:', error instanceof Error ? error.message : String(error));
  process.exit(1);
});
