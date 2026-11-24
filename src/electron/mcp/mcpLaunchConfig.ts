// SPDX-License-Identifier: EUPL-1.2
/**
 * How an external MCP client (Claude Code, Codex, Claude Desktop, Cursor, …)
 * should launch PersonalFLOW's MCP entry, and the snippets the AI Agent
 * Access panel shows for it.
 *
 * Single source of truth for the entry path, the command, the arguments and
 * the env. Before issue #737 the path existed in three places that disagreed
 * with each other and with reality. Everything user-facing derives from here.
 *
 * ## What the entry is (Story 70.5)
 *
 * `dist-mcp/mcp/server.js` is the stdio proxy: a pure-JS bundle that relays
 * to the running app over the agent ledger. It never opens the database, so
 * a snippet carries no database env (`PERSONALFLOW_MCP`,
 * `PERSONALFLOW_DB_PATH`, `ELECTRON_USER_DATA`). It carries, as arguments,
 * the ledger descriptor path (`--descriptor`, never env: AD-21) and, for a
 * named assistant, `--host` and `--profile`. The generic `mcp.json` snippet
 * has no `--host`, so it connects as `legacy-unnamed` (D4).
 *
 * ## Why the packaged app launches Electron rather than `node`
 *
 * End users are not expected to have Node.js installed, so the packaged app
 * runs the proxy on its own runtime: with `ELECTRON_RUN_AS_NODE=1` the app's
 * binary behaves as a Node runtime. Production packs MUST leave the
 * `runAsNode` fuse enabled (`electron-builder.config.cjs`); otherwise
 * Electron ignores this variable.
 */

import { app } from 'electron';
import { join } from 'node:path';
import { paths } from '../../config/applicationPaths';
import type { AssistantHostId } from '../../shared/agentSurface/agentSurfaceTypes';
import type { AgentProfile } from '../../mcp/catalog/types';

/** The proxy bundle (`scripts/build-mcp-proxy.cjs`, Story 70.5). */
const MCP_SERVER_RELATIVE_PATH = join('dist-mcp', 'mcp', 'server.js');

/** Launch argument that carries the agent ledger descriptor path (70.1). */
export const DESCRIPTOR_ARG = '--descriptor';
/** Launch argument that names the assistant host (70.5). */
export const HOST_ARG = '--host';
/** Launch argument that declares the tool profile (70.5). */
export const PROFILE_ARG = '--profile';

/** Key an MCP client uses for this server in its config file. */
export const MCP_SERVER_KEY = 'personalflow';

/** Profile the panel's named-assistant snippets declare. */
export const SNIPPET_PROFILE: AgentProfile = 'full';

export interface McpLaunchConfig {
  /** Executable an MCP client should spawn. */
  command: string;
  /** Arguments for that executable. */
  args: string[];
  /** Environment the proxy needs. */
  env: Record<string, string>;
  /** Absolute path to the proxy entry point. */
  serverPath: string;
  /** True when resolved against a packaged app rather than a source checkout. */
  packaged: boolean;
}

export interface McpLaunchOptions {
  /** Named assistant (`--host`); omitted for the generic snippet. */
  host?: AssistantHostId;
  /** Declared profile (`--profile`); omitted for the generic snippet. */
  profile?: AgentProfile;
}

/**
 * Absolute path to the proxy entry point.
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

/** `--host <id>`. */
export function hostArgs(host: AssistantHostId): string[] {
  return [HOST_ARG, host];
}

/** `--profile <profile>`. */
export function profileArgs(profile: AgentProfile): string[] {
  return [PROFILE_ARG, profile];
}

/**
 * Resolve the full launch configuration for the current install.
 */
export function resolveMcpLaunchConfig(
  options: McpLaunchOptions = {}
): McpLaunchConfig {
  const packaged = app.isPackaged;
  const serverPath = resolveMcpServerPath();

  const env: Record<string, string> = {};
  if (packaged) {
    // Run the app's own binary as a Node runtime: no system Node.js is
    // needed on the user's machine. See the module docblock.
    env.ELECTRON_RUN_AS_NODE = '1';
  }

  // Story 70.1 / AD-21: the ledger descriptor (endpoint + per-launch key)
  // reaches the proxy only as a launch argument, never through env.
  // One source with the ledger, which writes under `paths.userDataPath`
  // whatever directory the database lives in.
  const args = [serverPath, DESCRIPTOR_ARG, paths.agentLedgerDescriptorPath];
  if (options.host) args.push(...hostArgs(options.host));
  if (options.profile) args.push(...profileArgs(options.profile));

  return {
    command: packaged ? process.execPath : 'node',
    args,
    env,
    serverPath,
    packaged,
  };
}

/**
 * The generic `mcp.json` snippet shown in Settings → Integrations → AI Agent
 * Access, rendered in the main process so the renderer never reconstructs a
 * path or a command of its own. No `--host`: it connects as
 * `legacy-unnamed` (Story 70.5, D4).
 */
export function buildMcpClientConfigJson(): string {
  const { command, args, env } = resolveMcpLaunchConfig();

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

/** POSIX shell quoting: bare when safe, single-quoted otherwise. */
export function shellQuote(value: string): string {
  if (/^[A-Za-z0-9_/.:=@%+,-]+$/.test(value)) return value;
  return `'${value.replaceAll("'", String.raw`'\''`)}'`;
}

/**
 * The Claude Code command (`claude mcp add`) for this install, connecting as
 * `claude-code` with the snippet profile (Story 70.5, D4).
 */
export function buildClaudeCodeSnippet(): string {
  const { command, args, env } = resolveMcpLaunchConfig({
    host: 'claude-code',
    profile: SNIPPET_PROFILE,
  });
  const envFlags = Object.entries(env).flatMap(([key, value]) => [
    '-e',
    `${key}=${value}`,
  ]);
  return [
    'claude',
    'mcp',
    'add',
    '--scope',
    'user',
    ...envFlags,
    MCP_SERVER_KEY,
    '--',
    command,
    ...args,
  ]
    .map(shellQuote)
    .join(' ');
}

/** A TOML basic string (JSON string escapes are valid TOML escapes). */
function tomlString(value: string): string {
  return JSON.stringify(value);
}

/**
 * The Codex `config.toml` table for this install, connecting as `codex-cli`
 * with the snippet profile (Story 70.5, D4).
 */
export function buildCodexSnippet(): string {
  const { command, args, env } = resolveMcpLaunchConfig({
    host: 'codex-cli',
    profile: SNIPPET_PROFILE,
  });
  const lines = [
    `[mcp_servers.${MCP_SERVER_KEY}]`,
    `command = ${tomlString(command)}`,
    `args = [${args.map(tomlString).join(', ')}]`,
  ];
  const envEntries = Object.entries(env);
  if (envEntries.length > 0) {
    lines.push(
      `env = { ${envEntries
        .map(([key, value]) => `${key} = ${tomlString(value)}`)
        .join(', ')} }`
    );
  }
  return lines.join('\n');
}
