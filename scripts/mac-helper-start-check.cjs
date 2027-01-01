// scripts/mac-helper-start-check.cjs
// Checks that every Electron helper app in a macOS bundle can start V8.
//
// v2.1.1 was signed, notarized and accepted by Gatekeeper, yet opened on a
// white window: its helpers had the hardened runtime without allow-jit, so the
// renderer crashed at start. No signature check sees that; running the helpers
// does. ELECTRON_RUN_AS_NODE makes a helper run a one-line script and exit, so
// no window opens and no user data is read (the RunAsNode fuse stays on for MCP).
//
// Used by sign-macos-app.cjs (before anything is packaged or published) and
// verify-packaged-mac-app.cjs (after packaging).
'use strict';
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

/**
 * @param {string} appPath - Path to the .app bundle
 * @returns {{name: string, error: string | null}[]} One entry per helper app
 */
function checkHelpersStart(appPath) {
  const frameworksDir = path.join(path.resolve(appPath), 'Contents/Frameworks');
  if (!fs.existsSync(frameworksDir)) return [];

  return fs
    .readdirSync(frameworksDir)
    .filter((entry) => entry.endsWith('.app'))
    .map((entry) => {
      const name = path.basename(entry, '.app');
      const executable = path.join(frameworksDir, entry, 'Contents/MacOS', name);
      const result = spawnSync(executable, ['-e', 'process.exit(0)'], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        stdio: 'ignore',
        timeout: 60_000,
      });
      if (result.error) return { name, error: result.error.message };
      if (result.signal) return { name, error: `killed by ${result.signal}` };
      if (result.status !== 0) return { name, error: `exit code ${result.status}` };
      return { name, error: null };
    });
}

module.exports = { checkHelpersStart };
