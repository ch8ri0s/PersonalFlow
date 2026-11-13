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
//         node_modules/better-sqlite3-multiple-ciphers/prebuilds/win32-x64.node
//         node_modules/onnxruntime-node/bin/napi-v6/win32/x64/onnxruntime_binding.node
//         node_modules/sqlite-vec-windows-x64/vec0.dll
//       extensions/linkedin/manifest.json
//
// Usage:
//   node scripts/verify-packaged-win-app.cjs <path-to-win-unpacked>
//   node scripts/verify-packaged-win-app.cjs           (auto-discovers under release/)
//   node scripts/verify-packaged-win-app.cjs --strict  (fail if no unpacked dir found)
//   node scripts/verify-packaged-win-app.cjs --strict --require-signature
//       (also assert a Valid Authenticode signature on PersonalFLOW.exe and
//        the NSIS installer; Windows only. CI passes it only when the
//        WINDOWS_CERTIFICATE_P12 secret is configured.)
//
// Exit codes:
//   0  all required files present, OR no unpacked dir found and not in strict mode
//   1  unpacked dir exists but is missing required files, OR strict mode and no dir found,
//      OR --require-signature and a binary is not Valid-signed
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('node:child_process');

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const requireSignature = args.includes('--require-signature');
const explicitPath = args.find((a) => !a.startsWith('--'));

const SEARCH_ROOT = 'release';
const SEARCH_MAX_DEPTH = 4;
const TARGET_DIR_NAME = 'win-unpacked';

// Walks SEARCH_ROOT up to SEARCH_MAX_DEPTH and returns directory paths whose
// basename equals TARGET_DIR_NAME. Pure Node — no subprocess, no $PATH lookup,
// no shell interpretation.
function findUnpackedDirs() {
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
      if (entry.name === TARGET_DIR_NAME) {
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
    rel: 'PersonalFLOW.exe',
    hint: 'Main Windows executable',
  },
  {
    rel: 'resources/app.asar',
    hint: 'Main application ASAR',
  },
  {
    // v13+ ships Node-API prebuilds; its loader (lib/binding.js) picks
    // prebuilds/<platform>-<arch>.node. electron-builder.config.cjs keeps only
    // the target's file, and Windows builds are x64 (as for onnxruntime below).
    rel: 'resources/app.asar.unpacked/node_modules/better-sqlite3-multiple-ciphers/prebuilds/win32-x64.node',
    hint: 'Encrypted SQLite native module — DB will fail to open without it (silent app launch but no data)',
  },
  {
    rel: 'resources/app.asar.unpacked/node_modules/onnxruntime-node/bin/napi-v6/win32/x64/onnxruntime_binding.node',
    hint: 'ONNX runtime native binary — local AI inference (entity extraction, embeddings) silently fails without it',
  },
  {
    // SQLite dlopen()s this — it must be on the real filesystem, not in app.asar.
    // vector-extension-loader.ts loads it from exactly this path.
    rel: 'resources/app.asar.unpacked/node_modules/sqlite-vec-windows-x64/vec0.dll',
    hint: 'sqlite-vec loadable library — vector/semantic search is silently disabled without it',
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

// electron-builder writes the NSIS installer next to win-unpacked/ as
// PersonalFLOW-<version>-win-<arch>.exe. The transient __uninstaller.exe is
// embedded in the installer, so it is not checked on its own.
function findInstallers(unpackedPath) {
  const outDir = path.dirname(unpackedPath);
  return fs
    .readdirSync(outDir)
    .filter(
      (name) => /-win-.*\.exe$/i.test(name) && !name.includes('__uninstaller')
    )
    .map((name) => path.join(outDir, name));
}

// Get-AuthenticodeSignature reports Valid only for a trusted, intact chain —
// the same Status === Valid test electron-updater applies before installing
// an update (verifyUpdateCodeSignature). Paths travel via an env var so no
// path is ever interpolated into the PowerShell command text. PowerShell is
// invoked by absolute path under %SystemRoot% rather than resolved via PATH.
function powershellPath() {
  const systemRoot = process.env.SystemRoot || String.raw`C:\Windows`;
  return path.win32.join(
    systemRoot,
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe'
  );
}

function readSignatureStatuses(files) {
  const script =
    '$ErrorActionPreference = "Stop"; ' +
    '$paths = $env:PF_SIGNATURE_PATHS | ConvertFrom-Json; ' +
    '@($paths | ForEach-Object { $s = Get-AuthenticodeSignature -LiteralPath $_; ' +
    '[pscustomobject]@{ path = $_; status = [string]$s.Status; ' +
    'signer = if ($s.SignerCertificate) { $s.SignerCertificate.Subject } else { $null } } }) ' +
    '| ConvertTo-Json -Compress';
  const out = execFileSync(
    powershellPath(),
    ['-NoProfile', '-NonInteractive', '-Command', script],
    {
      env: { ...process.env, PF_SIGNATURE_PATHS: JSON.stringify(files) },
      encoding: 'utf8',
    }
  );
  const parsed = JSON.parse(out);
  return Array.isArray(parsed) ? parsed : [parsed];
}

function verifySignatures(unpackedPath) {
  const installers = findInstallers(unpackedPath);
  if (installers.length === 0) {
    console.error(`  ✗ No NSIS installer found next to ${unpackedPath}`);
    return false;
  }
  const files = [path.join(unpackedPath, 'PersonalFLOW.exe'), ...installers];
  let signaturesFailed = false;
  for (const { path: file, status, signer } of readSignatureStatuses(files)) {
    if (status === 'Valid') {
      console.log(`  ✓ signed: ${path.basename(file)} (${signer})`);
    } else {
      console.error(`  ✗ NOT VALID-SIGNED (${status}): ${path.basename(file)}`);
      console.error(
        '    → WINDOWS_CERTIFICATE_P12 is configured but the binary is not Authenticode-signed with a trusted chain'
      );
      signaturesFailed = true;
    }
  }
  return !signaturesFailed;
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

if (requireSignature && process.platform !== 'win32') {
  console.error(
    '✗ --require-signature needs Windows (Get-AuthenticodeSignature).'
  );
  process.exit(1);
}

console.log(`Found ${dirs.length} unpacked dir(s) to verify.`);

let anyFailed = false;
for (const dir of dirs) {
  if (!verifyUnpacked(dir)) {
    anyFailed = true;
  }
  if (requireSignature && !verifySignatures(dir)) {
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
