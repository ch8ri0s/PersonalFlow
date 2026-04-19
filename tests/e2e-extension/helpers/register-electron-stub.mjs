// Register an ESM resolve hook that remaps `electron` to the local stub.
// Loaded via NODE_OPTIONS=--import in the test:e2e:extension script.
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';

register('./electron-stub-resolver.mjs', import.meta.url);

// Also patch CommonJS require cache — some files use `require('electron')`
// indirectly through electron-log. We force the CJS version to resolve to
// the same stub.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
try {
  const Module = require('node:module');
  const originalResolve = Module._resolveFilename;
  const stubPath = new URL('./electron-stub.cjs', import.meta.url).pathname;
  Module._resolveFilename = function (request, parent, ...rest) {
    if (request === 'electron') {
      return stubPath;
    }
    return originalResolve.call(this, request, parent, ...rest);
  };
} catch {
  // If Module internals aren't available, ESM-only tests still work.
}

void pathToFileURL; // keep import used
