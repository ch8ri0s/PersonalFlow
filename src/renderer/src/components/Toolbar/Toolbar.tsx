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

export interface ToolbarProps {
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
  
  return (
    <div className="flex h-14 w-full items-center justify-between border-b bg-background px-4">
      <div className="flex items-center">
        <button
          onClick={onToggleSidebar}
          className="mr-4 rounded-md p-2 text-muted-foreground hover:bg-muted"
        >
          <Menu className="h-5 w-5" />
        </button>
        
        <div className="relative flex items-center rounded-md bg-muted px-3 text-muted-foreground">
          <Search className="mr-2 h-4 w-4 flex-shrink-0" />
          <input 
            type="text" 
            placeholder="Search..."
            className="h-9 bg-transparent py-2 text-sm focus:outline-none" 
          />
        </div>
      </div>
      
      <div className="flex items-center space-x-2">
        <button
          className="flex items-center rounded-md bg-muted p-2 text-muted-foreground hover:bg-muted/80"
          onClick={onToggleDarkMode}
        >
          {darkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </button>
        
        <div className="relative">
          <button
            className="flex items-center rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            onClick={toggleCreateMenu}
          >
            <Plus className="mr-1 h-4 w-4" />
            Create
          </button>
          
          {showCreateMenu && (
            <div className="absolute right-0 top-full z-50 mt-2 w-56 rounded-md border bg-card p-1 shadow-md">
              <Link
                to="/contacts/new"
                className="flex w-full items-center rounded-sm px-2 py-1.5 text-sm hover:bg-muted"
                onClick={() => setShowCreateMenu(false)}
              >
                <UserPlus className="mr-2 h-4 w-4" />
                New Contact
              </Link>
              <Link
                to="/organizations/new"
                className="flex w-full items-center rounded-sm px-2 py-1.5 text-sm hover:bg-muted"
                onClick={() => setShowCreateMenu(false)}
              >
                <Building className="mr-2 h-4 w-4" />
                New Company
              </Link>
              <Link
                to="/reminders/new"
                className="flex w-full items-center rounded-sm px-2 py-1.5 text-sm hover:bg-muted"
                onClick={() => setShowCreateMenu(false)}
              >
                <Bell className="mr-2 h-4 w-4" />
                New Reminder
              </Link>
              <Link
                to="/notes/new"
                className="flex w-full items-center rounded-sm px-2 py-1.5 text-sm hover:bg-muted"
                onClick={() => setShowCreateMenu(false)}
              >
                <FileText className="mr-2 h-4 w-4" />
                New Note
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}; 