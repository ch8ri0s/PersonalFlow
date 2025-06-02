#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

console.log('Copying native dependencies...');

// Ensure the dist-electron directory exists
const distElectronDir = path.join(process.cwd(), 'dist-electron');
if (!fs.existsSync(distElectronDir)) {
  fs.mkdirSync(distElectronDir, { recursive: true });
}

// Copy better-sqlite3 native module if it exists
const betterSqliteSrc = path.join(process.cwd(), 'node_modules/better-sqlite3/build/Release/better_sqlite3.node');
const betterSqliteDest = path.join(distElectronDir, 'better_sqlite3.node');

if (fs.existsSync(betterSqliteSrc)) {
  try {
    fs.copyFileSync(betterSqliteSrc, betterSqliteDest);
    console.log('✓ Copied better-sqlite3 native module');
  } catch (error) {
    console.warn('⚠ Failed to copy better-sqlite3 native module:', error.message);
  }
} else {
  console.log('ℹ better-sqlite3 native module not found - this is normal during development');
}

console.log('Native dependencies copy completed.'); 