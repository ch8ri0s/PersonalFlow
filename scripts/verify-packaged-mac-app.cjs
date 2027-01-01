// scripts/verify-packaged-mac-app.cjs
// Post-pack CI verification: assert that required files landed inside the
// packaged .app bundle. Run after `electron-builder` completes on macOS.
//
// Usage:
//   node scripts/verify-packaged-mac-app.cjs <path-to.app>
//   node scripts/verify-packaged-mac-app.cjs           (auto-discovers under release/)
//   node scripts/verify-packaged-mac-app.cjs --strict  (fail if no bundle found)
//   node scripts/verify-packaged-mac-app.cjs --skip-load-probe
//       (file checks only — for fixture tests that have no runnable binary)
//
// sqlite-vec: SQLite dlopen()s vec0.dylib, which only works from the real
// filesystem (app.asar.unpacked), never from inside app.asar. Besides the file
// check, the load probe runs the bundle's own executable with
// ELECTRON_RUN_AS_NODE=1 (the RunAsNode fuse stays on for MCP), opens an
// in-memory database with the packaged better-sqlite3-multiple-ciphers, loads
// the library and runs a vec0 KNN query. Without it, vector search silently
// degrades to "unavailable" for every user of the build.
//
// Helper apps: each one is started in Node mode, so a build whose window process
// would crash at start (white window) fails here (mac-helper-start-check.cjs).
//
// Exit codes:
//   0  all bundles verified, OR no bundle found and not in strict mode
//   1  a bundle exists but is missing required files, OR strict mode and no bundle found
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('node:child_process');
const { checkHelpersStart } = require('./mac-helper-start-check.cjs');

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const skipLoadProbe = args.includes('--skip-load-probe');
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

const UNPACKED_MODULES = 'Contents/Resources/app.asar.unpacked/node_modules';
const VEC_HINT =
  'sqlite-vec loadable library — vector/semantic search is silently disabled without it (must be in app.asar.unpacked, not app.asar)';

// Returns the bundle-relative paths of every unpacked sqlite-vec-darwin-* library.
function findVecLibraries(appPath) {
  const modulesDir = path.join(appPath, UNPACKED_MODULES);
  let entries;
  try {
    entries = fs.readdirSync(modulesDir);
  } catch {
    return [];
  }
  return entries
    .filter((name) => name.startsWith('sqlite-vec-darwin-'))
    .map((name) => `${UNPACKED_MODULES}/${name}/vec0.dylib`)
    .filter((rel) => fs.existsSync(path.join(appPath, rel)));
}

function bundleExecutable(appPath) {
  const plist = fs.readFileSync(path.join(appPath, 'Contents/Info.plist'), 'utf8');
  const match = plist.match(/<key>CFBundleExecutable<\/key>\s*<string>([^<]+)<\/string>/);
  if (!match) throw new Error('CFBundleExecutable not found in Info.plist');
  return path.join(appPath, 'Contents/MacOS', match[1]);
}

// Paths reach the probe through env vars, never through the script text.
const PROBE_SCRIPT = `
const Database = require(process.env.PF_SQLITE_MODULE);
const db = new Database(':memory:');
db.loadExtension(process.env.PF_VEC_LIBRARY);
db.exec('CREATE VIRTUAL TABLE t USING vec0(embedding float[2])');
db.prepare('INSERT INTO t(rowid, embedding) VALUES (1, ?)').run('[1,0]');
const row = db.prepare("SELECT rowid FROM t WHERE embedding MATCH '[1,0]' AND k = 1").get();
if (!row || Number(row.rowid) !== 1) throw new Error('vec0 KNN query returned no row');
console.log(db.prepare('SELECT vec_version() AS v').get().v);
`;

function probeVecLoad(bundlePath, vecRel) {
  // require() treats a relative path as a package name; anchor it.
  const appPath = path.resolve(bundlePath);
  const probeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pf-vec-probe-'));
  const probeFile = path.join(probeDir, 'probe.cjs');
  try {
    fs.writeFileSync(probeFile, PROBE_SCRIPT);
    const out = execFileSync(bundleExecutable(appPath), [probeFile], {
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: '1',
        PF_SQLITE_MODULE: path.join(
          appPath,
          'Contents/Resources/app.asar/node_modules/better-sqlite3-multiple-ciphers'
        ),
        PF_VEC_LIBRARY: path.join(appPath, vecRel),
      },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 60_000,
    });
    console.log(`  ✓ sqlite-vec loads and answers a vec0 query (${out.trim()})`);
    return true;
  } catch (error) {
    const detail = String(error.stderr || error.message).trim().split('\n')[0];
    console.error(`  ✗ sqlite-vec failed to load from ${vecRel}: ${detail}`);
    console.error(`    → ${VEC_HINT}`);
    return false;
  } finally {
    fs.rmSync(probeDir, { recursive: true, force: true });
  }
}

function verifyHelpersStart(appPath) {
  const helpers = checkHelpersStart(appPath);
  if (helpers.length === 0) {
    console.error('  ✗ MISSING: Contents/Frameworks/*Helper*.app');
    return false;
  }
  for (const { name, error } of helpers) {
    if (error) {
      console.error(`  ✗ ${name} cannot start: ${error}`);
      console.error('    → the app opens on a white window; check assets/entitlements.helper.plist');
    } else {
      console.log(`  ✓ ${name} starts`);
    }
  }
  return helpers.every(({ error }) => !error);
}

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
  const vecLibraries = findVecLibraries(appPath);
  if (vecLibraries.length === 0) {
    console.error(`  ✗ MISSING: ${UNPACKED_MODULES}/sqlite-vec-darwin-<arch>/vec0.dylib`);
    console.error(`    → ${VEC_HINT}`);
    bundleFailed = true;
  }
  for (const vecRel of vecLibraries) {
    console.log(`  ✓ ${vecRel}`);
    if (!skipLoadProbe && !probeVecLoad(appPath, vecRel)) bundleFailed = true;
  }
  if (!skipLoadProbe && !verifyHelpersStart(appPath)) bundleFailed = true;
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
