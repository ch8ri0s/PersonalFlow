'use strict';
// predev hook: build the macOS Apple Contacts Swift helper once when missing.
// No-op on non-darwin or when the Swift toolchain is unavailable — the bridge
// degrades gracefully in those cases, so dev startup must not be blocked.
// Production packaging is independently protected by verify-mac-prebuilt.cjs.
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

if (process.platform !== 'darwin') process.exit(0);

const root = path.resolve(__dirname, '..');
const helperDir = path.join(root, 'native', 'mac', 'ContactsHelper');
const builtBinary = path.join(
  helperDir,
  '.build',
  'release',
  'ContactsHelper'
);

if (fs.existsSync(builtBinary)) process.exit(0);

const swiftCheck = spawnSync('swift', ['--version'], { stdio: 'ignore' });
if (swiftCheck.error || swiftCheck.status !== 0) {
  console.warn(
    '⚠ ensure-mac-helper: Swift toolchain not found; Apple Contacts integration ' +
      'will be unavailable until you install Swift and run\n' +
      '  cd native/mac/ContactsHelper && swift build -c release --arch arm64'
  );
  process.exit(0);
}

console.log('→ Building macOS ContactsHelper (one-time, ~30s)…');
const build = spawnSync(
  'swift',
  ['build', '-c', 'release', '--arch', 'arm64'],
  { cwd: helperDir, stdio: 'inherit' }
);

if (build.status !== 0 || !fs.existsSync(builtBinary)) {
  console.warn(
    '⚠ ensure-mac-helper: build did not produce ' +
      builtBinary +
      '\n  Apple Contacts integration will be unavailable. Continuing with dev startup.'
  );
  process.exit(0);
}

console.log('✓ ContactsHelper ready');
