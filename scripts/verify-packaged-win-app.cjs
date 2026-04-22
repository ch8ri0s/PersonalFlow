// scripts/verify-packaged-win-app.cjs
// Post-pack CI verification: assert that required files landed inside the
// Windows packaged app. Run after `electron-builder` completes on Windows.
//
// electron-builder produces an unpacked layout at:
//   release/<version>/win-unpacked/
//     PersonalFLOW.exe
//     resources/
//       app.asar
//       app.asar.unpacked/
//         node_modules/better-sqlite3-multiple-ciphers/build/Release/better_sqlite3.node
//         node_modules/onnxruntime-node/bin/napi-v6/win32/x64/onnxruntime_binding.node
//       extensions/linkedin/manifest.json
//
// Usage:
//   node scripts/verify-packaged-win-app.cjs <path-to-win-unpacked>
//   node scripts/verify-packaged-win-app.cjs           (auto-discovers under release/)
//   node scripts/verify-packaged-win-app.cjs --strict  (fail if no unpacked dir found)
//
// Exit codes:
//   0  all required files present, OR no unpacked dir found and not in strict mode
//   1  unpacked dir exists but is missing required files, OR strict mode and no dir found
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const explicitPath = args.find((a) => !a.startsWith('--'));

function findUnpackedDirs() {
  try {
    // Use execFileSync with an array of args — no shell, no injection risk.
    const out = execFileSync(
      'find',
      ['release', '-maxdepth', '4', '-name', 'win-unpacked', '-type', 'd'],
      { encoding: 'utf8' }
    ).trim();
    return out.split('\n').filter(Boolean);
  } catch {
    return [];
  }
}

const required = [
  {
    rel: 'PersonalFLOW.exe',
    hint: 'Main Windows executable',
  },
  {
    rel: 'resources/app.asar',
    hint: 'Main application ASAR',
  },
  {
    rel: 'resources/app.asar.unpacked/node_modules/better-sqlite3-multiple-ciphers/build/Release/better_sqlite3.node',
    hint: 'Encrypted SQLite native module — DB will fail to open without it (silent app launch but no data)',
  },
  {
    rel: 'resources/app.asar.unpacked/node_modules/onnxruntime-node/bin/napi-v6/win32/x64/onnxruntime_binding.node',
    hint: 'ONNX runtime native binary — local AI inference (entity extraction, embeddings) silently fails without it',
  },
  {
    rel: 'resources/extensions/linkedin/manifest.json',
    hint: 'LinkedIn Chrome extension — sideloading instructions break without it',
  },
];

function verifyUnpacked(unpackedPath) {
  console.log(`\nVerifying: ${unpackedPath}`);
  let unpackedFailed = false;
  for (const { rel, hint } of required) {
    const full = path.join(unpackedPath, rel);
    if (fs.existsSync(full)) {
      console.log(`  ✓ ${rel}`);
    } else {
      console.error(`  ✗ MISSING: ${rel}`);
      console.error(`    → ${hint}`);
      unpackedFailed = true;
    }
  }
  return !unpackedFailed;
}

const dirs = explicitPath ? [explicitPath] : findUnpackedDirs();

if (dirs.length === 0) {
  if (strict) {
    console.error(
      '✗ No win-unpacked/ found under release/ — strict mode requires at least one.'
    );
    process.exit(1);
  }
  console.log(
    'ℹ No win-unpacked/ found — skipping bundle verification (run after electron-builder).'
  );
  process.exit(0);
}

if (explicitPath && !fs.existsSync(explicitPath)) {
  console.error(`✗ win-unpacked/ not found at: ${explicitPath}`);
  process.exit(1);
}

console.log(`Found ${dirs.length} unpacked dir(s) to verify.`);

let anyFailed = false;
for (const dir of dirs) {
  if (!verifyUnpacked(dir)) {
    anyFailed = true;
  }
}

if (anyFailed) {
  console.error(
    '\n✗ Bundle verification FAILED — packaged Windows app is broken.'
  );
  process.exit(1);
}

console.log(`\n✓ Bundle verification passed (${dirs.length} unpacked dir(s)).`);
