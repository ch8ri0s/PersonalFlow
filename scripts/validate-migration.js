#!/usr/bin/env node

/**
 * Validate database migration files
 * Ensures migrations follow PersonalFlow Knowledge Graph patterns
 */

const fs = require('fs');
const path = require('path');

const colors = {
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  reset: '\x1b[0m'
};

function log(message, color = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

function validateMigration(filePath) {
  const content = fs.readFileSync(filePath, 'utf8');
  const fileName = path.basename(filePath);
  let hasErrors = false;

  // Check 1: Migration naming convention
  if (!/^\d{14}-[\w-]+\.ts$/.test(fileName)) {
    log(`❌ Invalid migration filename: ${fileName}`, 'red');
    log('   Expected format: YYYYMMDDHHmmss-description.ts', 'yellow');
    hasErrors = true;
  }

  // Check 2: Required exports
  const hasUpExport = /export\s+((const|async)\s+)?(function\s+)?up\s*[:=(]/.test(content);
  const hasDownExport = /export\s+((const|async)\s+)?(function\s+)?down\s*[:=(]/.test(content);

  if (!hasUpExport) {
    log(`❌ Missing 'up' export in ${fileName}`, 'red');
    hasErrors = true;
  }

  if (!hasDownExport) {
    log(`❌ Missing 'down' export in ${fileName}`, 'red');
    hasErrors = true;
  }

  // Check 3: Knowledge Graph schema (entities, relations, observations)
  const hasKGTables = /entities|relations|observations/.test(content);
  if (!hasKGTables && !content.includes('-- Custom migration')) {
    log(`⚠️  Warning: Migration doesn't reference KG tables (entities, relations, observations)`, 'yellow');
  }

  // Check 4: SQL injection prevention
  if (/\$\{[^}]+\}/.test(content) && !/template strings/.test(content)) {
    log(`⚠️  Warning: Template strings detected - ensure SQL injection protection`, 'yellow');
  }

  // Check 5: Transaction handling
  if (!/(BEGIN|START)\s+TRANSACTION|db\.transaction/.test(content)) {
    log(`⚠️  Warning: No transaction handling detected`, 'yellow');
  }

  return !hasErrors;
}

// Main execution
const args = process.argv.slice(2);

if (args.length === 0) {
  log('❌ No migration files provided', 'red');
  process.exit(1);
}

let allValid = true;

args.forEach((file) => {
  if (!file.endsWith('.ts')) {
    return; // Skip non-TypeScript files
  }

  if (!fs.existsSync(file)) {
    log(`❌ File not found: ${file}`, 'red');
    allValid = false;
    return;
  }

  const isValid = validateMigration(file);
  if (!isValid) {
    allValid = false;
  }
});

if (allValid) {
  log('✅ All migrations validated successfully', 'green');
  process.exit(0);
} else {
  log('❌ Migration validation failed', 'red');
  process.exit(1);
}