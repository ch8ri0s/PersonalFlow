#!/usr/bin/env node

/**
 * Run Reset Migration Script
 * Runs only the database reset migration to establish the new schema
 */

const { execSync } = require('child_process');
const path = require('path');

console.log('🔄 Running database reset migration...');

try {
  // Set environment to skip all migrations except the reset one
  process.env.RESET_MIGRATION_ONLY = '1';
  
  // Run the migration CLI directly with our reset migration
  const migrationPath = path.join(__dirname, '..', 'src', 'database', 'migrations', '20250731000000-reset-to-graph-schema.ts');
  const cliPath = path.join(__dirname, '..', 'src', 'database', 'migrationCli.ts');
  
  console.log('📋 Executing reset migration...');
  
  execSync(`npx ts-node --transpile-only "${cliPath}" up --to 20250731000000-reset-to-graph-schema.ts`, {
    stdio: 'inherit',
    cwd: path.join(__dirname, '..')
  });
  
  console.log('');
  console.log('✅ Database reset migration completed successfully!');
  console.log('');
  console.log('Your database now uses the latest graph-ready schema from the DBML specification.');
  
} catch (error) {
  console.error('❌ Migration failed:', error.message);
  process.exit(1);
}