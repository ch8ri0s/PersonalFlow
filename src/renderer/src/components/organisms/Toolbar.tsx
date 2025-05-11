import React, { useState } from 'react';
import { 
  Menu, 
  Search, 
  Plus, 
  Sun, 
  Moon,
  UserPlus,
  Building,
  Bell,
  FileText
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { cn } from '../../utils/cn';
import { AvatarMenu } from '../molecules/AvatarMenu';

interface ToolbarProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onToggleSidebar: () => void;
  username?: string;
  avatar?: string;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  darkMode,
  onToggleDarkMode,
  onToggleSidebar,
  username = 'User',
  avatar,
}) => {
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  
  const toggleCreateMenu = () => setShowCreateMenu(!showCreateMenu);
  const hideCreateMenu = () => setShowCreateMenu(false);
  
  return (
    <header className="sticky top-0 z-40 flex h-toolbar items-center border-b border-border bg-background px-4 shadow-sm">
      {/* Left section */}
      <div className="flex items-center">
        <div className="mr-3">
          <AvatarMenu username={username} avatar={avatar} collapsed={true} inToolbar={true} />
        </div>
        
        <button
          onClick={onToggleSidebar}
          className="mr-4 flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent/10 hover:text-foreground"
          aria-label="Toggle sidebar"
        >
          <Menu size={20} />
        </button>

        <div className="relative w-full max-w-md lg:max-w-sm">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search contacts, companies, notes..."
              className="h-9 w-full rounded-md border border-input bg-background py-2 pl-10 pr-4 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary"
            />
            <div className="absolute right-3 top-1/2 -translate-y-1/2">
              <kbd className="pointer-events-none hidden h-5 select-none items-center gap-1 rounded border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground opacity-100 sm:flex">
                ⌘K
              </kbd>
            </div>
          </div>
        </div>
      </div>

      {/* Right section */}
      <div className="ml-auto flex items-center space-x-2">
        <button
          onClick={onToggleDarkMode}
          className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent/10 hover:text-foreground"
          aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
        >
          {darkMode ? <Sun size={20} /> : <Moon size={20} />}
        </button>

        {/* Create button with dropdown */}
        <div className="relative">
          <button
            onClick={toggleCreateMenu}
            className="flex h-8 items-center justify-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Plus size={16} className="mr-1" />
            <span>Create</span>
          </button>

          {showCreateMenu && (
            <>
              <div className="fixed inset-0 z-10" onClick={hideCreateMenu} />
              <div className="absolute right-0 z-20 mt-1 w-56 rounded-md border bg-popover p-1 shadow-md">
                <Link
                  to="/contacts/new"
                  className="flex w-full items-center rounded-sm px-2 py-1.5 text-sm hover:bg-accent/10"
                  onClick={hideCreateMenu}
                >
                  <UserPlus size={16} className="mr-2" />
                  New Contact
                </Link>
                <Link
                  to="/organizations/new"
                  className="flex w-full items-center rounded-sm px-2 py-1.5 text-sm hover:bg-accent/10"
                  onClick={hideCreateMenu}
                >
                  <Building size={16} className="mr-2" />
                  New Company
                </Link>
                <Link
                  to="/reminders/new"
                  className="flex w-full items-center rounded-sm px-2 py-1.5 text-sm hover:bg-accent/10"
                  onClick={hideCreateMenu}
                >
                  <Bell size={16} className="mr-2" />
                  New Reminder
                </Link>
                <Link
                  to="/notes/new"
                  className="flex w-full items-center rounded-sm px-2 py-1.5 text-sm hover:bg-accent/10"
                  onClick={hideCreateMenu}
                >
                  <FileText size={16} className="mr-2" />
                  New Note
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}; 