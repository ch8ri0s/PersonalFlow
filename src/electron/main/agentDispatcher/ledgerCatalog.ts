// SPDX-License-Identifier: EUPL-1.2
/**
 * What the ledger serves (Story 70.2): the session profile's catalog entries
 * whose class is in {@link LEDGER_SERVED_CLASSES}, and their `catalog`
 * descriptors.
 *
 * Story 77.1 serves `propose-only` tools (`propose-contact`): their mode
 * comes from the 71.3 grant, which defaults to `propose`. Story 77.4 serves
 * one write tool by name, `add-contact`, whose handler only ever queues a
 * proposal ({@link LEDGER_SERVED_WRITE_TOOLS}). Every other write tool stays
 * unlisted until it proposes too (`update-contact`, the 77.5 tools), and a
 * call to one is refused `NOT_AVAILABLE_TO_HOSTS`. Nothing else decides what
 * is served. The rule itself lives in `mcp/catalog/served.ts`, which the
 * skill generator reads too; it is re-exported here.
 */
import { toJsonSchemaCompat } from '@modelcontextprotocol/sdk/server/zod-json-schema-compat.js';
import { servedEntries } from '../../../mcp/catalog/served';
import { renderServerInstructions } from '../../../mcp/catalog/serverInstructions';
export {
  LEDGER_SERVED_CLASSES,
  LEDGER_SERVED_WRITE_TOOLS,
  isLedgerServed,
  servedEntries,
} from '../../../mcp/catalog/served';
import type {
  AgentCatalogEntry,
  AgentProfile,
  AgentToolAnnotations,
} from '../../../mcp/catalog';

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
  /** The MCP `instructions` the proxy sends at `initialize`. */
  instructions: string;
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
    instructions: renderServerInstructions(profile),
  };
}
