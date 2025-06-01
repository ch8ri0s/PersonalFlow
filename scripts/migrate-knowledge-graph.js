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
import { runKnowledgeGraphMigration } from '../src/database/knowledgeGraphMigrator.js';
import { logger } from '../src/utils/logger.js';

async function main() {
  console.log('🧠 Starting Knowledge Graph Migration...\n');
  
  try {
    // Initialize database service
    const dbService = new DatabaseService();
    await dbService.initialize();
    
    console.log('✅ Database service initialized');
    
    // First, run the schema migration (should already be done via normal migration process)
    console.log('📋 Schema migration should be run first via: npm run migration:up');
    console.log('    This creates the entities, observations, and relations tables\n');
    
    // Run the data migration
    console.log('🔄 Starting data migration...');
    await runKnowledgeGraphMigration(dbService);
    
    console.log('\n🎉 Knowledge Graph Migration completed successfully!');
    console.log('\nNext steps:');
    console.log('  1. Implement the KnowledgeGraphService');
    console.log('  2. Enhance AI services to extract observations');  
    console.log('  3. Update relationship graph to use new entities');
    console.log('  4. Add knowledge graph features to UI\n');
    
  } catch (error) {
    console.error('❌ Knowledge Graph Migration failed:', error);
    process.exit(1);
  }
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
