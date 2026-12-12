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
 * ## Why the proxy runs on Electron rather than `node`
 *
 * End users are not expected to have Node.js installed, so the app runs the
 * proxy on its own runtime: with `ELECTRON_RUN_AS_NODE=1` the app's binary
 * behaves as a Node runtime. Production packs MUST leave the `runAsNode` fuse
 * enabled (`electron-builder.config.cjs`); otherwise Electron ignores this
 * variable.
 *
 * A dev checkout does the same with its dev Electron binary. Bare `node`
 * failed there: Claude Desktop and other GUI hosts spawn servers with a
 * minimal PATH that holds no nvm or Homebrew `node` (`spawn node ENOENT`).
 * The absolute dev Electron path needs no PATH and no system Node at all.
 *
 * ## Refusing a launch path that will not survive (AD-26, Story 92.1)
 *
 * An assistant fails silently on a missing command, so nothing here renders
 * a packaged command that the next launch or update moves:
 * {@link launchPathRefusal} is the one home for that rule. Every builder
 * returns `null` while it refuses, and the host table
 * (`assistantHostTable.ts`) applies the same predicate to config entries.
 */

import { app } from 'electron';
import { join } from 'node:path';
import { paths } from '../../config/applicationPaths';
import type {
  AssistantHostId,
  LaunchRefusal,
} from '../../shared/agentSurface/agentSurfaceTypes';
import type { AgentProfile } from '../../mcp/catalog/types';

export type { LaunchRefusal } from '../../shared/agentSurface/agentSurfaceTypes';

/** The proxy bundle (`scripts/build-mcp-proxy.cjs`, Story 70.5). */
const MCP_SERVER_RELATIVE_PATH = join('dist-mcp', 'mcp', 'server.js');

/** Launch argument that carries the agent ledger descriptor path (70.1). */
export const DESCRIPTOR_ARG = '--descriptor';
/** Launch argument that names the assistant host (70.5). */
export const HOST_ARG = '--host';
/** Launch argument that declares the tool profile (70.5). */
export const PROFILE_ARG = '--profile';
/** Proxy argument that writes the agent skill into a folder (Story 92.6). */
export const SKILL_INSTALL_ARG = '--install-skill';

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

  // Run the app's own binary (dev: the dev Electron) as a Node runtime: no
  // system Node.js and no PATH lookup is needed. See the module docblock.
  const env: Record<string, string> = { ELECTRON_RUN_AS_NODE: '1' };

  // Story 70.1 / AD-21: the ledger descriptor (endpoint + per-launch key)
  // reaches the proxy only as a launch argument, never through env.
  // One source with the ledger, which writes under `paths.userDataPath`
  // whatever directory the database lives in.
  const args = [serverPath, DESCRIPTOR_ARG, paths.agentLedgerDescriptorPath];
  if (options.host) args.push(...hostArgs(options.host));
  if (options.profile) args.push(...profileArgs(options.profile));

  return {
    command: process.execPath,
    args,
    env,
    serverPath,
    packaged,
  };
}

/** macOS Gatekeeper's randomised read-only copy of a quarantined app. */
const TRANSLOCATED_SEGMENT = '/AppTranslocation/';

/**
 * Versioned or toolchain locations an update replaces: Homebrew's Cellar,
 * the dev Electron binary, nvm-managed Node, Squirrel's per-version
 * `app-x.y.z` folder (anchored to a whole path segment) and an AppImage's
 * per-launch mount.
 */
const UNSTABLE_PATH_PATTERNS: readonly RegExp[] = [
  /\/Cellar\//,
  /node_modules\/electron\/dist/,
  /\/\.nvm\/versions\//,
  // One-character lookahead (not a `[^/]*` tail) keeps this linear-time.
  /(?:^|\/)app-\d+\.\d+\.\d+(?=[-+./])/,
  // A Linux AppImage mounts itself at a new /tmp/.mount_XXXX on each launch.
  /\/\.mount_[^/]+\//,
];

/**
 * Why a launch configuration must not be handed to an assistant, or `null`
 * when it is safe. Only a packaged command is judged: a dev checkout runs its
 * dev Electron binary on purpose, and that path moves only when a developer
 * reinstalls `node_modules`. Both the command and the proxy path are checked, with
 * `\` normalised to `/` so Windows paths match the same patterns.
 */
