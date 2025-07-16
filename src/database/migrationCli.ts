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
import Database from 'better-sqlite3';
import { createMigrator, createMigrationFile } from './migrationConfig.js';
import { logger } from '../utils/logger.js';

const dbPath = 
  process.env.DB_PATH || join(process.cwd(), 'userData', 'database.db');

/**
 * Main CLI entry point
 */
async function main() {
  const command = process.argv[2];
  const args = process.argv.slice(3);

  if (!command) {
    console.error('No command specified');
    printUsage();
    process.exit(1);
  }

  try {
    // Connect to the database directly, without encryption for CLI purposes
    // In production environment, you'd want to use the DatabaseService properly
    const db = new Database(dbPath);
    const migrator = createMigrator(db);

    switch (command) {
      case 'create': {
        if (args.length === 0) {
          console.error('Migration name is required');
          printUsage();
          process.exit(1);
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
        console.error(`Unknown command: ${command}`);
        printUsage();
        process.exit(1);
    }

    // Close the database connection
    db.close();
  } catch (error) {
    console.error('Error:', error);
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

// Run the CLI
main().catch((error) => {
  console.error('Unhandled error:', error);
  process.exit(1);
});
