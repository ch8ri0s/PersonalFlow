// SPDX-License-Identifier: EUPL-1.2
/**
 * Handler-side types for agent tools (Story 69.3).
 *
 * A handler is a function of its parsed arguments and the call's agent read
 * scope, created from the services it is bound to. It never sees the consent gate: the call-time gate wraps it
 * in `registerCatalog`.
 */

import type { InterimRepositoryReach } from '../types';
import type { AgentToolArgs } from './entries';
import type { AgentSurfaceServices, AgentToolEntry } from './types';
import type { AgentReadScope } from '../../types/kg/agentReadScopeToken';
import type { AgentToolMode } from '../../shared/agentSurface/agentHostGrant';

/**
 * Interim reaches past the service layer, each with its exit story. No `db`
 * (Story 70.2 moved `crm-summary` and `update-contact` behind services). The
 * allowlist in `tests/unit/mcp/catalog/catalogBindings.test.ts` pins exactly
 * these three (tool, member) pairs — across every plugin file, a helper
 * counting for the tool it is mapped to — and may only shrink:
 *
 * - `record-interaction` → `repositoryManager` (exit: 78.1)
 * - `propose-contact` → `aiSuggestionRepository` (exit: 77.6)
 * - `link-contacts` → `aiSuggestionRepository` (exit: 77.6), through its
 *   helper `plugins/relationships/relationProposal.ts` (Story 95.7)
 */
export type InterimNonServiceReach = InterimRepositoryReach;

/** What a handler factory receives. */
export type AgentHandlerServices = AgentSurfaceServices &
  InterimNonServiceReach;

/** Result shape every agent tool handler returns (an MCP `CallToolResult`). */
export interface AgentToolResult {
  content: { type: 'text'; text: string }[];
  isError?: boolean;
  /**
   * MCP result metadata. Story 72.4: every result leaving the agent surface
   * carries `{ via: "PersonalFLOW" }` here (`responseFilter/envelope.ts`).
   */
  _meta?: Record<string, unknown>;
}

/**
 * What every tool call carries besides its arguments (Story 72.5): the agent
 * read scope, built once per call by the dispatcher or the headless gate,
 * after the gate and the pre-tool id check.
 */
export interface AgentToolCallContext {
  scope: AgentReadScope;
  /**
   * Story 77.1: who is calling, filled by the ledger dispatcher from its call
   * context. Absent on the headless MCP path (until 70.8), where a proposal
   * keeps the legacy `mcp-agent` stamp.
   */
  caller?: AgentToolCaller;
  /**
   * Story 77.4: the tool's mode on the grant the gate admitted this call
   * with — on the ledger from the admitted grant snapshot, on the headless
   * path from the admitted grant row. `off` never reaches a handler (the
   * gate refuses `TOOL_OFF`). A write tool treats `direct` as `propose`
   * until Story 79.2, and an absent mode as `propose` too.
   */
  mode?: AgentToolMode;
  /**
   * Story 90.6: which contact-detail kinds a lookup may match on, derived by
   * the caller (`lookupMatchingFor`) from the redaction settings the
   * response filter applies to this call, so a lookup never matches a kind
   * the assistant does not receive. Handlers never read the settings
   * themselves (AD-22). Absent: match neither.
   */
  contact_lookup?: ContactLookupMatching;
}

/** The contact-detail kinds a lookup may match on (Story 90.6). */
export interface ContactLookupMatching {
  match_phones: boolean;
  match_emails: boolean;
}

/** The ledger session a dispatcher-routed call belongs to (Story 77.1). */
export interface AgentToolCaller {
  host_id: string;
  session_id: string;
  /** ISO time the dispatcher received the call. */
  at: string;
}

export type AgentToolHandler<TEntry extends AgentToolEntry> = (
  args: AgentToolArgs<TEntry>,
  context: AgentToolCallContext
) => Promise<AgentToolResult>;

export type AgentToolHandlerFactory<TEntry extends AgentToolEntry> = (
  services: AgentHandlerServices
) => AgentToolHandler<TEntry>;
