// SPDX-License-Identifier: EUPL-1.2
/**
 * The AD-26 host table (Story 92.1): for every assistant PersonalFLOW can
 * place itself into, the config file, the server key and the `--host` id.
 * It is the content source the host-config writer (Story 92.3, AD-30) reads;
 * the writer places what this module renders and never builds arguments.
 *
 * Two rows only:
 * - Claude Desktop, on `claude_desktop_config.json`.
 * - ChatGPT desktop and Codex, which share `~/.codex/config.toml`, one row
 *   and one id, `codex-cli` (owner decision 2026-12-07): existing grants need
 *   no migration. Its label id is `chatgpt-desktop` ("ChatGPT desktop"),
 *   which stays in `ASSISTANT_HOST_IDS` for labels and audit records, but no
 *   row maps a file to it.
 *
 * Snippet-only hosts (Claude Code, Cursor, ...) get no row.
 *
 * Pure apart from {@link renderHostConfigEntry}, which reads the current
 * install through `resolveMcpLaunchConfig`. No file I/O happens here.
 */

import { posix, win32 } from 'node:path';
import type { AssistantHostId } from '../../shared/agentSurface/agentSurfaceTypes';
import {
  MCP_SERVER_KEY,
  SNIPPET_PROFILE,
  launchPathRefusal,
  resolveMcpLaunchConfig,
  type LaunchRefusal,
} from './mcpLaunchConfig';

/**
 * A host id a row may carry: never the label-only id, the shared "Other
 * assistant" id (Story 92.7: a copyable setup, no config file) or the
 * reserved id.
 */
export type HostTableHostId = Exclude<
  AssistantHostId,
  'chatgpt-desktop' | 'other-assistant' | 'legacy-unnamed'
>;

/** Platforms the table documents. Any other platform has no location. */
export type HostTablePlatform = 'darwin' | 'win32';

/** How a config file is edited: JSON merge or TOML text edit (AD-30). */
export type HostConfigFormat = 'claude-json' | 'codex-toml';

/** Windows paths stay `not-verified` until Story 70.9. */
export type HostLocationVerification = 'verified' | 'not-verified';

/** Directory a config path starts from. */
export type HostLocationBase = 'home' | 'appData';

export interface HostConfigLocationSpec {
  base: HostLocationBase;
  segments: readonly string[];
  verification: HostLocationVerification;
}

export interface AssistantHostRow {
  /** The `--host` id the entry launches with, and the grant key. */
  hostId: HostTableHostId;
  /** The id whose label the UI shows for this row. */
  labelHostId: AssistantHostId;
  format: HostConfigFormat;
  /** Key of PersonalFLOW's entry inside the config file. */
  serverKey: string;
  platforms: Readonly<Record<HostTablePlatform, HostConfigLocationSpec>>;
}

const CLAUDE_DESKTOP_SEGMENTS = ['Claude', 'claude_desktop_config.json'];
const CODEX_SEGMENTS = ['.codex', 'config.toml'];

export const ASSISTANT_HOST_TABLE: readonly AssistantHostRow[] = [
  {
    hostId: 'claude-desktop',
    labelHostId: 'claude-desktop',
    format: 'claude-json',
    serverKey: MCP_SERVER_KEY,
    platforms: {
      // ~/Library/Application Support/Claude/claude_desktop_config.json
      darwin: {
        base: 'appData',
        segments: CLAUDE_DESKTOP_SEGMENTS,
        verification: 'verified',
      },
      // %APPDATA%\Claude\claude_desktop_config.json
      win32: {
        base: 'appData',
        segments: CLAUDE_DESKTOP_SEGMENTS,
        verification: 'not-verified',
      },
    },
  },
  {
    hostId: 'codex-cli',
    labelHostId: 'chatgpt-desktop',
    format: 'codex-toml',
    serverKey: MCP_SERVER_KEY,
    platforms: {
      // ~/.codex/config.toml
      darwin: {
        base: 'home',
        segments: CODEX_SEGMENTS,
        verification: 'verified',
      },
      // %USERPROFILE%\.codex\config.toml
      win32: {
        base: 'home',
        segments: CODEX_SEGMENTS,
        verification: 'not-verified',
      },
    },
  },
];

