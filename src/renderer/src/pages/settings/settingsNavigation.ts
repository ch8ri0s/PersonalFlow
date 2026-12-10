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

/**
 * Story 92.5 (D5): open the AI Providers tab (the local-AI path). Story
 * 91.9: `guide: 'localAi'` opens it with the local AI guide showing.
 */
export interface AiProvidersNavigateDetail {
  tab: 'aiProviders';
  guide?: 'localAi';
}

export type SettingsNavigateDetail =
  | PrivacyAuditNavigateDetail
  | AgentActivityNavigateDetail
  | AiProvidersNavigateDetail;

/** The Settings tab id of Agent Activity (Story 71.6). */
export const AGENT_ACTIVITY_TAB = 'agentActivity';

/** The Settings tab id of AI Providers (Story 92.5). */
export const AI_PROVIDERS_TAB = 'aiProviders';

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

/** Story 92.5 (D5): open Settings → AI Providers. */
export function navigateToAiProviders(): void {
  const detail: AiProvidersNavigateDetail = { tab: AI_PROVIDERS_TAB };
  window.dispatchEvent(new CustomEvent(SETTINGS_NAVIGATE_EVENT, { detail }));
}

/** Story 91.9: open Settings → AI Providers with the local AI guide open. */
export function navigateToLocalAIGuide(): void {
  const detail: AiProvidersNavigateDetail = {
    tab: AI_PROVIDERS_TAB,
    guide: 'localAi',
  };
  window.dispatchEvent(new CustomEvent(SETTINGS_NAVIGATE_EVENT, { detail }));
}

/**
 * Move focus to a Settings tab's trigger (`data-settings-tab`), e.g. after a
 * panel that held focus asked for another tab and unmounted with the switch.
 */
export function focusSettingsTab(tabId: string): void {
  document
    .querySelector<HTMLElement>(`[data-settings-tab="${tabId}"]`)
    ?.focus();
}

export function isSettingsNavigateDetail(
  value: unknown
): value is SettingsNavigateDetail {
  if (!value || typeof value !== 'object') return false;
  const detail = value as Record<string, unknown>;
  if (detail.tab === AGENT_ACTIVITY_TAB) return true;
  if (detail.tab === AI_PROVIDERS_TAB) {
    return detail.guide === undefined || detail.guide === 'localAi';
  }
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

/**
 * Story 91.9 — router state that asks the Settings page to open AI Providers
 * with the local AI guide once it is mounted (the chat's and the palette's
 * "Set up local AI" links reach Settings from any route, so no Settings
 * listener exists when they navigate). Replaces Story 91.4's
 * `openAiProviders` state (DW-1010, DW-1100).
 */
export interface LocalAIGuideRouterState {
  openLocalAIGuide: true;
}

export function localAIGuideRouterState(): LocalAIGuideRouterState {
  return { openLocalAIGuide: true };
}

export function isLocalAIGuideRouterState(
  value: unknown
): value is LocalAIGuideRouterState {
  return (
    !!value &&
    typeof value === 'object' &&
    (value as Record<string, unknown>).openLocalAIGuide === true
  );
}
