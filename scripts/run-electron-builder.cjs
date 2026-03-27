#!/usr/bin/env node
/**
 * Wrapper that loads .env.local (for Apple notarization credentials)
 * then spawns electron-builder with all remaining CLI args.
 *
 * In CI, credentials come from GitHub secrets (already in process.env),
 * so the dotenv call is a no-op.
 */
const { execFileSync } = require('child_process');
const path = require('path');

// Load .env.local into process.env (does not override existing vars)
require('dotenv').config({
  path: path.join(__dirname, '..', '.env.local'),
  override: false,
});

const args = process.argv.slice(2);

try {
  execFileSync(
    path.join(__dirname, '..', 'node_modules', '.bin', 'electron-builder'),
    args,
    { stdio: 'inherit', env: process.env }
  );
} catch (error) {
  process.exit(error.status || 1);
}
