// SPDX-License-Identifier: EUPL-1.2
/**
 * How an external MCP client (Claude Desktop, Cursor, …) should launch the
 * PersonalFLOW MCP server.
 *
 * Single source of truth for the server path, the command, and the env. Before
 * issue #737 the path existed in three places that disagreed with each other
 * and with reality: the settings handler, the hint text in the settings UI,
 * and `scripts/start-mcp-server.cjs`. Everything user-facing now derives from
 * here.
 *
 * ## Why the packaged app launches Electron rather than `node`
 *
 * The MCP server opens the encrypted SQLite database, which is a native
 * module. In a packaged app that module is compiled for **Electron's** ABI,
 * so a plain `node` process cannot load it — and it cannot be rebuilt at
 * launch either, because the app bundle is read-only and code-signed.
 *
 * Electron solves this: with `ELECTRON_RUN_AS_NODE=1` the app's own binary
 * behaves as a Node runtime with Electron's ABI. `sqliteLoader.isElectron()`
 * already treats that variable as "in Electron" (`src/database/sqliteLoader.ts`),
 * so the correct native module is selected with no further work.
 * Production packs MUST leave the `runAsNode` fuse enabled
 * (`electron-builder.config.cjs`); otherwise Electron ignores this variable.
 *
 * In development the repo's `node_modules` are compiled for whatever the dev
 * loop last used, and `scripts/start-mcp-server.cjs` exists to reconcile that,
 * so the dev config keeps using plain `node`.
 */

import { app } from 'electron';
import { dirname, join } from 'node:path';
import { paths } from '../../config/applicationPaths';

/** Compiled output of `tsconfig.mcp.json` (outDir `dist-mcp`, rootDir `src`). */
const MCP_SERVER_RELATIVE_PATH = join('dist-mcp', 'mcp', 'server.js');

/** Launch argument that carries the agent ledger descriptor path (70.1). */
export const DESCRIPTOR_ARG = '--descriptor';

/** Key an MCP client uses for this server in its config file. */
export const MCP_SERVER_KEY = 'personalflow';

export interface McpLaunchConfig {
  /** Executable an MCP client should spawn. */
  command: string;
  /** Arguments for that executable. */
  args: string[];
  /** Environment the server needs. */
  env: Record<string, string>;
  /** Absolute path to the compiled server entry point. */
  serverPath: string;
  /** True when resolved against a packaged app rather than a source checkout. */
  packaged: boolean;
}

/**
 * Absolute path to the compiled MCP server entry point.
 *
 * Packaged builds must resolve into `app.asar.unpacked`: an external process
 * cannot read a file inside the asar archive, which is why `dist-mcp` is
 * listed in `asarUnpack` in `electron-builder.config.cjs`. Keep the two in
 * sync — `tests/unit/electron/mcpPackaging.test.ts` asserts it.
 */
export function resolveMcpServerPath(): string {
  const appPath = app.getAppPath();

  if (app.isPackaged) {
    return join(
      appPath.replace(/app\.asar$/, 'app.asar.unpacked'),
      MCP_SERVER_RELATIVE_PATH
    );
  }

  return join(appPath, MCP_SERVER_RELATIVE_PATH);
}

/**
 * Resolve the full launch configuration for the current install.
 */
export function resolveMcpLaunchConfig(dbPath?: string): McpLaunchConfig {
  const packaged = app.isPackaged;
  const serverPath = resolveMcpServerPath();

  const env: Record<string, string> = {
    // Activates MCP-only guards: refuse encryption-key writes, fail-fast
    // instead of generating a new key, and keep diagnostic banners off
    // stdout. scripts/start-mcp-server.cjs already sets this; Settings
    // must too or the copy-paste mcp.json path is unprotected.
    PERSONALFLOW_MCP: '1',
  };
  if (packaged) {
    // Run the app's own binary as a Node runtime so the native SQLite module
    // (built for Electron's ABI) loads. See the module docblock.
    env.ELECTRON_RUN_AS_NODE = '1';
  }
  if (dbPath) {
    env.PERSONALFLOW_DB_PATH = dbPath;
    // applicationPaths.encryptionKeyPath is join(userDataPath, 'encryption.key').
    // PERSONALFLOW_DB_PATH only relocates the SQLite file; without this, MCP
    // looks for the wrapping key under ~/.personalflow/data while the app
    // stores it next to the real database.
    env.ELECTRON_USER_DATA = dirname(dbPath);
  }

  // Story 70.1 / AD-21: the ledger descriptor (endpoint + per-launch key)
  // reaches the proxy only as a launch argument, never through env.
  // One source with the ledger, which writes under `paths.userDataPath`
  // whatever directory the database lives in.
  const descriptorPath = paths.agentLedgerDescriptorPath;

  return {
    command: packaged ? process.execPath : 'node',
    args: [serverPath, DESCRIPTOR_ARG, descriptorPath],
    env,
    serverPath,
    packaged,
  };
}

/**
 * The `mcp.json` snippet shown in Settings → Integrations → AI Agent Access,
 * rendered in the main process so the renderer never reconstructs a path or a
 * command of its own.
 */
export function buildMcpClientConfigJson(dbPath?: string): string {
  const { command, args, env } = resolveMcpLaunchConfig(dbPath);

  return JSON.stringify(
    {
      mcpServers: {
        [MCP_SERVER_KEY]: { command, args, env },
      },
    },
    null,
    2
  );
}
