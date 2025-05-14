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
  ChevronRight
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { cn } from '../../utils/cn';
import { Avatar, AvatarFallback } from '../ui/avatar';
import { Button } from '../ui/button';
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuSeparator, 
  DropdownMenuTrigger 
} from '../ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../ui/tooltip';

export interface ToolbarProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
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
}

export const Toolbar: React.FC<ToolbarProps> = ({
  darkMode,
  onToggleDarkMode,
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
}) => {
  return (
    <TooltipProvider>
      <div className="h-16 px-4 border-b border-gray-200 bg-white flex items-center justify-between">
        <div className="flex items-center gap-2">
          {showSidebarOpenIcon && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onSidebarOpen}
              className="text-gray-500 hover:text-gray-700"
            >
              <Menu size={20} />
            </Button>
          )}
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold text-gray-900">{title}</h1>
            {infoTooltip && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button className="text-gray-400 hover:text-gray-600 focus:outline-none">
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
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 h-4 w-4" />
              <input 
                type="text" 
                placeholder="Search..." 
                className="h-9 pl-9 pr-4 bg-gray-50 border border-gray-200 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-brand-200 focus:border-brand-300 focus:bg-white transition-colors"
              />
            </div>
          </div>
          
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button 
                variant="outline" 
                size="sm" 
                className="border-gray-200 text-gray-700 hover:text-gray-900 gap-1"
              >
                <Plus size={16} className="mr-1" />
                Create
                <ChevronDown size={14} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem>
                <UserPlus size={16} className="mr-2" />
                <span>New Contact</span>
              </DropdownMenuItem>
              <DropdownMenuItem>
                <Building size={16} className="mr-2" />
                <span>New Company</span>
              </DropdownMenuItem>
              <DropdownMenuItem>
                <Bell size={16} className="mr-2" />
                <span>New Reminder</span>
              </DropdownMenuItem>
              <DropdownMenuItem>
                <FileText size={16} className="mr-2" />
                <span>New Note</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            variant="ghost"
            size="icon"
            onClick={onToggleDarkMode}
            className="text-gray-500 hover:text-gray-700"
          >
            {darkMode ? <Sun size={20} /> : <Moon size={20} />}
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={onHelpClick}
            className="text-gray-500 hover:text-gray-700"
          >
            <HelpCircle size={20} />
          </Button>
          
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="rounded-full">
                <Avatar className="h-8 w-8">
                  <AvatarFallback className="bg-brand-100 text-brand-700">
                    {username?.substring(0, 2).toUpperCase() || 'U'}
                  </AvatarFallback>
                </Avatar>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <div className="flex items-center justify-start p-2">
                <div className="flex flex-col space-y-1">
                  <p className="text-sm font-medium">{username}</p>
                  <p className="text-xs text-gray-500">olivier@example.com</p>
                </div>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onProfileClick}>
                <User size={16} className="mr-2" />
                <span>Profile Settings</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onLogoutClick}>
                <LogOut size={16} className="mr-2" />
                <span>Log out</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </TooltipProvider>
  );
};
