// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 69.9 — deep-link from AI Agent Access to Privacy → Audit Log.
 *
 * On a navigate request the page clears any active search (its effect would
 * otherwise switch straight back to a matching tab), switches tab through the
 * analytics-tracked handler, and keeps the requested section/entry as state
 * the Privacy panel reads on mount.
 *
 * Story 70.6 / 71.6 — a navigation to Settings whose router state asks for
 * Agent Activity (the tray's entry) is applied once the page is mounted,
 * once per location entry. Story 91.9 — the same for the local AI guide
 * (the chat's and the palette's "Set up local AI" links): a navigate request
 * with `guide: 'localAi'` hands the AI Providers panel a one-shot
 * `{requestId}`, dropped when the tab changes (like the Privacy target).
 */
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import {
  SETTINGS_NAVIGATE_EVENT,
  AI_PROVIDERS_TAB,
  isAgentActivityRouterState,
  isLocalAIGuideRouterState,
  isSettingsNavigateDetail,
  navigateToAgentActivity,
  navigateToLocalAIGuide,
} from './settingsNavigation';

/** The location entry whose request was applied (survives remounts). */
let appliedLocationKey: string | null = null;

export interface PrivacyNavigationTarget {
  section: 'audit';
  entryId?: string;
  /** Distinguishes repeated requests for the same target. */
  requestId: number;
}

/** Story 91.9: open the local AI guide (one-shot; a new id reopens it). */
export interface LocalAIGuideRequest {
  requestId: number;
}

export interface SettingsNavigationTargets {
  privacyTarget: PrivacyNavigationTarget | null;
  localAIGuideRequest: LocalAIGuideRequest | null;
}

export function useSettingsNavigateListener(options: {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  clearSearch: () => void;
}): SettingsNavigationTargets {
  const { activeTab, setActiveTab, clearSearch } = options;
  const [target, setTarget] = useState<PrivacyNavigationTarget | null>(null);
  const [localAIGuideRequest, setLocalAIGuideRequest] =
    useState<LocalAIGuideRequest | null>(null);
  const location = useLocation();

  useEffect(() => {
    const onNavigate = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      if (!isSettingsNavigateDetail(detail)) return;
      clearSearch();
      setActiveTab(detail.tab);
      if (detail.tab === AI_PROVIDERS_TAB && detail.guide === 'localAi') {
        setLocalAIGuideRequest((prev) => ({
          requestId: (prev?.requestId ?? 0) + 1,
        }));
        return;
      }
      if (detail.tab !== 'privacy') return;
      setTarget((prev) => ({
        section: detail.section,
        entryId: detail.entryId,
        requestId: (prev?.requestId ?? 0) + 1,
      }));
    };
    window.addEventListener(SETTINGS_NAVIGATE_EVENT, onNavigate);
    return () =>
      window.removeEventListener(SETTINGS_NAVIGATE_EVENT, onNavigate);
  }, [setActiveTab, clearSearch]);

  // A target is only meaningful while Privacy is shown; leaving the tab
  // drops it so a later visit opens the panel in its default state.
  useEffect(() => {
    if (activeTab !== 'privacy') setTarget(null);
    if (activeTab !== AI_PROVIDERS_TAB) setLocalAIGuideRequest(null);
  }, [activeTab]);

  // Declared last: on mount it runs after the listener is in place and after
  // the effect above, whose first run would otherwise drop the new target.
  useEffect(() => {
    const openAgentActivity = isAgentActivityRouterState(location.state);
    const openLocalAIGuide = isLocalAIGuideRouterState(location.state);
    if (!openAgentActivity && !openLocalAIGuide) return;
    if (appliedLocationKey === location.key) return;
    appliedLocationKey = location.key;
    if (openAgentActivity) navigateToAgentActivity();
    else navigateToLocalAIGuide();
  }, [location.key, location.state]);

  return { privacyTarget: target, localAIGuideRequest };
}