/**
 * Reject a table that maps one config file and key to two host ids (two
 * writers would fight over one entry), or that gives one id two rows (the
 * second would be dead config). Keys on platform + base + segments +
 * server key, never on resolved paths. Not called at module load (a throw
 * there would crash main at startup); the CI test is the gate.
 */
export function assertOneIdPerConfigEntry(
  rows: readonly AssistantHostRow[]
): void {
  const owners = new Map<string, HostTableHostId>();
  const seenIds = new Set<HostTableHostId>();
  for (const row of rows) {
    if (seenIds.has(row.hostId)) {
      throw new Error(`Host table has two rows for ${row.hostId}`);
    }
    seenIds.add(row.hostId);
    for (const [platform, spec] of Object.entries(row.platforms)) {
      const key = [
        platform,
        spec.base,
        spec.segments.join('/').toLowerCase(),
        row.serverKey,
      ].join('|');
      const owner = owners.get(key);
      if (owner !== undefined && owner !== row.hostId) {
        throw new Error(
          `Host table maps ${platform} ${spec.segments.join('/')} key "${row.serverKey}" to two ids: ${owner} and ${row.hostId}`
        );
      }
      owners.set(key, row.hostId);
    }
  }
}

/** The row for a host id, or `undefined` when the host has none. */
export function findHostRow(
  hostId: AssistantHostId
): AssistantHostRow | undefined {
  return ASSISTANT_HOST_TABLE.find((row) => row.hostId === hostId);
}

/** The shared ChatGPT desktop + Codex row (the one `config.toml` row). */
export function codexTomlRow(): AssistantHostRow {
  const row = ASSISTANT_HOST_TABLE.find((r) => r.format === 'codex-toml');
  if (!row) throw new Error('Host table has no codex-toml row');
  return row;
}

export interface HostConfigLocationInput {
  platform: NodeJS.Platform;
  homeDir: string;
  appDataDir: string;
}

export interface HostConfigLocation {
  path: string;
  verification: HostLocationVerification;
}

function isTablePlatform(
  platform: NodeJS.Platform
): platform is HostTablePlatform {
  return platform === 'darwin' || platform === 'win32';
}

/**
 * Where a row's config file lives on a platform, or `null` for a platform
 * the table does not document. Pure: the caller injects the directories
 * (Electron's `appData` is `~/Library/Application Support` on macOS and
 * `%APPDATA%` on Windows). Joins with the target platform's separator.
 */
export function resolveHostConfigLocation(
  row: AssistantHostRow,
  input: HostConfigLocationInput
): HostConfigLocation | null {
  if (!isTablePlatform(input.platform)) return null;
  const spec = row.platforms[input.platform];
  const base = spec.base === 'home' ? input.homeDir : input.appDataDir;
  const join = input.platform === 'win32' ? win32.join : posix.join;
  return {
    path: join(base, ...spec.segments),
    verification: spec.verification,
  };
}

/** The launch entry placed under the server key. */
export interface HostConfigEntry {
  command: string;
  args: string[];
  env: Record<string, string>;
}

export type HostConfigEntryRender =
  | {
      ok: true;
      hostId: HostTableHostId;
      format: HostConfigFormat;
      serverKey: string;
      entry: HostConfigEntry;
    }
  | { ok: false; hostId: HostTableHostId; refusal: LaunchRefusal };

/**
 * Render a row's entry for the current install, or the reason it is refused
 * (a translocated or toolchain launch path, AD-26). `null` when the host has
 * no row. The command, arguments and env come only from
 * `resolveMcpLaunchConfig`; this table never builds arguments.
 */
export function renderHostConfigEntry(
  hostId: AssistantHostId
): HostConfigEntryRender | null {
  const row = findHostRow(hostId);
  if (!row) return null;
  const config = resolveMcpLaunchConfig({
    host: row.hostId,
    profile: SNIPPET_PROFILE,
  });
  const refusal = launchPathRefusal(config);
  if (refusal) return { ok: false, hostId: row.hostId, refusal };
  return {
    ok: true,
    hostId: row.hostId,
    format: row.format,
    serverKey: row.serverKey,
    entry: { command: config.command, args: config.args, env: config.env },
  };
}
