// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent catalog — the one static definition of every agent tool (Story 69.3).
 * See `entries.ts`.
 */

import { AGENT_CATALOG } from './entries';
import type { AgentCatalogEntry, AgentToolName } from './entries';
import type { AgentProfile } from './types';

export * from './entries';
export type * from './types';

const BY_NAME: ReadonlyMap<string, AgentCatalogEntry> = new Map(
  AGENT_CATALOG.map((entry) => [entry.name, entry])
);

/** True when `name` is a tool in the catalog. */
export function isAgentToolName(name: unknown): name is AgentToolName {
  return typeof name === 'string' && BY_NAME.has(name);
}

/**
 * The catalog entry for `name`. Throws on an unknown or retired name: there is
 * no fallback class, so a tool that is not catalogued cannot be registered,
 * audited or documented.
 */
export function getCatalogEntry(name: string): AgentCatalogEntry {
  const entry = BY_NAME.get(name);
  if (!entry) {
    throw new Error(`Unknown agent tool "${name}": it is not in the catalog`);
  }
  return entry;
}

/** The catalog entries a profile registers, in catalog order. */
export function catalogForProfile(
  profile: AgentProfile
): readonly AgentCatalogEntry[] {
  return AGENT_CATALOG.filter((entry) =>
    (entry.profiles as readonly AgentProfile[]).includes(profile)
  );
}