export function launchPathRefusal(
  config: Pick<McpLaunchConfig, 'command' | 'serverPath' | 'packaged'>
): LaunchRefusal | null {
  if (!config.packaged) return null;
  const candidates = [config.command, config.serverPath].map((value) =>
    value.replaceAll('\\', '/')
  );
  if (candidates.some((value) => value.includes(TRANSLOCATED_SEGMENT))) {
    return 'translocated';
  }
  if (
    candidates.some((value) =>
      UNSTABLE_PATH_PATTERNS.some((pattern) => pattern.test(value))
    )
  ) {
    return 'unstable-path';
  }
  return null;
}

/** The refusal that applies to every snippet for the current install. */
export function resolveSnippetRefusal(): LaunchRefusal | null {
  return launchPathRefusal(resolveMcpLaunchConfig());
}

/**
 * The `mcpServers` JSON snippet, rendered in the main process so the
 * renderer never reconstructs a path or a command of its own.
 *
 * Without options it is the generic `mcp.json` snippet shown in Settings →
 * Integrations → AI Agent Access: no `--host`, so it connects as
 * `legacy-unnamed` (Story 70.5, D4). With a host and profile it is that
 * assistant's entry (Story 92.6: `claude_desktop_config.json`); the caller
 * passes the host id, since this module must not import the host table.
 * `null` while the launch path is refused (Story 92.1).
 */
export function buildMcpClientConfigJson(
  options: McpLaunchOptions = {}
): string | null {
  const config = resolveMcpLaunchConfig(options);
  if (launchPathRefusal(config)) return null;
  const { command, args, env } = config;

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
 * `claude-code` with the snippet profile (Story 70.5, D4). `null` while the
 * launch path is refused (Story 92.1).
 */
export function buildClaudeCodeSnippet(): string | null {
  const config = resolveMcpLaunchConfig({
    host: 'claude-code',
    profile: SNIPPET_PROFILE,
  });
  if (launchPathRefusal(config)) return null;
  const { command, args, env } = config;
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
 * The Codex `config.toml` table for this install, with the snippet profile
 * (Story 70.5, D4). The host id comes from the shared ChatGPT/Codex row of
 * the AD-26 host table (Story 92.1), which the caller passes in: this module
 * must not import the table, which imports it. `null` while the launch path
 * is refused.
 */
export function buildCodexSnippet(host: AssistantHostId): string | null {
  const config = resolveMcpLaunchConfig({ host, profile: SNIPPET_PROFILE });
  if (launchPathRefusal(config)) return null;
  const { command, args, env } = config;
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

/** `KEY=<value>` shell assignments: only the value is quoted. */
export function envAssignments(env: Record<string, string>): string[] {
  return Object.entries(env).map(
    ([key, value]) => `${key}=${shellQuote(value)}`
  );
}

/**
 * The Skill Pack install command for the copyable setup (Story 92.6): runs
 * the proxy with `--install-skill` into `<homeDir>/.agents/skills`, the
 * shared skills folder AD-30 names for Codex and Claude Code. `homeDir` is
 * absolute (`app.getPath('home')`), so the command never relies on `~`.
 *
 * POSIX shell (DW-1031: the `VAR=1 cmd` prefix does not work in cmd.exe or
 * PowerShell). Each env assignment is `KEY=<quoted value>`, so it stays an
 * assignment (`ELECTRON_RUN_AS_NODE=1`); every other token goes through
 * {@link shellQuote}. No descriptor, host or
 * profile: the skill command runs before the proxy parses its own
 * arguments. `null` while the launch path is refused (Story 92.1).
 */
export function buildSkillInstallCommand(homeDir: string): string | null {
  const config = resolveMcpLaunchConfig();
  if (launchPathRefusal(config)) return null;
  const { command, env, serverPath } = config;
  return [
    ...envAssignments(env),
    ...[
      command,
      serverPath,
      SKILL_INSTALL_ARG,
      join(homeDir, '.agents', 'skills'),
    ].map(shellQuote),
  ].join(' ');
}
