// SPDX-License-Identifier: EUPL-1.2
/**
 * `serverInfo` the MCP server reports in its `initialize` response.
 *
 * The version comes from `package.json` rather than being hard-coded, so a
 * release bump cannot leave hosts seeing a stale server version (Story 69.3).
 *
 * It is read at runtime, not imported. A packaged app unpacks `dist-mcp/**` out
 * of `app.asar` for external MCP clients, but the root `package.json` stays
 * inside the archive, where an outside process cannot read it. `build:mcp`
 * therefore stamps the version into `dist-mcp/package.json`, which sits next to
 * the compiled server and is looked up first. Source and test runs fall back to
 * the repository root.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN_VERSION = '0.0.0-unknown';

/**
 * Return the first `version` found in `package.json` files of `dirs`, in order.
 * Exported for tests.
 */
export function resolveServerVersion(dirs: readonly string[]): string {
  for (const dir of dirs) {
    const file = join(dir, 'package.json');
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed candidates built from __dirname, never caller input
    if (!existsSync(file)) continue;
    try {
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- same fixed candidates as above
      const { version } = JSON.parse(readFileSync(file, 'utf8')) as {
        version?: unknown;
      };
      if (typeof version === 'string' && version.length > 0) return version;
    } catch {
      // Unreadable or malformed: try the next candidate.
    }
  }
  return UNKNOWN_VERSION;
}

export const MCP_SERVER_INFO: { name: string; version: string } = {
  name: 'personalflow',
  version: resolveServerVersion([
    // dist-mcp/package.json, written by `build:mcp` (compiled layout:
    // dist-mcp/mcp/serverInfo.js).
    join(__dirname, '..'),
    // Repository root (source layout: src/mcp/serverInfo.ts).
    join(__dirname, '..', '..'),
  ]),
};
