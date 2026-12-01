// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.9 — router state that asks the Settings page to open
 * Integrations → AI Agent Access once it is mounted. A pending host's
 * first-call notice reaches Settings from any route (main sends
 * `app:open-agent-access`), so no Settings listener exists when it
 * navigates. Kept apart from `settingsNavigation.ts` (Story 71.6 edits it).
 */

/** The Settings tab that holds AI Agent Access. */
export const AGENT_ACCESS_TAB = 'integrations';

/** `data-testid` of the AI Agent Access card (`MCPSettingsSection`). */
export const AGENT_ACCESS_SECTION_TEST_ID = 'mcp-settings-section';

export interface AgentAccessRouterState {
  openAgentAccess: true;
}

export function agentAccessRouterState(): AgentAccessRouterState {
  return { openAgentAccess: true };
}

export function isAgentAccessRouterState(
  value: unknown
): value is AgentAccessRouterState {
  return (
    !!value &&
    typeof value === 'object' &&
    (value as Record<string, unknown>).openAgentAccess === true
  );
}
