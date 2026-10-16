// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 69.9 — deep-link from AI Agent Access to Privacy → Audit Log.
 *
 * On a navigate request the page clears any active search (its effect would
 * otherwise switch straight back to a matching tab), switches tab through the
 * analytics-tracked handler, and keeps the requested section/entry as state
 * the Privacy panel reads on mount.
 */
import { useEffect, useState } from 'react';
import {
  SETTINGS_NAVIGATE_EVENT,
  isSettingsNavigateDetail,
} from './settingsNavigation';

export interface PrivacyNavigationTarget {
  section: 'audit';
  entryId?: string;
  /** Distinguishes repeated requests for the same target. */
  requestId: number;
}

export function useSettingsNavigateListener(options: {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  clearSearch: () => void;
}): PrivacyNavigationTarget | null {
  const { activeTab, setActiveTab, clearSearch } = options;
  const [target, setTarget] = useState<PrivacyNavigationTarget | null>(null);

  useEffect(() => {
    const onNavigate = (event: Event) => {
      const detail = (event as CustomEvent<unknown>).detail;
      if (!isSettingsNavigateDetail(detail)) return;
      clearSearch();
      setActiveTab(detail.tab);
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
  }, [activeTab]);

  return target;
}
