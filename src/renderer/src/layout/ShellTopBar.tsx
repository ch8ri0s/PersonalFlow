// SPDX-License-Identifier: EUPL-1.2
/**
 * ShellTopBar — the shell's top bar wiring (Story 86.3).
 *
 * Feeds today's `TopBar` from the stores: the Menu button toggles the shared
 * nav-rail state (Story 86.1), the AI toggle drives the chat panel, and the
 * view-mode toggle switches modes both ways (Story 86.7): Graph enters Graph
 * mode without navigating, Classic leaves it through the one action,
 * `navigateClassic()`, which stays on the route the URL holds (Story 86.6).
 * The theme comes from `AppRoutes`' `useTheme` instance — the one Settings
 * writes — because `useTheme` is per-instance state and the shell no longer
 * remounts on navigation.
 */
import React, { useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { TopBar } from '../components/TopBar';
import type { ThemeMode } from '../hooks/app/useTheme';
import { useUIStore, selectViewMode } from '../stores/uiStore';
import type { ViewMode } from '../stores/uiStore';

interface ShellTopBarProps {
  /** The AI chat toggle; the chat panel returns focus here on close. */
  aiToggleRef: React.RefObject<HTMLButtonElement | null>;
  themeMode: ThemeMode;
  setThemeMode: (theme: ThemeMode) => void;
}

export const ShellTopBar: React.FC<ShellTopBarProps> = ({
  aiToggleRef,
  themeMode,
  setThemeMode,
}) => {
  const { pathname } = useLocation();
  const togglePinned = useUIStore((state) => state.togglePinned);
  const viewMode = useUIStore(selectViewMode);
  const switchToGraph = useUIStore((state) => state.switchToGraph);
  const navigateClassic = useUIStore((state) => state.navigateClassic);
  const aiAssistantOpen = useUIStore((state) => state.aiAssistantOpen);
  const toggleAiAssistant = useUIStore((state) => state.toggleAiAssistant);

  const handleViewModeChange = useCallback(
    (mode: ViewMode) => {
      if (mode === 'graph') {
        switchToGraph(pathname);
      } else {
        navigateClassic();
      }
    },
    [switchToGraph, navigateClassic, pathname]
  );

  return (
    <TopBar
      themeMode={themeMode}
      setThemeMode={setThemeMode}
      onToggleSidebar={togglePinned}
      onToggleAiAssistant={toggleAiAssistant}
      aiAssistantOpen={aiAssistantOpen}
      aiToggleRef={aiToggleRef}
      viewMode={viewMode}
      onViewModeChange={handleViewModeChange}
    />
  );
};

export default ShellTopBar;
