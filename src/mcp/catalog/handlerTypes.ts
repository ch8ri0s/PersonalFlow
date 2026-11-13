// SPDX-License-Identifier: EUPL-1.2
/**
 * Handler-side types for agent tools (Story 69.3).
 *
 * A handler is a function of its parsed arguments, created from the services
 * it is bound to. It never sees the consent gate: the call-time gate wraps it
 * in `registerCatalog`.
 */

import type { ServiceContainer } from '../types';
import type { AgentToolArgs } from './entries';
import type { AgentSurfaceServices, AgentToolEntry } from './types';

/**
 * Interim reaches past the service layer, each with its exit story. The
 * allowlist in `tests/unit/mcp/catalog/catalogBindings.test.ts` pins exactly
 * these four (tool, member) pairs and may only shrink:
 *
 * - `record-interaction` → `repositoryManager` (exit: 78.1)
 * - `update-contact` → `db` (exit: 70.2)
 * - `crm-summary` → `db` (exit: 70.2)
 * - `propose-contact` → `aiSuggestionRepository` (exit: 77.6)
 */
export type InterimNonServiceReach = Pick<
  ServiceContainer,
  'db' | 'repositoryManager' | 'aiSuggestionRepository'
>;

/** What a handler factory receives. */
export type AgentHandlerServices = AgentSurfaceServices &
  InterimNonServiceReach;

/** Result shape every agent tool handler returns (an MCP `CallToolResult`). */
export interface AgentToolResult {
  content: { type: 'text'; text: string }[];
  isError?: boolean;
}

export type AgentToolHandler<TEntry extends AgentToolEntry> = (
  args: AgentToolArgs<TEntry>
) => Promise<AgentToolResult>;

export type AgentToolHandlerFactory<TEntry extends AgentToolEntry> = (
  services: AgentHandlerServices
) => AgentToolHandler<TEntry>;
