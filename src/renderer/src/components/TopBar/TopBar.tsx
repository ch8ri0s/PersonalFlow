// SPDX-License-Identifier: EUPL-1.2
/**
 * TopBar - Full-width static top bar spanning above sidebar, content, and AI chat.
 *
 * Layout zones:
 *   Absolute left: Menu button — the pin's twin (`PinControl`, Story 87.8),
 *                  80px on macOS (traffic lights), 16px elsewhere
 *   Center:        ViewModeToggle (Classic / Graph segmented control)
 *   Right:         Theme dropdown, notification bell, AI chat toggle (Sparkles)
 *
 * The entire bar is a drag region (WebkitAppRegion: drag) for window movement.
 * Interactive elements opt out with WebkitAppRegion: no-drag.
 *
 * Tooltips (Story 87.8): the bar renders no `TooltipProvider` of its own, so
 * the shell's 300ms delay applies — it must render under an ancestor
 * `TooltipProvider` (`AppShell`'s). Every button's inverted tooltip opens
 * below it, `TOPBAR_TOOLTIP_OFFSET` away; one that only repeats the button's
 * name (the bell, the Menu button) is `aria-hidden`.
 *
 * Inspired by Wispr Flow's macOS desktop bar: clean, minimal, always-visible.
 */

import React from 'react';
import { Sun, Moon, Settings, Sparkles, Bell } from 'lucide-react';
import { useTranslation } from '../../hooks';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  Button,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  TOPBAR_TOOLTIP_OFFSET,
} from '../../ui';
import { cn } from '../../utils/cn';
import { isMac } from '../../utils/platform';
import { PinControl } from '../sidebar/PinControl';
import { ViewModeToggle } from '../Toolbar/ViewModeToggle';
import type { ViewMode } from '../../stores/uiStore';

type ThemeMode = 'light' | 'dark' | 'system';

/** Extracted theme dropdown to keep TopBar under max-lines-per-function */
const ThemeDropdown: React.FC<{
  themeMode: ThemeMode;
  setThemeMode: (theme: ThemeMode) => void;
  tSettings: (key: string) => string;
  tAccessibility: (key: string) => string;
}> = ({ themeMode, setThemeMode, tSettings, tAccessibility }) => {
  const icon =
    themeMode === 'light' ? (
      <Sun size={16} />
    ) : themeMode === 'dark' ? (
      <Moon size={16} />
    ) : (
      <Settings size={16} />
    );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 hover:bg-muted text-muted-foreground hover:text-foreground"
          aria-label={tAccessibility('toggleTheme')}
          data-testid="topbar-theme-toggle"
        >
          {icon}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuRadioGroup
          value={themeMode}
          onValueChange={(value) => setThemeMode(value as ThemeMode)}
        >
          <DropdownMenuRadioItem
            value="light"
            className="cursor-pointer hover:bg-muted"
            data-testid="topbar-theme-light"
          >
            <Sun size={16} className="mr-2" />
            <span>{tSettings('lightMode')}</span>
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem
            value="dark"
            className="cursor-pointer hover:bg-muted"
            data-testid="topbar-theme-dark"
          >
            <Moon size={16} className="mr-2" />
            <span>{tSettings('darkMode')}</span>
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem
            value="system"
            className="cursor-pointer hover:bg-muted"
            data-testid="topbar-theme-system"
          >
            <Settings size={16} className="mr-2" />
            <span>{tSettings('systemMode')}</span>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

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
}) => {
  const { tSettings, tAccessibility } = useTranslation();

  return (
    <div
      className="relative h-[52px] bg-sidebar flex items-center shrink-0"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
      data-testid="topbar-container"
    >
      {/* Menu button — the pin's twin (Story 87.8): clears the macOS
            traffic lights (80px), 16px from the edge elsewhere */}
      <PinControl
        variant="menu"
        data-testid="sidebar-toggle-btn"
        className={cn(
          'absolute top-[10px]',
          isMac() ? 'left-[80px]' : 'left-4'
        )}
        style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      />

      {/* Content wrapper — padded to clear traffic lights + toggle on left */}
      <div className="flex-1 flex items-center pl-28 pr-4">
        {/* Center zone — ViewModeToggle */}
        <div
          className="flex-1 flex items-center justify-center"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          {onViewModeChange && (
            <ViewModeToggle
              viewMode={viewMode}
              onViewModeChange={onViewModeChange}
            />
          )}
        </div>

        {/* Right zone — theme, notifications, AI chat (left to right) */}
        <div
          className="flex items-center justify-end gap-1"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          <ThemeDropdown
            themeMode={themeMode}
            setThemeMode={setThemeMode}
            tSettings={tSettings}
            tAccessibility={tAccessibility}
          />

          {/* Notification bell */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 hover:bg-muted text-muted-foreground hover:text-foreground"
                aria-label={tAccessibility('notifications')}
                data-testid="topbar-notifications"
              >
                <Bell size={16} aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent
              variant="inverted"
              side="bottom"
              sideOffset={TOPBAR_TOOLTIP_OFFSET}
              ariaHidden
            >
              {tAccessibility('notifications')}
            </TooltipContent>
          </Tooltip>

          {/* AI Assistant toggle — consistent icon (Sparkles), like Wispr sidebar icon */}
          {onToggleAiAssistant && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  ref={aiToggleRef}
                  variant="ghost"
                  size="icon"
                  onClick={onToggleAiAssistant}
                  className={cn(
                    'h-8 w-8 hover:bg-muted text-muted-foreground hover:text-foreground',
                    aiAssistantOpen && 'bg-blue-accent text-blue-primary'
                  )}
                  aria-label={tAccessibility('toggleAiAssistant')}
                  data-testid="topbar-ai-toggle"
                >
                  <Sparkles size={16} aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent
                variant="inverted"
                side="bottom"
                sideOffset={TOPBAR_TOOLTIP_OFFSET}
              >
                {tSettings('ai')}
              </TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>
    </div>
  );
};
