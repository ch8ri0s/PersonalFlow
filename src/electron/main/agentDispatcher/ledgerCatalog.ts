// SPDX-License-Identifier: EUPL-1.2
/**
 * What the ledger serves (Story 70.2): the session profile's catalog entries
 * whose class is in {@link LEDGER_SERVED_CLASSES}, and their `catalog`
 * descriptors.
 *
 * Story 77.1 serves `propose-only` tools (`propose-contact`): their mode
 * comes from the 71.3 grant, which defaults to `propose`. Write tools are not
 * listed until 77.4 / 77.5, and a call to one is refused
 * `NOT_AVAILABLE_TO_HOSTS`. Nothing else decides what is served.
 */
import { toJsonSchemaCompat } from '@modelcontextprotocol/sdk/server/zod-json-schema-compat.js';
import { catalogForProfile } from '../../../mcp/catalog';
import type {
  AgentCatalogEntry,
  AgentProfile,
  AgentToolAnnotations,
  AgentToolClass,
} from '../../../mcp/catalog';

/** The tool classes the ledger serves. 77.4 / 77.5 add `write`. */
export const LEDGER_SERVED_CLASSES: readonly AgentToolClass[] = [
  'read',
  'propose-only',
];

/** One `catalog` entry, as the proxy relays it to `tools/list`. */
export interface LedgerCatalogTool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: AgentToolAnnotations;
}

export interface LedgerCatalogResult {
  tools: LedgerCatalogTool[];
}

/** The served entries of `profile`, in catalog order. */
export function servedEntries(
  profile: AgentProfile
): readonly AgentCatalogEntry[] {
  return catalogForProfile(profile).filter((entry) =>
    LEDGER_SERVED_CLASSES.includes(entry.class)
  );
}

/** The served entry called `name` for `profile`, or null. */
export function findServedEntry(
  profile: AgentProfile,
  name: string
): AgentCatalogEntry | null {
  return servedEntries(profile).find((entry) => entry.name === name) ?? null;
}

/**
 * The JSON Schema of an entry's input, converted exactly as the MCP SDK's
 * `tools/list` converts it (same function, same options), so a host sees the
 * same schema through the proxy as from the headless server.
 */
export function entryInputSchema(
  entry: AgentCatalogEntry
): Record<string, unknown> {
  return toJsonSchemaCompat(entry.input, {
    strictUnions: true,
    pipeStrategy: 'input',
  });
}

/** The `catalog` result for a session profile. */
export function ledgerCatalog(profile: AgentProfile): LedgerCatalogResult {
  return {
    tools: servedEntries(profile).map((entry) => ({
      name: entry.name,
      title: entry.title,
      description: entry.description,
      inputSchema: entryInputSchema(entry),
      annotations: { ...entry.annotations },
    })),
  };
}
