import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Settings, User, LogOut } from 'lucide-react';
import { cn } from '../../utils/cn';

export interface AvatarMenuProps {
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
    .toUpperCase();
  
  return (
    <div className={cn("relative", inToolbar ? "mt-0" : "mt-auto")}>
      {/* Avatar Button */}
      <button
        onClick={toggleMenu}
        className={cn(
          "flex items-center p-2 hover:bg-muted rounded-md transition-colors",
          collapsed ? "justify-center" : "justify-start w-full px-3",
          inToolbar ? "h-9 w-9" : "h-auto"
        )}
      >
        <div
          className={cn(
            "flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground text-sm font-medium",
            inToolbar ? "h-8 w-8" : ""
          )}
        >
          {avatar ? (
            <img
              src={avatar}
              alt={username}
              className="h-full w-full rounded-full object-cover"
            />
          ) : (
            initials
          )}
        </div>
        
        {!collapsed && !inToolbar && (
          <div className="ml-3 flex flex-1 flex-col text-left">
            <span className="text-sm font-medium">{username}</span>
          </div>
        )}
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-10"
            onClick={closeMenu}
          />
          <div
            className={cn(
              "absolute z-20 w-56 rounded-md border bg-card p-1 shadow-md",
              inToolbar ? "right-0 top-full mt-1" : "bottom-full left-0 mb-1"
            )}
          >
            <div className="border-b p-2 mb-1">
              <p className="text-sm font-medium">{username}</p>
            </div>

            <Link
              to="/profile"
              className="flex w-full items-center rounded-sm px-2 py-1.5 text-sm hover:bg-muted"
              onClick={closeMenu}
            >
              <User className="mr-2 h-4 w-4" />
              Profile
            </Link>
            
            <Link
              to="/settings"
              className="flex w-full items-center rounded-sm px-2 py-1.5 text-sm hover:bg-muted"
              onClick={closeMenu}
            >
              <Settings className="mr-2 h-4 w-4" />
              Settings
            </Link>
            
            <button
              className="flex w-full items-center rounded-sm px-2 py-1.5 text-sm text-left hover:bg-muted"
              onClick={closeMenu}
            >
              <LogOut className="mr-2 h-4 w-4" />
              Sign out
            </button>
          </div>
        </>
      )}
    </div>
  );
}; 