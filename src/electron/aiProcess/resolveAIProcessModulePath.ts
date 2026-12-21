// SPDX-License-Identifier: EUPL-1.2
import { join } from 'node:path';

export interface ResolveAIProcessModulePathOptions {
  dirname: string;
  cwd: string;
  appPath: string;
  exists: (candidate: string) => boolean;
}

/**
 * Locate the compiled utilityProcess entry. electron-vite may leave this
 * helper in `index.js` or a `chunks/` file, so `__dirname` is not enough.
 */
export function resolveAIProcessModulePath(
  options: ResolveAIProcessModulePathOptions
): string {
  const candidates = [
    join(options.dirname, 'aiProcess.js'),
    join(options.dirname, '..', 'aiProcess.js'),
    join(options.cwd, 'dist-electron', 'main', 'aiProcess.js'),
    join(options.appPath, 'dist-electron', 'main', 'aiProcess.js'),
  ];
  const found = candidates.find((candidate) => options.exists(candidate));
  if (!found) {
    throw new Error('Could not find AI utilityProcess entry (aiProcess.js)');
  }
  return found;
}
