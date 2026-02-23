// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import {
  Sun,
  Moon,
  Settings,
  Menu,
  Plus,
  Brain,
  Search,
} from 'lucide-react';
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
import { ViewModeToggle } from './ViewModeToggle';
import type { ViewMode } from '../../stores/uiStore';

export interface ToolbarProps {
  darkMode: boolean;
  themeMode: 'light' | 'dark' | 'system';
  setThemeMode: (theme: 'light' | 'dark' | 'system') => void;
  onToggleSidebar: () => void;
  username?: string;
  avatar?: string;
  title: string;
  infoTooltip?: string;
  onHelpClick?: () => void;
  onProfileClick?: () => void;
  onLogoutClick?: () => void;
  showSidebarOpenIcon?: boolean;
  onSidebarOpen?: () => void;
  onNewContact?: () => void;
  onToggleAiAssistant?: () => void;
  aiAssistantOpen?: boolean;
  viewMode?: ViewMode;
  onViewModeChange?: (mode: ViewMode) => void;
  onOpenCommandPalette?: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  darkMode: _darkMode,
  themeMode,
  setThemeMode,
  onToggleSidebar: _onToggleSidebar,
  username: _username = 'User',
  avatar: _avatar,
  title: _title,
  infoTooltip: _infoTooltip,
  onHelpClick: _onHelpClick,
  onProfileClick: _onProfileClick,
  onLogoutClick: _onLogoutClick,
  showSidebarOpenIcon = false,
  onSidebarOpen,
  onNewContact,
  onToggleAiAssistant,
  aiAssistantOpen = false,
  viewMode = 'classic',
  onViewModeChange,
  onOpenCommandPalette,
}) => {
  const { tSettings, tAccessibility } = useTranslation();

  // Get theme icon based on current mode
  const getThemeIcon = () => {
    switch (themeMode) {
      case 'light':
        return <Sun size={16} />;
      case 'dark':
        return <Moon size={16} />;
      case 'system':
        return <Settings size={16} />;
    }
  };

  return (
    <TooltipProvider>
      <div
        className="relative h-[52px] px-4 bg-background flex items-center shrink-0"
        data-testid="toolbar-container"
      >
        {/* Gradient bottom border */}
        <div
          className="absolute bottom-0 left-0 right-0 h-px"
          style={{ background: 'var(--gradient-toolbar-border, var(--border))' }}
          aria-hidden="true"
        />

        {/* Left zone */}
        <div className="w-[200px] flex items-center gap-2">
          {showSidebarOpenIcon && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onSidebarOpen}
              className="h-8 w-8 hover:bg-muted text-muted-foreground hover:text-foreground"
              aria-label={tAccessibility('openSidebar')}
              data-testid="toolbar-sidebar-open-button"
            >
              <Menu size={16} aria-hidden="true" />
            </Button>
          )}
        </div>

        {/* Center zone — fixed to screen center regardless of sidebar width */}
        <div className="flex-1" />
        {onViewModeChange && (
          <div className="fixed left-1/2 -translate-x-1/2 z-10 pointer-events-auto flex items-center gap-2" style={{ top: '10px' }}>
            <ViewModeToggle
              viewMode={viewMode}
              onViewModeChange={onViewModeChange}
            />
            {onOpenCommandPalette && (
              <button
                onClick={onOpenCommandPalette}
                className="flex items-center gap-2 h-[32px] px-3 rounded-lg bg-muted text-muted-foreground text-xs hover:text-foreground hover:bg-muted/80 transition-colors"
                data-testid="toolbar-command-palette-trigger"
                aria-label={tAccessibility('openCommandPalette')}
              >
                <Search size={14} aria-hidden="true" />
                <span className="hidden sm:inline">{tAccessibility('searchOrCreate')}</span>
                <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-background text-[10px] font-medium text-muted-foreground border border-border ml-1">
                  <span className="text-[11px]">&#8984;</span>K
                </kbd>
              </button>
            )}
          </div>
        )}

        {/* Right zone */}
        <div className="w-[200px] flex items-center justify-end gap-1">
          {/* Create (+ icon) */}
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                onClick={onNewContact}
                className="h-8 w-8 hover:bg-muted text-muted-foreground hover:text-foreground"
                data-testid="toolbar-create-button"
                aria-label={tAccessibility('addContact')}
              >
                <Plus size={16} aria-hidden="true" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              <p>{tAccessibility('addContact')}</p>
            </TooltipContent>
          </Tooltip>

          {/* Theme toggle */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 hover:bg-muted text-muted-foreground hover:text-foreground"
                aria-label={tAccessibility('toggleTheme')}
                data-testid="toolbar-theme-toggle-button"
              >
                {getThemeIcon()}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuRadioGroup
                value={themeMode}
                onValueChange={(value) =>
                  setThemeMode(value as 'light' | 'dark' | 'system')
                }
              >
                <DropdownMenuRadioItem
                  value="light"
                  className="cursor-pointer hover:bg-muted"
                  data-testid="toolbar-theme-light-item"
                >
                  <Sun size={16} className="mr-2" />
                  <span>{tSettings('lightMode')}</span>
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem
                  value="dark"
                  className="cursor-pointer hover:bg-muted"
                  data-testid="toolbar-theme-dark-item"
                >
                  <Moon size={16} className="mr-2" />
                  <span>{tSettings('darkMode')}</span>
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem
                  value="system"
                  className="cursor-pointer hover:bg-muted"
                  data-testid="toolbar-theme-system-item"
                >
                  <Settings size={16} className="mr-2" />
                  <span>{tSettings('systemMode')}</span>
                </DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* AI Assistant toggle */}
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
                  data-testid="toolbar-ai-toggle-button"
                >
                  <Brain size={16} aria-hidden="true" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                <p>{tSettings('ai')}</p>
              </TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>
    </TooltipProvider>
  );
};
