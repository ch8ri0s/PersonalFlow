import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Settings, User, LogOut } from 'lucide-react';
import { cn } from "../../utils/Cn";

interface AvatarMenuProps {
  collapsed?: boolean;
  username?: string;
  avatar?: string;
  inToolbar?: boolean;
}

export const AvatarMenu: React.FC<AvatarMenuProps> = ({
  collapsed = false,
  username = 'User',
  avatar,
  inToolbar = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);

  const toggleMenu = () => setIsOpen(!isOpen);
  const closeMenu = () => setIsOpen(false);
  
  // Get initials from username
  const initials = username
    .split(' ')
    .map(n => n[0])
    .join('')
    .toUpperCase()
    .substring(0, 2);

  return (
    <div className={cn(
      "relative",
      inToolbar ? "py-1" : "px-2 py-3 border-t border-border mt-auto"
    )}>
      <button 
        onClick={toggleMenu}
        className={cn(
          'flex items-center rounded-md p-2 transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          'hover:bg-accent/10',
          !inToolbar && 'w-full'
        )}
      >
        <div className="relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/10 text-primary">
          {avatar ? (
            <img src={avatar} alt={username} className="h-full w-full object-cover" />
          ) : (
            <span className="text-sm font-medium">{initials}</span>
          )}
          <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-background bg-success"></span>
        </div>
        
        {!collapsed && !inToolbar && (
          <div className="ml-3 flex flex-1 flex-col text-left">
            <span className="text-sm font-medium text-foreground">{username}</span>
            <span className="text-xs text-muted-foreground">Online</span>
          </div>
        )}
      </button>
      
      {isOpen && (
        <>
          <div 
            className="fixed inset-0 z-40" 
            onClick={closeMenu} 
          />
          <div className={cn(
            "absolute z-50 min-w-[200px] rounded-md border bg-popover p-1 shadow-md",
            inToolbar ? "top-full left-0 mt-1" : "bottom-full left-0 mb-1"
          )}>
            <div className="py-1.5 px-2 text-xs font-medium text-muted-foreground">
              Signed in as <span className="text-foreground">{username}</span>
            </div>
            <div className="h-px w-full bg-border my-1" />
            <Link 
              to="/profile" 
              className="flex items-center rounded-sm px-2 py-1.5 text-sm hover:bg-accent/10"
              onClick={closeMenu}
            >
              <User className="mr-2 h-4 w-4" />
              Profile
            </Link>
            <Link 
              to="/settings" 
              className="flex items-center rounded-sm px-2 py-1.5 text-sm hover:bg-accent/10"
              onClick={closeMenu}
            >
              <Settings className="mr-2 h-4 w-4" />
              Settings
            </Link>
            <div className="h-px w-full bg-border my-1" />
            <button 
              className="flex w-full items-center rounded-sm px-2 py-1.5 text-sm text-destructive hover:bg-destructive/10"
              onClick={() => {
                // Handle logout
                closeMenu();
              }}
            >
              <LogOut className="mr-2 h-4 w-4" />
              Logout
            </button>
          </div>
        </>
      )}
    </div>
  );
}; 