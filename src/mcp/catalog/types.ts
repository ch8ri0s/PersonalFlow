// SPDX-License-Identifier: EUPL-1.2
/**
 * Agent catalog types — one service-free descriptor per agent tool.
 *
 * Import boundary (pinned by `tests/unit/mcp/catalog/catalogBoundary.test.ts`):
 * `src/mcp/catalog/**` imports only `zod` and `src/shared/agentSurface.ts`.
 * The 70.5 stdio proxy bundles this directory, so a service, repository or
 * tool-file import here would drag the database into the proxy.
 */

import type * as z from 'zod/v4';

/**
 * What a tool does to the graph. Finer than today's consent categories: the
 * per-host gate (71.3) grants each class separately. Until then
 * {@link toolCategoryForClass} folds every non-read class into `write`.
 */
export type ToolClass =
  'read' | 'write' | 'propose-only' | 'merge' | 'dismiss-proposal';

/** Tool profile a host session declares; `slim` is a curated subset. */
export type ToolProfile = 'full' | 'slim';

/** MCP tool annotations (hints to the host; never a security boundary). */
export interface ToolAnnotations {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
}

/** One agent tool, described once. Holds no handler and no service. */
export interface CatalogEntry<
  Name extends string = string,
  Shape extends z.ZodRawShape = z.ZodRawShape,
> {
  name: Name;
  title: string;
  description: string;
  /** Zod raw shape; the server validates calls against `z.object(shape)`. */
  inputSchema: Shape;
  class: ToolClass;
  profiles: readonly ToolProfile[];
  annotations: ToolAnnotations;
}

/** Typed identity: keeps the literal name and the schema shape. */
export function defineEntry<
  const Name extends string,
  Shape extends z.ZodRawShape,
>(entry: CatalogEntry<Name, Shape>): CatalogEntry<Name, Shape> {
  return entry;
}

/** Parsed arguments a handler receives for an entry. */
export type EntryArgs<E extends CatalogEntry> = z.infer<
  z.ZodObject<E['inputSchema']>
>;

/** Today's consent category (`src/mcp/consent.ts` `ToolCategory`). */
export type GateCategory = 'read' | 'write';

/**
 * Map a class onto today's consent gate (until 71.3): read → `read`,
 * everything else → `write`. There is no `delete` class: nothing on the agent
 * surface deletes (AD-23).
 */
export function toolCategoryForClass(toolClass: ToolClass): GateCategory {
  return toolClass === 'read' ? 'read' : 'write';
}
