// SPDX-License-Identifier: EUPL-1.2
/**
 * The app version from `package.json` — the one value `serverInfo.version`
 * and the Skill's `metadata.version` carry, never a hard-coded string.
 *
 * Read with a runtime `require`, not an `import`: `package.json` sits outside
 * `tsconfig.mcp.json`'s `rootDir`, and `dist-mcp` mirrors `src`, so the same
 * relative path resolves from `src/mcp/` (tests, tsx) and from
 * `dist-mcp/mcp/` (the built server, and the packaged app where
 * `package.json` is at the asar root). `dist-mcp/package.json` is one level
 * closer and holds no version; it is never the one read.
 */
export function appVersion(): string {
  const pkg = require('../../package.json') as { version?: unknown };
  if (typeof pkg.version !== 'string' || pkg.version.length === 0) {
    throw new Error('package.json has no version');
  }
  return pkg.version;
}
