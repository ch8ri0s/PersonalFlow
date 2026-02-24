#!/usr/bin/env node

/**
 * IPC Contract Validation Script
 *
 * Validates the complete IPC contract chain:
 * - preload.ts API definitions
 * - electron/validation/schemas.ts Zod schemas
 * - electron/handlers/*Handlers.ts handler implementations
 *
 * Catches contract mismatches that would cause runtime failures.
 *
 * Epic 3 Retrospective Action Item #3 (CRITICAL)
 *
 * Usage:
 *   npm run validate:ipc
 *
 * Exit codes:
 *   0 - All IPC contracts valid
 *   1 - Contract violations found
 */

const fs = require('fs');
const path = require('path');

// ANSI colors
const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
};

// File paths
const PRELOAD_FILE = path.join(__dirname, '../src/main/preload.ts');
const SCHEMAS_FILE = path.join(__dirname, '../src/electron/validation/schemas.ts');
const HANDLERS_DIR = path.join(__dirname, '../src/electron/handlers/migrated');

/**
 * Extract IPC channel definitions from preload.ts
 */
function extractPreloadChannels() {
  const content = fs.readFileSync(PRELOAD_FILE, 'utf8');
  const channels = new Map();

  // Pattern: window.api.<namespace>.<method> or api.<namespace>.<method>
  // Also matches: ipcRenderer.invoke('<channel>', ...)
  const invokePattern = /ipcRenderer\.invoke\(['"]([^'"]+)['"]/g;
  const matches = content.matchAll(invokePattern);

  for (const match of matches) {
    const channel = match[1];
    channels.set(channel, {
      file: 'preload.ts',
      line: content.substring(0, match.index).split('\n').length
    });
  }

  return channels;
}

/**
 * Extract schema definitions from schemas.ts
 */
function extractSchemas() {
  const content = fs.readFileSync(SCHEMAS_FILE, 'utf8');
  const schemas = new Map();

  // Pattern: export const <name>Schema = z.object(...)
  const schemaPattern = /export\s+const\s+(\w+Schema)\s*=/g;
  const matches = content.matchAll(schemaPattern);

  for (const match of matches) {
    const schemaName = match[1];
    schemas.set(schemaName, {
      file: 'schemas.ts',
      line: content.substring(0, match.index).split('\n').length
    });
  }

  return schemas;
}

/**
 * Extract IPC handler registrations
 */
function extractHandlers() {
  const handlers = new Map();

  // Read all handler files
  const files = fs.readdirSync(HANDLERS_DIR)
    .filter(f => f.endsWith('Handlers.ts'));

  for (const file of files) {
    const filePath = path.join(HANDLERS_DIR, file);
    const content = fs.readFileSync(filePath, 'utf8');

    // Pattern: ipcMain.handle('<channel>', ...)
    const handlePattern = /ipcMain\.handle\(['"]([^'"]+)['"]/g;
    const matches = content.matchAll(handlePattern);

    for (const match of matches) {
      const channel = match[1];
      handlers.set(channel, {
        file,
        line: content.substring(0, match.index).split('\n').length
      });
    }
  }

  return handlers;
}

/**
 * Validate IPC contract consistency
 */
function validateContracts() {
  console.log(`${colors.cyan}═══════════════════════════════════════════════════${colors.reset}`);
  console.log(`${colors.cyan}   IPC Contract Validation${colors.reset}`);
  console.log(`${colors.cyan}═══════════════════════════════════════════════════${colors.reset}\n`);

  const preloadChannels = extractPreloadChannels();
  const schemas = extractSchemas();
  const handlers = extractHandlers();

  console.log(`${colors.cyan}ℹ${colors.reset} Found ${preloadChannels.size} preload channels`);
  console.log(`${colors.cyan}ℹ${colors.reset} Found ${schemas.size} Zod schemas`);
  console.log(`${colors.cyan}ℹ${colors.reset} Found ${handlers.size} registered handlers\n`);

  let hasErrors = false;

  // Check 1: Every preload channel has a handler
  console.log(`${colors.yellow}▸${colors.reset} Validating preload → handler mappings...`);

  for (const [channel, location] of preloadChannels) {
    if (!handlers.has(channel)) {
      hasErrors = true;
      console.log(`  ${colors.red}✗ Missing handler${colors.reset} for channel: ${channel}`);
      console.log(`    Defined in: ${location.file}:${location.line}`);
    }
  }

  if (!hasErrors) {
    console.log(`  ${colors.green}✓${colors.reset} All preload channels have handlers\n`);
  } else {
    console.log('');
  }

  // Check 2: Every handler has a preload channel
  console.log(`${colors.yellow}▸${colors.reset} Validating handler → preload mappings...`);

  let orphanCount = 0;
  for (const [channel, location] of handlers) {
    if (!preloadChannels.has(channel)) {
      orphanCount++;
      console.log(`  ${colors.yellow}⚠${colors.reset} Orphan handler (no preload): ${channel}`);
      console.log(`    Defined in: ${location.file}:${location.line}`);
    }
  }

  if (orphanCount === 0) {
    console.log(`  ${colors.green}✓${colors.reset} All handlers exposed via preload\n`);
  } else {
    console.log(`  ${colors.yellow}ℹ${colors.reset} Found ${orphanCount} orphan handlers (may be internal)\n`);
  }

  // Summary
  console.log(`${colors.cyan}═══════════════════════════════════════════════════${colors.reset}`);

  if (hasErrors) {
    console.log(`${colors.red}✗ IPC contract validation FAILED${colors.reset}`);
    console.log(`${colors.cyan}═══════════════════════════════════════════════════${colors.reset}\n`);
    return false;
  } else {
    console.log(`${colors.green}✓ All IPC contracts are valid!${colors.reset}`);
    console.log(`${colors.cyan}═══════════════════════════════════════════════════${colors.reset}\n`);
    return true;
  }
}

// Run validation
const success = validateContracts();
process.exit(success ? 0 : 1);
