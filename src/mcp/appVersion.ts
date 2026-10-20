// SPDX-License-Identifier: EUPL-1.2
/**
 * The app version from `package.json` — the one value `serverInfo.version`
 * and the Skill's `metadata.version` carry, never a hard-coded string.
 *
 * Read with a runtime `require`, not an `import`: `package.json` sits outside
 * `tsconfig.mcp.json`'s `rootDir`. Two locations, in order:
 *
 * 1. `../package.json` — from `dist-mcp/mcp/` this is the `dist-mcp/package.json`
 *    marker `npm run build:mcp` writes, stamped with the app version. The
 *    packaged server runs from `app.asar.unpacked/dist-mcp/mcp/`, where only
 *    `dist-mcp/**` is unpacked, so the root `package.json` is not reachable
 *    there; the marker is.
 * 2. `../../package.json` — the repo root, when running from `src/mcp/`
 *    (tests, tsx). From `src/mcp/`, `../package.json` does not exist.
 */
function versionAt(path: string): string | null {
  try {
    const pkg = require(path) as { version?: unknown };
    return typeof pkg.version === 'string' && pkg.version.length > 0
      ? pkg.version
      : null;
  } catch {
    return null;
  }
}

export function appVersion(): string {
  const version =
    versionAt('../package.json') ?? versionAt('../../package.json');
  if (!version) {
    throw new Error('package.json has no version');
  }
  return version;
}
