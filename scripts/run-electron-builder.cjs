#!/usr/bin/env node
/**
 * Wrapper that loads .env.local (for Apple notarization credentials)
 * then spawns electron-builder with all remaining CLI args.
 *
 * In CI, credentials come from GitHub secrets (already in process.env),
 * so the dotenv call is a no-op when .env.local doesn't exist.
 */
const { execFileSync } = require('child_process');
const { existsSync } = require('fs');
const path = require('path');

// Load .env.local if it exists (local builds only — CI uses GitHub secrets)
const envLocalPath = path.join(__dirname, '..', '.env.local');
if (existsSync(envLocalPath)) {
  require('dotenv').config({ path: envLocalPath, override: false });
}

const args = process.argv.slice(2);

// Ensure electron-builder uses our .cjs config (not the package.json "build" fallback).
// package.json has "type": "module", so .js files are ESM — but our config uses CJS.
if (!args.some(a => a.startsWith('--config') || a.startsWith('-c'))) {
  args.unshift('--config', 'electron-builder.config.cjs');
}

// On Windows, .cmd files require shell: true to execute
const isWindows = process.platform === 'win32';
const binName = isWindows ? 'electron-builder.cmd' : 'electron-builder';
const binPath = path.join(__dirname, '..', 'node_modules', '.bin', binName);

try {
  execFileSync(binPath, args, {
    stdio: 'inherit',
    env: process.env,
    shell: isWindows,
  });
} catch (error) {
  process.exit(error.status || 1);
}
