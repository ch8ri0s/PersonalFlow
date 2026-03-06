// SPDX-License-Identifier: EUPL-1.2
/**
 * TopBar - Full-width static top bar spanning above sidebar, content, and AI chat.
 *
 * Layout zones:
 *   Left:   Sidebar toggle (consistent icon regardless of sidebar state)
 *   Center: ViewModeToggle (Classic / Graph segmented control)
 *   Right:  Theme toggle, AI chat toggle, notification bell, profile avatar
 *
 * Inspired by Wispr Flow's macOS desktop bar: clean, minimal, always-visible.
 */

import React from 'react';
import { Sun, Moon, Settings, Menu, Sparkles, Bell, User } from 'lucide-react';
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
  viewMode = 'classic',
  onViewModeChange,
}) => {
  const { tSettings, tAccessibility } = useTranslation();

  return (
    <TooltipProvider>
      <div
        className="relative h-[52px] px-4 bg-background flex items-center shrink-0"
        data-testid="topbar-container"
      >
        {/* Gradient bottom border */}
        <div
          className="absolute bottom-0 left-0 right-0 h-px"
          style={{
            background: 'var(--gradient-toolbar-border, var(--border))',
          }}
          aria-hidden="true"
        />

        {/* Left zone — sidebar toggle (consistent Menu icon, like Wispr) */}
        <div className="w-[200px] flex items-center gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={onToggleSidebar}
                className="h-8 w-8 hover:bg-muted text-muted-foreground hover:text-foreground"
                aria-label={tAccessibility('toggleSidebar')}
                data-testid="topbar-sidebar-toggle"
              >
                <Menu size={16} aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p>{tAccessibility('toggleSidebar')}</p>
            </TooltipContent>
          </Tooltip>
        </div>

        {/* Center zone — ViewModeToggle */}
        <div className="flex-1 flex items-center justify-center">
          {onViewModeChange && (
            <ViewModeToggle
              viewMode={viewMode}
              onViewModeChange={onViewModeChange}
            />
          )}
        </div>

        {/* Right zone — theme, AI chat, notifications, profile */}
        <div className="w-[200px] flex items-center justify-end gap-1">
          <ThemeDropdown
            themeMode={themeMode}
            setThemeMode={setThemeMode}
            tSettings={tSettings}
            tAccessibility={tAccessibility}
          />

          {/* AI Assistant toggle — consistent icon (Sparkles), like Wispr sidebar icon */}
          {onToggleAiAssistant && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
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

          {/* Profile */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 hover:bg-muted text-muted-foreground hover:text-foreground"
                aria-label={tAccessibility('profileMenu')}
                data-testid="topbar-profile"
              >
                <User size={16} aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p>{tAccessibility('profileMenu')}</p>
            </TooltipContent>
          </Tooltip>
        </div>
      </div>
    </TooltipProvider>
  );
};
