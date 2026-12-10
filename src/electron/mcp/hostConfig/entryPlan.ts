// SPDX-License-Identifier: EUPL-1.2
/**
 * What a format module (`claudeJsonEntry`, `codexTomlEntry`) decides about a
 * config file before anything is written (Story 92.3, removal Story 92.8).
 * Pure data.
 */
import { isDeepStrictEqual } from 'node:util';

export type EntryPlan =
  /** Not valid JSON/TOML (or not an object at the root). */
  | { kind: 'malformed' }
  /** Valid, but laid out so a minimal edit is unsafe, or the post-check failed. */
  | { kind: 'unsupported_layout' }
  /** Another key already launches the PersonalFLOW proxy. */
  | { kind: 'already_present'; existing_key: string }
  /** The entry is already current: leave every byte alone. */
  | { kind: 'unchanged' }
  /** The new file text. */
  | { kind: 'edit'; text: string };

/**
 * What a format module decides about removing PersonalFLOW's entry (Story
 * 92.8). Only `servers.<serverKey>` launching the proxy is ever removed.
 */
export type RemovalPlan =
  /** No file, or no `servers.<serverKey>` and no proxy entry elsewhere. */
  | { kind: 'absent' }
  /**
   * Not ours to remove: `servers.<serverKey>` does not launch the proxy
   * (no `existing_key`), or only another key launches it (`existing_key`).
   */
  | { kind: 'not_ours'; existing_key?: string }
  /** Not valid JSON/TOML (or not an object at the root). */
  | { kind: 'malformed' }
  /** A layout a minimal edit cannot change safely, or the post-check failed. */
  | { kind: 'unsupported_layout' }
  /** The new file text; `other_key` also launches the proxy (left as is). */
  | { kind: 'edit'; text: string; other_key?: string };

/** End of the proxy argument (`dist-mcp/mcp/server.js`, Story 70.5). */
const PROXY_ENTRY_SUFFIX = 'dist-mcp/mcp/server.js';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Does this server entry launch the PersonalFLOW stdio proxy? */
export function launchesProxy(server: unknown): boolean {
  if (!isRecord(server) || !Array.isArray(server.args)) return false;
  return server.args.some(
    (arg) =>
      typeof arg === 'string' &&
      arg.replaceAll('\\', '/').endsWith(PROXY_ENTRY_SUFFIX)
  );
}

/** The first key other than `serverKey` whose entry launches the proxy. */
export function findOtherProxyKey(
  servers: unknown,
  serverKey: string
): string | null {
  if (!isRecord(servers)) return null;
  for (const [key, server] of Object.entries(servers)) {
    if (key !== serverKey && launchesProxy(server)) return key;
  }
  return null;
}

/**
 * Removal (Story 92.8), before any text is touched: `absent` or `not_ours`
 * from the parsed servers table, or `null` when `servers[serverKey]`
 * launches the proxy and is ours to remove.
 */
export function removalPrecheck(
  servers: unknown,
  serverKey: string
): Extract<RemovalPlan, { kind: 'absent' | 'not_ours' }> | null {
  if (!isRecord(servers)) return { kind: 'absent' };
  if (!Object.hasOwn(servers, serverKey)) {
    const otherKey = findOtherProxyKey(servers, serverKey);
    return otherKey
      ? { kind: 'not_ours', existing_key: otherKey }
      : { kind: 'absent' };
  }
  return launchesProxy(servers[serverKey]) ? null : { kind: 'not_ours' };
}

/**
 * Removal's post-check (Story 92.8): the edited document parses, no longer
 * holds `servers[serverKey]`, and nothing else changed. Gives the `edit`
 * plan (naming another proxy key left in place), or `unsupported_layout`.
 */
export function removalResult(
  before: Record<string, unknown>,
  after: Record<string, unknown> | null,
  keys: { serversKey: string; serverKey: string; text: string }
): RemovalPlan {
  const afterServers = after?.[keys.serversKey];
  if (
    !after ||
    (isRecord(afterServers) && Object.hasOwn(afterServers, keys.serverKey)) ||
    !onlyEntryDiffers(before, after, keys.serversKey, keys.serverKey)
  ) {
    return { kind: 'unsupported_layout' };
  }
  const otherKey = findOtherProxyKey(before[keys.serversKey], keys.serverKey);
  return otherKey
    ? { kind: 'edit', text: keys.text, other_key: otherKey }
    : { kind: 'edit', text: keys.text };
}

/**
 * Compare two parsed documents with `servers[serverKey]` removed from both
 * (and the servers table itself when that leaves it empty). True when
 * nothing but PersonalFLOW's entry differs.
 */
export function onlyEntryDiffers(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  serversKey: string,
  serverKey: string
): boolean {
  return isDeepStrictEqual(
    withoutEntry(before, serversKey, serverKey),
    withoutEntry(after, serversKey, serverKey)
  );
}

function withoutEntry(
  doc: Record<string, unknown>,
  serversKey: string,
  serverKey: string
): Record<string, unknown> {
  const servers = doc[serversKey];
  if (!isRecord(servers)) return doc;
  const { [serverKey]: _dropped, ...others } = servers;
  const { [serversKey]: _servers, ...rest } = doc;
  return Object.keys(others).length === 0
    ? rest
    : { ...rest, [serversKey]: others };
}
