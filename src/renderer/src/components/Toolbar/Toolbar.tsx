import React, { useState, useRef } from 'react';
import { 
  Menu, 
  Search, 
  Plus, 
  Sun, 
  Moon,
  UserPlus,
  Building,
  Bell,
  FileText,
  Info,
  HelpCircle,
  User,
  LogOut,
  ChevronDown,
  ChevronRight,
  Laptop,
  Brain
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { cn } from "../../utils/Cn";
import { Avatar, AvatarFallback } from '../ui/avatar';
import { Button } from '../ui/button';
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuSeparator, 
  DropdownMenuTrigger,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem
} from '../ui/DropdownMenu';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../ui/tooltip';
import { useTranslation } from '../../hooks/useTranslation';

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
  const { tCommon, tContacts, tNavigation } = useTranslation();
  
  // Get theme icon based on current mode
  const getThemeIcon = () => {
    switch(themeMode) {
      case 'light':
        return <Sun size={20} />;
      case 'dark':
        return <Moon size={20} />;
      case 'system':
        return <Laptop size={20} />;
    }
  };
  
  return (
    <TooltipProvider>
      <div className="h-16 px-4 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 flex items-center justify-between">
        <div className="flex items-center gap-2">
          {showSidebarOpenIcon && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onSidebarOpen}
              className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
            >
              <Menu size={20} />
            </Button>
          )}
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold text-gray-900 dark:text-white">{title}</h1>
            {infoTooltip && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button className="text-gray-400 hover:text-gray-600 dark:text-gray-500 dark:hover:text-gray-300 focus:outline-none">
                    <Info size={16} />
                  </button>
                </TooltipTrigger>
                <TooltipContent>
                  <p>{infoTooltip}</p>
                </TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>
        
        <div className="flex items-center gap-2">
          <div className="mr-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 dark:text-gray-500 h-4 w-4" />
              <input 
                type="text" 
                placeholder="Search..." 
                className="h-9 pl-9 pr-4 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-brand-200 dark:focus:ring-brand-700 focus:border-brand-300 dark:focus:border-brand-600 focus:bg-white dark:focus:bg-gray-800 dark:text-white transition-colors"
              />
            </div>
          </div>
          
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button 
                variant="outline" 
                size="sm" 
                className="border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white gap-1 dark:bg-gray-800 dark:hover:bg-gray-700"
              >
                <Plus size={16} className="mr-1" />
                {tCommon('create')}
                <ChevronDown size={14} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 dark:bg-gray-800 dark:border-gray-700">
              <DropdownMenuItem 
                onClick={onNewContact}
                className="dark:text-gray-300 dark:hover:bg-gray-700 dark:focus:bg-gray-700"
              >
                <UserPlus size={16} className="mr-2" />
                <span>{tContacts('newContact')}</span>
              </DropdownMenuItem>
              <DropdownMenuItem className="dark:text-gray-300 dark:hover:bg-gray-700 dark:focus:bg-gray-700">
                <Bell size={16} className="mr-2" />
                <span>{tNavigation('reminders')}</span>
              </DropdownMenuItem>
              <DropdownMenuItem className="dark:text-gray-300 dark:hover:bg-gray-700 dark:focus:bg-gray-700">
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
                className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
              >
                {getThemeIcon()}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48 dark:bg-gray-800 dark:border-gray-700">
              <DropdownMenuRadioGroup value={themeMode} onValueChange={(value) => setThemeMode(value as 'light' | 'dark' | 'system')}>
                <DropdownMenuRadioItem value="light" className="cursor-pointer dark:text-gray-300 dark:hover:bg-gray-700 dark:focus:bg-gray-700">
                  <Sun size={16} className="mr-2" />
                  <span>Light</span>
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="dark" className="cursor-pointer dark:text-gray-300 dark:hover:bg-gray-700 dark:focus:bg-gray-700">
                  <Moon size={16} className="mr-2" />
                  <span>Dark</span>
                </DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="system" className="cursor-pointer dark:text-gray-300 dark:hover:bg-gray-700 dark:focus:bg-gray-700">
                  <Laptop size={16} className="mr-2" />
                  <span>System</span>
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
                      "text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200",
                      aiAssistantOpen && "bg-blue-100 text-blue-600 dark:bg-blue-900 dark:text-blue-400"
                    )}
                  >
                    <Brain size={20} />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  <p>{aiAssistantOpen ? 'Close AI Assistant' : 'Open AI Assistant'}</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          )}

          <Button
            variant="ghost"
            size="icon"
            onClick={onHelpClick}
            className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
          >
            <HelpCircle size={20} />
          </Button>
        </div>
      </div>
    </TooltipProvider>
  );
};
