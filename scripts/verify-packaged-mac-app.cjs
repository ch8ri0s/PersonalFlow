// scripts/verify-packaged-mac-app.cjs
// Post-pack CI verification: assert that required files landed inside the
// packaged .app bundle. Run after `electron-builder` completes on macOS.
//
// Usage:
//   node scripts/verify-packaged-mac-app.cjs <path-to.app>
//   node scripts/verify-packaged-mac-app.cjs           (auto-discovers under release/)
//   node scripts/verify-packaged-mac-app.cjs --strict  (fail if no bundle found)
//
// Exit codes:
//   0  all bundles verified, OR no bundle found and not in strict mode
//   1  a bundle exists but is missing required files, OR strict mode and no bundle found
'use strict';
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const explicitPath = args.find((a) => !a.startsWith('--'));

const SEARCH_ROOT = 'release';
const SEARCH_MAX_DEPTH = 3;

// Walks SEARCH_ROOT up to SEARCH_MAX_DEPTH and returns directory paths whose
// basename ends with `.app`. Pure Node — no subprocess, no $PATH lookup, no
// shell interpretation.
function findAppBundles() {
  if (!fs.existsSync(SEARCH_ROOT)) return [];
  const matches = [];
  const stack = [{ dir: SEARCH_ROOT, depth: 0 }];
  while (stack.length > 0) {
    const { dir, depth } = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const full = path.join(dir, entry.name);
      if (entry.name.endsWith('.app')) {
        matches.push(full);
        continue;
      }
      if (depth + 1 < SEARCH_MAX_DEPTH) {
        stack.push({ dir: full, depth: depth + 1 });
      }
    }
  }
  return matches;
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

function verifyBundle(appPath) {
  console.log(`\nVerifying: ${appPath}`);
  let bundleFailed = false;
  for (const { rel, hint } of required) {
    const full = path.join(appPath, rel);
    if (fs.existsSync(full)) {
      console.log(`  ✓ ${rel}`);
    } else {
      console.error(`  ✗ MISSING: ${rel}`);
      console.error(`    → ${hint}`);
      bundleFailed = true;
    }
  }
  return !bundleFailed;
}

const bundles = explicitPath ? [explicitPath] : findAppBundles();

if (bundles.length === 0) {
  if (strict) {
    console.error(
      '✗ No .app bundle found under release/ — strict mode requires at least one.'
    );
    process.exit(1);
  }
  console.log(
    'ℹ No .app bundle found — skipping bundle verification (run after electron-builder).'
  );
  process.exit(0);
}

if (explicitPath && !fs.existsSync(explicitPath)) {
  console.error(`✗ App bundle not found at: ${explicitPath}`);
  process.exit(1);
}

console.log(`Found ${bundles.length} bundle(s) to verify.`);

let anyFailed = false;
for (const bundle of bundles) {
  if (!verifyBundle(bundle)) {
    anyFailed = true;
  }
}

if (anyFailed) {
  console.error('\n✗ Bundle verification FAILED — packaged app is broken.');
  process.exit(1);
}

console.log(`\n✓ Bundle verification passed (${bundles.length} bundle(s)).`);
