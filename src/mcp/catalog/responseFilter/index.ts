// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4: the agent response filter, shared by the ledger dispatcher and
 * the headless MCP server.
 */
export { applyResponseFilter, filterPayload } from './applyResponseFilter';
export { AGENT_SURFACE_VIA, withAgentMarker, type EntityRef } from './envelope';
export {
  STRICTEST_FILTER_SETTINGS,
  createGrantSettingsResolver,
  lookupMatchingFor,
  type GrantRedactionSource,
  type GrantSettingsResolver,
  type ResponseFilterSettings,
} from './settings';
export { TOOL_PROJECTIONS } from './toolProjections';
