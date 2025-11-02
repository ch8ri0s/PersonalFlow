#!/usr/bin/env node

/**
 * Knowledge Graph Migration Runner
 * 
 * This script runs the knowledge graph database migration and data migration
 * 
 * Usage:
 *   npm run migrate:knowledge-graph
 *   or
 *   node scripts/migrate-knowledge-graph.js
 */

import { join } from 'path';
import { DatabaseService } from '../src/services/DatabaseService.js';
import { logger } from '../src/utils/logger.js';

async function main() {
  console.log('🧠 Knowledge Graph Migration (DEPRECATED)\n');
  console.log('⚠️  This script is deprecated and has been removed.');
  console.log('');
  console.log('The Knowledge Graph migration is now handled by managed migrations.');
  console.log('');
  console.log('To run migrations, use:');
  console.log('  npm run migration:up');
  console.log('');
  console.log('The legacy knowledgeGraphMigrator has been removed due to schema');
  console.log('mismatches (it referenced non-existent entity_relations table).');
  console.log('');
  console.log('All data migration should now be handled through the managed');
  console.log('migration system in src/database/migrations/\n');

  process.exit(0);
}

// Add to package.json scripts:
const packageJsonScript = {
  "migrate:knowledge-graph": "node --loader ts-node/esm scripts/migrate-knowledge-graph.js"
};

console.log('💡 Add this to your package.json scripts section:');
console.log(JSON.stringify(packageJsonScript, null, 2));
console.log('');

if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
