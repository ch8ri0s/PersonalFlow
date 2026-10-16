// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 69.9 — deep-link from AI Agent Access to Privacy → Audit.
 */
import { useEffect } from 'react';
import { SETTINGS_NAVIGATE_EVENT } from '../../components/settings/panels/MCPSettingsSection.parts';

export function useSettingsNavigateListener(
  setActiveTab: (tab: string) => void
): void {
  useEffect(() => {
    const onNavigate = (event: Event) => {
      const detail = (event as CustomEvent<{ tab?: string }>).detail;
      if (detail?.tab === 'privacy') {
        setActiveTab('privacy');
      }
    };
    window.addEventListener(SETTINGS_NAVIGATE_EVENT, onNavigate);
    return () =>
      window.removeEventListener(SETTINGS_NAVIGATE_EVENT, onNavigate);
  }, [setActiveTab]);
}
