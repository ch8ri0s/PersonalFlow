// SPDX-License-Identifier: EUPL-1.2
/**
 * AppShell — the one shell for Classic pages (Story 86.3, AD-101/AD-102).
 *
 * The element of the single pathless layout route in `AppRoutes`, so the
 * chrome mounts once and stays mounted while the user moves between Classic
 * pages: the top bar, the rail (from `railRegistry.classic`),
 * `<main id="shell-main">` around the content slot, the drawer, the AI chat
 * panel and the global overlays, all under one `TooltipProvider`. Pages render
 * into the slot through `<Outlet />`.
 *
 * The shell only composes; each piece reads its own state, except the theme,
 * which `AppRoutes` passes in so the top bar and Settings share one `useTheme`
 * instance. It owns the shell shortcuts (`useShellShortcuts`, Story 86.4).
 * Nothing is set on `<body>`.
 */
import React, { useRef } from 'react';
import { TooltipProvider } from '../ui/Tooltip';
import { useShellShortcuts } from '../hooks/ui/useShellShortcuts';
import type { ThemeMode } from '../hooks/app/useTheme';
import { railRegistry } from './railRegistry';
import { ShellTopBar } from './ShellTopBar';
import { ShellContent } from './ShellContent';
import { ShellSidePanels } from './ShellSidePanels';
import { ShellOverlays } from './ShellOverlays';

const ClassicRail = railRegistry.classic;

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
  useShellShortcuts();

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex flex-col h-screen w-screen bg-sidebar">
        {/* Inner container — inset on all sides, rounded on all 4 corners */}
        <div
          className="flex flex-col flex-1 min-h-0 m-1.5 rounded-2xl overflow-hidden"
          style={{
            background: 'var(--gradient-background)',
            transform: 'translateZ(0)',
          }}
        >
          {/* Top bar — full width, above the rail, content and AI chat */}
          <ShellTopBar
            aiToggleRef={aiChatTriggerRef}
            themeMode={themeMode}
            setThemeMode={setThemeMode}
          />

          {/* Body row — Rail | Main content | Drawer | AI chat */}
          <div className="flex flex-1 overflow-hidden min-h-0 gap-1.5">
            <ClassicRail />
            <ShellContent />
            <ShellSidePanels aiChatTriggerRef={aiChatTriggerRef} />
          </div>
        </div>

        <ShellOverlays />
      </div>
    </TooltipProvider>
  );
};

export default AppShell;
