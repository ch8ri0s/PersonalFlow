// SPDX-License-Identifier: EUPL-1.2
/**
 * Settings deep-link navigation (Story 69.9).
 *
 * A panel inside one Settings tab can ask the page to open another tab and a
 * section in it — e.g. AI Agent Access → Privacy → Audit Log, highlighting the
 * audit entry it just recorded. The page owns the request: `TabsContent`
 * unmounts inactive tabs, so the target panel is not mounted when the event
 * fires and cannot listen for it itself. `useSettingsNavigateListener` stores
 * the request and hands it to the target panel as props.
 */

/** Window event the Settings page listens for. */
export const SETTINGS_NAVIGATE_EVENT = 'personalflow:settings-navigate';

export interface SettingsNavigateDetail {
  tab: 'privacy';
  section: 'audit';
  /** Audit entry to highlight once the Audit Log is open. */
  entryId?: string;
}

/** Open Privacy → Audit Log, optionally highlighting one entry. */
export function navigateToPrivacyAudit(entryId?: string): void {
  const detail: SettingsNavigateDetail = {
    tab: 'privacy',
    section: 'audit',
    ...(entryId ? { entryId } : {}),
  };
  window.dispatchEvent(new CustomEvent(SETTINGS_NAVIGATE_EVENT, { detail }));
}

export function isSettingsNavigateDetail(
  value: unknown
): value is SettingsNavigateDetail {
  if (!value || typeof value !== 'object') return false;
  const detail = value as Record<string, unknown>;
  return (
    detail.tab === 'privacy' &&
    detail.section === 'audit' &&
    (detail.entryId === undefined || typeof detail.entryId === 'string')
  );
}

/**
 * Story 70.6 — router state that asks the Settings page to open Privacy →
 * Audit Log once it is mounted (the tray's Agent Activity reaches Settings
 * from any route, so no Settings listener exists when it navigates).
 */
export interface PrivacyAuditRouterState {
  openPrivacyAudit: true;
}

export function privacyAuditRouterState(): PrivacyAuditRouterState {
  return { openPrivacyAudit: true };
}

export function isPrivacyAuditRouterState(
  value: unknown
): value is PrivacyAuditRouterState {
  return (
    !!value &&
    typeof value === 'object' &&
    (value as Record<string, unknown>).openPrivacyAudit === true
  );
}
