// SPDX-License-Identifier: EUPL-1.2
/**
 * TopBar — the shell's `<header>` (banner) above the sidebar, the content and
 * the AI chat panel (Stories 87.8, 87.9; DESIGN › topbar).
 *
 * Layout: a three-column grid, so the centre cluster is truly centred in the
 * bar whatever the sides hold (the side tracks are equal `1fr`, never
 * narrower than their content):
 *   Left:   the Menu button — the pin's twin (`PinControl`, Story 87.8), in
 *           flow 80px (`--shell-traffic-light-clearance`) from the left on
 *           macOS, 16px elsewhere
 *   Centre: the command pill immediately left of the view-mode toggle, 8px
 *           apart; the pill shrinks (`min-w-0`, max 420px) before the toggle
 *   Right:  theme, notifications, AI chat toggle, 4px apart, 16px padding
 *
 * 52px, `topbar-bg`; a 1px `sidebar-border` bottom edge in dark mode only.
 * On macOS the bar is a window drag region and every control is `no-drag`;
 * Windows / Linux keep the native frame and have no drag region at all.
 *
 * Tab order: Menu button → pill → view toggle (one stop) → theme →
 * notifications → AI toggle (DOM order; the skip link precedes the bar).
 *
 * Tooltips: the bar renders no `TooltipProvider` of its own, so the shell's
 * 300ms delay applies — it must render under an ancestor `TooltipProvider`
 * (`AppShell`'s).
 */

import React from 'react';
import { isMac } from '../../utils/platform';
import { PinControl } from '../sidebar/PinControl';
import { ViewModeToggle } from '../Toolbar/ViewModeToggle';
import type { ViewMode } from '../../stores/uiStore';
import { CommandPill } from './CommandPill';
import { TopBarActions, type ThemeMode } from './TopBarActions';
import { noDragStyle, topBarDragStyle } from './topBarStyles';

export interface TopBarProps {
  /** Current theme mode */
  themeMode: ThemeMode;
  /** Set theme mode */
  setThemeMode: (theme: ThemeMode) => void;
  /** Toggle AI assistant panel */
  onToggleAiAssistant?: () => void;
  /** Whether AI assistant is currently open */
  aiAssistantOpen?: boolean;
  /**
   * Ref attached to the AI-toggle button so the chat panel can return
   * focus to its trigger on close (Story 38.5 AC #6).
   */
  aiToggleRef?: React.Ref<HTMLButtonElement>;
  /** Current view mode */
  viewMode?: ViewMode;
  /** View mode change handler — when present, shows the toggle */
  onViewModeChange?: (mode: ViewMode) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  themeMode,
  setThemeMode,
  onToggleAiAssistant,
  aiAssistantOpen = false,
  aiToggleRef,
  viewMode = 'classic',
  onViewModeChange,
}) => (
  <header
    className="grid h-shell-topbar-height shrink-0 grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(max-content,1fr)] items-center bg-shell-topbar-bg dark:border-b dark:border-shell-sidebar-border"
    style={topBarDragStyle()}
    data-testid="topbar-container"
    data-drag-region={isMac() ? '' : undefined}
  >
    {/* Left — the Menu button clears the macOS traffic lights */}
    <div className="flex items-center">
      <PinControl
        variant="menu"
        data-testid="sidebar-toggle-btn"
        className={
          isMac() ? 'ml-shell-traffic-light-clearance' : 'ml-shell-topbar-edge'
        }
        style={noDragStyle()}
      />
    </div>

    {/* Centre — pill + view toggle, one cluster, truly centred */}
    <div
      className="flex min-w-0 items-center justify-center gap-shell-topbar-cluster-gap"
      style={noDragStyle()}
      data-testid="topbar-centre"
    >
      <CommandPill />
      {onViewModeChange && (
        <ViewModeToggle
          viewMode={viewMode}
          onViewModeChange={onViewModeChange}
        />
      )}
    </div>

    {/* Right — theme, notifications, AI chat (left to right) */}
    <div className="flex items-center justify-end pr-shell-topbar-edge">
      <div
        className="flex items-center gap-shell-topbar-actions-gap"
        style={noDragStyle()}
        data-testid="topbar-actions"
      >
        <TopBarActions
          themeMode={themeMode}
          setThemeMode={setThemeMode}
          onToggleAiAssistant={onToggleAiAssistant}
          aiAssistantOpen={aiAssistantOpen}
          aiToggleRef={aiToggleRef}
        />
      </div>
    </div>
  </header>
);
