// SPDX-License-Identifier: EUPL-1.2
/**
 * AppShell — the one shell, in Classic and Graph mode (Stories 86.3, 86.7;
 * AD-101/AD-102).
 *
 * The element of the single pathless layout route in `AppRoutes`, so the
 * chrome mounts once and stays mounted while the user moves between Classic
 * pages and across a mode switch: the top bar, the sidebar frame,
 * `<main id="shell-main">` around the content slot, the AI chat panel and the
 * global overlays, all under one `TooltipProvider`. A mode switch swaps two
 * contents only: the sidebar frame's (the view mode's `railRegistry` entry,
 * inside the rail boundary) and the content slot's (Classic pages through
 * `<Outlet />`, or the graph canvas).
 * The top bar, the AI chat panel (inside `ShellSidePanels`) and the overlays
 * each sit in their own `ShellRegionBoundary` (DW-233), so a crash in one
 * leaves the others, the rail and the content working.
 *
 * The shell only composes; each piece reads its own state, except the theme,
 * which `AppRoutes` passes in so the top bar and Settings share one `useTheme`
 * instance. It owns the shell shortcuts (`useShellShortcuts`, Story 86.4) and
 * the sidebar root ref, which it shares with the frame and the one nav-rail
 * controller (`useNavRailController`, Story 87.6, AD-105).
 * The skip link comes first (Story 87.9), so the shell's Tab order is: skip
 * link → top bar (Menu, pill, view toggle, theme, notifications, AI) → pin
 * (while expanded) → nav roving set → content.
 * Nothing is set on `<body>`.
 */
import React, { useLayoutEffect, useRef } from 'react';
import { TooltipProvider } from '../ui/Tooltip';
import { useShellShortcuts } from '../hooks/ui/useShellShortcuts';
import { useUIStore } from '../stores/uiStore';
import type { ThemeMode } from '../hooks/app/useTheme';
import { SidebarFrame } from '../components/sidebar/SidebarFrame';
import { useNavRailController } from '../components/sidebar/useNavRailController';
import { RailBoundary } from './RailBoundary';
import { ShellTopBar } from './ShellTopBar';
import { SkipToContent } from './SkipToContent';
import { ShellContent } from './ShellContent';
import { ShellSidePanels } from './ShellSidePanels';
import { ShellOverlays } from './ShellOverlays';
import { ShellRegionBoundary } from './ShellRegionBoundary';

interface AppShellProps {
  /** `AppRoutes`' theme state — the same instance Settings writes. */
  themeMode: ThemeMode;
  setThemeMode: (theme: ThemeMode) => void;
}

export const AppShell: React.FC<AppShellProps> = ({
  themeMode,
  setThemeMode,
}) => {
  // Story 38.5 AC #6: the chat panel returns focus to its top-bar trigger.
  const aiChatTriggerRef = useRef<HTMLButtonElement>(null);
  // Story 86.4: the shell's one shortcut listener — ⌘K toggles the palette,
  // ⌘⇧A the AI chat panel, from anywhere.
  // Story 87.6: one sidebar root ref, shared by the frame (roving focus,
  // intents) and the controller (timers, guards, transitions).
  const sidebarRef = useRef<HTMLElement>(null);
  useShellShortcuts(sidebarRef);
  useNavRailController(sidebarRef);
  // Story 86.9: `navigateClassic` defers leaving Graph mode (no stale page)
  // only while the shell is on screen.
  const registerShellMount = useUIStore((state) => state.registerShellMount);
  useLayoutEffect(() => registerShellMount(), [registerShellMount]);

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex flex-col h-screen w-screen bg-sidebar">
        {/* Story 87.9: the shell's first focusable element */}
        <SkipToContent />
        {/* Inner container — inset on all sides, rounded on all 4 corners */}
        <div
          data-testid="app-shell"
          className="flex flex-col flex-1 min-h-0 m-1.5 rounded-2xl overflow-hidden"
          style={{
            background: 'var(--gradient-background)',
            transform: 'translateZ(0)',
          }}
        >
          {/* Top bar — full width, above the rail, content and AI chat */}
          <ShellRegionBoundary region="top-bar">
            <ShellTopBar
              aiToggleRef={aiChatTriggerRef}
              themeMode={themeMode}
              setThemeMode={setThemeMode}
            />
          </ShellRegionBoundary>

          {/* Body row — Rail | Main content | AI chat */}
          <div className="flex flex-1 overflow-hidden min-h-0 gap-1.5">
            {/* The sidebar frame stays across a mode switch; the rail content
                inside its <nav> swaps (Story 87.3, AD-103). */}
            <SidebarFrame rootRef={sidebarRef}>
              <RailBoundary />
            </SidebarFrame>
            <ShellContent />
            <ShellSidePanels aiChatTriggerRef={aiChatTriggerRef} />
          </div>
        </div>

        <ShellRegionBoundary region="overlays" fallback="none">
          <ShellOverlays />
        </ShellRegionBoundary>
      </div>
    </TooltipProvider>
  );
};

export default AppShell;
