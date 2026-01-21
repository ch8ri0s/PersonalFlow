import React from 'react';
import {
  Sun,
  Moon,
  ChevronDown,
  Plus,
  Settings,
  HelpCircle,
  Menu,
  Search,
  UserPlus,
  FileText,
  Brain,
} from 'lucide-react';
import { useTranslation } from '../../hooks';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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
// Removed unused Link import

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
  onHelpClick,
  onProfileClick: _onProfileClick,
  onLogoutClick: _onLogoutClick,
  showSidebarOpenIcon = false,
  onSidebarOpen,
  onNewContact,
  onToggleAiAssistant,
  aiAssistantOpen = false,
}) => {
  const { tCommon, tContacts, tSettings, tAccessibility } = useTranslation();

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
        className="h-16 px-4 bg-background border-b border-border flex items-center justify-between"
        data-testid="toolbar-container"
      >
        <div className="flex items-center gap-2">
          {showSidebarOpenIcon && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onSidebarOpen}
              className="h-11 w-11 hover:bg-muted text-muted-foreground hover:text-foreground"
              aria-label={tAccessibility('openSidebar')}
              data-testid="toolbar-sidebar-open-button"
            >
              <Menu size={16} aria-hidden="true" />
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="mr-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
              <input
                type="text"
                placeholder={tCommon('search')}
                className="h-9 pl-9 pr-4 border border-border rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-ring focus:border-ring bg-background text-foreground transition-colors"
                data-testid="toolbar-search-input"
              />
            </div>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="h-10 px-4 border-border text-muted-foreground hover:text-foreground hover:bg-muted gap-2"
                data-testid="toolbar-create-button"
              >
                <Plus size={16} />
                {tCommon('create')}
                <ChevronDown size={16} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem
                onClick={onNewContact}
                className="hover:bg-muted"
                data-testid="toolbar-create-contact-item"
              >
                <UserPlus size={16} className="mr-2" />
                <span>{tContacts('newContact')}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                className="hover:bg-muted"
                data-testid="toolbar-create-note-item"
              >
                <FileText size={16} className="mr-2" />
                <span>{tCommon('note')}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="h-16 w-16 hover:bg-muted text-muted-foreground hover:text-foreground"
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

          {onToggleAiAssistant && (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={onToggleAiAssistant}
                    className={cn(
                      'h-16 w-16 hover:bg-muted text-muted-foreground hover:text-foreground',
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
            </TooltipProvider>
          )}

          <Button
            variant="ghost"
            size="icon"
            onClick={onHelpClick}
            className="h-16 w-16 hover:bg-muted text-muted-foreground hover:text-foreground"
            aria-label={tCommon('help')}
            data-testid="toolbar-help-button"
          >
            <HelpCircle size={16} aria-hidden="true" />
          </Button>
        </div>
      </div>
    </TooltipProvider>
  );
};
