// SPDX-License-Identifier: EUPL-1.2
/**
 * Settings deep-link navigation (Story 69.9).
 *
 * A panel inside one Settings tab can ask the page to open another tab and a
 * section in it — e.g. AI Agent Access → Privacy → Audit Log, highlighting the
 * audit entry it just recorded, or Agent Activity (Story 71.6). The page owns the request: `TabsContent`
 * unmounts inactive tabs, so the target panel is not mounted when the event
 * fires and cannot listen for it itself. `useSettingsNavigateListener` stores
 * the request and hands it to the target panel as props.
 */

/** Window event the Settings page listens for. */
export const SETTINGS_NAVIGATE_EVENT = 'personalflow:settings-navigate';

export interface PrivacyAuditNavigateDetail {
  tab: 'privacy';
  section: 'audit';
  /** Audit entry to highlight once the Audit Log is open. */
  entryId?: string;
}

/** Story 71.6: open the Agent Activity tab. */
export interface AgentActivityNavigateDetail {
  tab: 'agentActivity';
}

export type SettingsNavigateDetail =
  PrivacyAuditNavigateDetail | AgentActivityNavigateDetail;

/** The Settings tab id of Agent Activity (Story 71.6). */
export const AGENT_ACTIVITY_TAB = 'agentActivity';

/** Open Privacy → Audit Log, optionally highlighting one entry. */
export function navigateToPrivacyAudit(entryId?: string): void {
  const detail: SettingsNavigateDetail = {
    tab: 'privacy',
    section: 'audit',
    ...(entryId ? { entryId } : {}),
  };
  window.dispatchEvent(new CustomEvent(SETTINGS_NAVIGATE_EVENT, { detail }));
}

/** Story 71.6: open Settings → Agent Activity (the tray, AI Agent Access). */
export function navigateToAgentActivity(): void {
  const detail: AgentActivityNavigateDetail = { tab: AGENT_ACTIVITY_TAB };
  window.dispatchEvent(new CustomEvent(SETTINGS_NAVIGATE_EVENT, { detail }));
}

export function isSettingsNavigateDetail(
  value: unknown
): value is SettingsNavigateDetail {
  if (!value || typeof value !== 'object') return false;
  const detail = value as Record<string, unknown>;
  if (detail.tab === AGENT_ACTIVITY_TAB) return true;
  return (
    detail.tab === 'privacy' &&
    detail.section === 'audit' &&
    (detail.entryId === undefined || typeof detail.entryId === 'string')
  );
}

/**
 * Story 70.6 / 71.6 — router state that asks the Settings page to open
 * Agent Activity once it is mounted (the tray's Agent Activity reaches
 * Settings from any route, so no Settings listener exists when it
 * navigates).
 */
export interface AgentActivityRouterState {
  openAgentActivity: true;
}

export function agentActivityRouterState(): AgentActivityRouterState {
  return { openAgentActivity: true };
}

export function isAgentActivityRouterState(
  value: unknown
): value is AgentActivityRouterState {
  return (
    !!value &&
    typeof value === 'object' &&
    (value as Record<string, unknown>).openAgentActivity === true
  );
}
