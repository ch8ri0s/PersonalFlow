// SPDX-License-Identifier: EUPL-1.2
/**
 * TopBar - Full-width static top bar spanning above sidebar, content, and AI chat.
 *
 * Layout zones:
 *   Absolute left: Sidebar toggle (Menu icon, clears macOS traffic lights)
 *   Center:        ViewModeToggle (Classic / Graph segmented control)
 *   Right:         Theme dropdown, notification bell, AI chat toggle (Sparkles)
 *
 * The entire bar is a drag region (WebkitAppRegion: drag) for window movement.
 * Interactive elements opt out with WebkitAppRegion: no-drag.
 *
 * Inspired by Wispr Flow's macOS desktop bar: clean, minimal, always-visible.
 */

import React from 'react';
import { Sun, Moon, Settings, Menu, Sparkles, Bell } from 'lucide-react';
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
  TooltipProvider,
  TooltipTrigger,
} from '../../ui';
import { cn } from '../../utils/cn';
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
  /** Toggle sidebar collapsed/expanded — icon stays consistent (Menu) */
  onToggleSidebar: () => void;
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
  onToggleSidebar,
  onToggleAiAssistant,
  aiAssistantOpen = false,
  aiToggleRef,
  viewMode = 'classic',
  onViewModeChange,
}) => {
  const { tSettings, tAccessibility } = useTranslation();

  return (
    <TooltipProvider>
      <div
        className="relative h-[52px] bg-sidebar flex items-center shrink-0"
        style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
        data-testid="topbar-container"
      >
        {/* Sidebar toggle — positioned after macOS traffic lights (~72px wide) */}
        <button
          type="button"
          className="absolute top-[12px] left-[80px] h-7 w-7 flex items-center justify-center rounded-md hover:bg-muted text-muted-foreground hover:text-foreground"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
          onClick={onToggleSidebar}
          aria-label={tAccessibility('toggleSidebar')}
          data-testid="sidebar-toggle-btn"
        >
          <Menu size={16} aria-hidden="true" />
        </button>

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
              <TooltipContent>
                <p>{tAccessibility('notifications')}</p>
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
                <TooltipContent>
                  <p>{tSettings('ai')}</p>
                </TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
};
