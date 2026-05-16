// Electron-builder beforePack hook: fail loudly if required Mac prebuilts are
// missing. Without this, electron-builder silently skips `extraResources`
// entries whose `from` path doesn't exist, and the packaged app ships broken
// (Apple Contacts integration silently degrades to "No contacts found").
'use strict';
const fs = require('fs');
const path = require('path');

module.exports = async function beforePack(context) {
  if (context.electronPlatformName !== 'darwin') return;

  const root = path.resolve(__dirname, '..');
  const required = [
    {
      file: path.join(
        root,
        'native/mac/ContactsHelper/.build/release/ContactsHelper'
      ),
      hint: "run `cd native/mac/ContactsHelper && swift build -c release --arch arm64`",
    },
  ];

  const missing = required.filter((r) => !fs.existsSync(r.file));
  if (missing.length === 0) return;

  const lines = [
    '',
    '✗ electron-builder beforePack: required macOS prebuilts are missing.',
    '',
    ...missing.flatMap((r) => [`  - ${r.file}`, `    → ${r.hint}`, '']),
    'Packaging would silently skip these files and ship a broken app.',
    'Aborting.',
    '',
  ];
  throw new Error(lines.join('\n'));
};
