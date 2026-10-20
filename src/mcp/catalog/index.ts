// SPDX-License-Identifier: EUPL-1.2
/**
 * The agent catalog — every agent-facing tool, defined exactly once.
 *
 * Server registration (`src/mcp/registerCatalog.ts`), the audit wrapper
 * (`src/mcp/audit.ts`) and the SKILL.md collector
 * (`src/mcp/skill/collectSkillCatalog.ts`) all read this list. Handlers are
 * bound separately in `src/mcp/toolHandlers.ts`, so this directory stays free
 * of services and bundleable into the stdio proxy (70.5).
 *
 * Nothing here deletes or merges (AD-23): `delete-contact`, the delete branch
 * of `remove-relation` and `merge-contacts` are not entries, and a call to any
 * name that is not an entry is refused with `NOT_AVAILABLE_TO_HOSTS`.
 */

import type { ToolProfile } from './types';
import { CONTACT_ENTRIES } from './entries/contacts';
import { RELATIONSHIP_ENTRIES } from './entries/relationships';
import { MAINTENANCE_ENTRIES } from './entries/maintenance';
import { GRAPH_ENTRIES } from './entries/graph';

export type {
  CatalogEntry,
  EntryArgs,
  GateCategory,
  ToolAnnotations,
  ToolClass,
  ToolProfile,
} from './types';
export { defineEntry, toolCategoryForClass } from './types';

/** Every agent tool, in the order hosts see them. */
export const AGENT_CATALOG = [
  ...CONTACT_ENTRIES,
  ...RELATIONSHIP_ENTRIES,
  ...MAINTENANCE_ENTRIES,
  ...GRAPH_ENTRIES,
] as const;

export type AgentCatalogEntry = (typeof AGENT_CATALOG)[number];
export type CatalogName = AgentCatalogEntry['name'];

/** The catalog entry named `N`. */
export type CatalogEntryFor<N extends CatalogName> = Extract<
  AgentCatalogEntry,
  { name: N }
>;

const BY_NAME: ReadonlyMap<string, AgentCatalogEntry> = new Map(
  AGENT_CATALOG.map((entry) => [entry.name, entry])
);

export function isCatalogName(name: string): name is CatalogName {
  return BY_NAME.has(name);
}

/**
 * The entry for `name`. Throws on an unknown name: a tool's class comes only
 * from the catalog, and an unclassified tool must fail loudly, never default
 * to `read`.
 */
export function catalogEntry(name: string): AgentCatalogEntry {
  const entry = BY_NAME.get(name);
  if (!entry) {
    throw new Error(
      `Unknown agent tool "${name}": it has no entry in the agent catalog (src/mcp/catalog).`
    );
  }
  return entry;
}

/** The entries a session with `profile` sees, in catalog order. */
export function catalogForProfile(
  profile: ToolProfile
): readonly AgentCatalogEntry[] {
  return AGENT_CATALOG.filter((entry) =>
    (entry.profiles as readonly ToolProfile[]).includes(profile)
  );
}
