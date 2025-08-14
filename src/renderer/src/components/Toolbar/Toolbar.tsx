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
import { useTranslation } from '../../hooks/useTranslation';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  Button,
  Avatar,
  AvatarFallback,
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
  darkMode,
  themeMode,
  setThemeMode,
  onToggleSidebar,
  username = 'User',
  avatar,
  title,
  infoTooltip,
  onHelpClick,
  onProfileClick,
  onLogoutClick,
  showSidebarOpenIcon = false,
  onSidebarOpen,
  onNewContact,
  onToggleAiAssistant,
  aiAssistantOpen = false,
}) => {
  const { tCommon, tContacts, tNavigation, tSettings } = useTranslation();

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
      <div className="h-16 px-4 bg-[var(--surface-default)] flex items-center justify-between">
        <div className="flex items-center gap-2">
          {showSidebarOpenIcon && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onSidebarOpen}
              className="h-11 w-11 hover:bg-[var(--hover-bg)] dark:hover:bg-[var(--hover-bg-dark)] text-[var(--color-gray-500)] hover:text-[var(--color-gray-700)] dark:text-[var(--color-gray-400)] dark:hover:text-[var(--color-gray-200)]"
            >
              <Menu size={16} />
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="mr-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-[var(--color-gray-400)] h-4 w-4" />
              <input
                type="text"
                placeholder={tCommon('search')}
                className="h-9 pl-9 pr-4 u-surface-subtle border border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring-color)] focus:border-[var(--focus-ring-color)] bg-[var(--surface-default)] text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] transition-colors"
              />
            </div>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="h-10 px-4 border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)] hover:text-[var(--color-gray-900)] dark:hover:text-[var(--color-gray-100)] hover:bg-[var(--hover-bg)] dark:hover:bg-[var(--hover-bg-dark)] gap-2"
              >
                <Plus size={16} />
                {tCommon('create')}
                <ChevronDown size={16} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem
                onClick={onNewContact}
                className="hover:bg-[var(--hover-bg)] dark:hover:bg-[var(--hover-bg-dark)]"
              >
                <UserPlus size={16} className="mr-2" />
                <span>{tContacts('newContact')}</span>
              </DropdownMenuItem>
              <DropdownMenuItem className="hover:bg-[var(--hover-bg)] dark:hover:bg-[var(--hover-bg-dark)]">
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
                className="h-16 w-16 hover:bg-[var(--hover-bg)] dark:hover:bg-[var(--hover-bg-dark)] text-[var(--color-gray-500)] hover:text-[var(--color-gray-700)] dark:text-[var(--color-gray-400)] dark:hover:text-[var(--color-gray-200)]"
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
                  className="cursor-pointer hover:bg-[var(--hover-bg)] dark:hover:bg-[var(--hover-bg-dark)]"
                >
                  <Sun size={16} className="mr-2" />
                  <span>{tSettings('lightMode')}</span>
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem
                  value="dark"
                  className="cursor-pointer hover:bg-[var(--hover-bg)] dark:hover:bg-[var(--hover-bg-dark)]"
                >
                  <Moon size={16} className="mr-2" />
                  <span>{tSettings('darkMode')}</span>
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem
                  value="system"
                  className="cursor-pointer hover:bg-[var(--hover-bg)] dark:hover:bg-[var(--hover-bg-dark)]"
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
                      'h-16 w-16 hover:bg-[var(--hover-bg)] dark:hover:bg-[var(--hover-bg-dark)] text-[var(--color-gray-500)] hover:text-[var(--color-gray-700)] dark:text-[var(--color-gray-400)] dark:hover:text-[var(--color-gray-200)]',
                      aiAssistantOpen &&
                        'bg-[var(--selected-bg)] text-[var(--color-brand-700)] dark:bg-[var(--selected-bg-dark)] dark:text-[var(--color-brand-300)]'
                    )}
                  >
                    <Brain size={16} />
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
            className="h-16 w-16 hover:bg-[var(--hover-bg)] dark:hover:bg-[var(--hover-bg-dark)] text-[var(--color-gray-500)] hover:text-[var(--color-gray-700)] dark:text-[var(--color-gray-400)] dark:hover:text-[var(--color-gray-200)]"
          >
            <HelpCircle size={16} />
          </Button>
        </div>
      </div>
    </TooltipProvider>
  );
};
