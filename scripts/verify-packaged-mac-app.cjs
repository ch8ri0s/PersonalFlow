// scripts/verify-packaged-mac-app.cjs
// Post-pack CI verification: assert that required files landed inside the
// packaged .app bundle. Run after `electron-builder` completes on macOS.
//
// Usage:
//   node scripts/verify-packaged-mac-app.cjs <path-to.app>
//   node scripts/verify-packaged-mac-app.cjs   (auto-discovers under release/)
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function findAppBundle() {
  try {
    // Use execFileSync with an array of args — no shell, no injection risk.
    const out = execFileSync('find', ['release', '-maxdepth', '3', '-name', '*.app', '-type', 'd'], {
      encoding: 'utf8',
    }).trim();
    const first = out.split('\n').find(Boolean);
    if (first) return first;
  } catch {
    // release/ doesn't exist or find failed — that's fine, caller handles null
  }
  return null;
}

const appPath = process.argv[2] || findAppBundle();

if (!appPath) {
  console.log('ℹ No .app bundle found — skipping bundle verification (run after electron-builder).');
  process.exit(0);
}

if (!fs.existsSync(appPath)) {
  console.error(`✗ App bundle not found at: ${appPath}`);
  process.exit(1);
}

const required = [
  {
    rel: 'Contents/Resources/ContactsHelper',
    hint: 'Swift ContactsHelper binary — Apple Contacts integration will silently fail without it',
  },
  {
    rel: 'Contents/Resources/app.asar',
    hint: 'Main application ASAR',
  },
];

let failed = false;
for (const { rel, hint } of required) {
  const full = path.join(appPath, rel);
  if (fs.existsSync(full)) {
    console.log(`  ✓ ${rel}`);
  } else {
    console.error(`  ✗ MISSING: ${rel}`);
    console.error(`    → ${hint}`);
    failed = true;
  }
}

if (failed) {
  console.error('\n✗ Bundle verification FAILED — packaged app is broken.');
  process.exit(1);
} else {
  console.log('\n✓ Bundle verification passed.');
}
