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
  LogOut
} from 'lucide-react';
import { Link } from 'react-router-dom';

import { cn } from '../../utils/cn';
import { AvatarMenu } from '../molecules/AvatarMenu';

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
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const avatarRef = useRef<HTMLDivElement>(null);
  
  const toggleCreateMenu = () => setShowCreateMenu(!showCreateMenu);
  
  // Close dropdown if clicked outside
  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (avatarRef.current && !avatarRef.current.contains(event.target as Node)) {
        setAvatarOpen(false);
      }
    }
    if (avatarOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    } else {
      document.removeEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [avatarOpen]);

  return (
    <div className="self-stretch h-12 p-2.5 border-b border-gray-100 flex items-center gap-2.5 overflow-hidden">
      <div className="flex items-center gap-1">
        {showSidebarOpenIcon && (
          <button
            className="mr-2 p-1 rounded hover:bg-gray-200"
            onClick={onSidebarOpen}
            title="Open sidebar"
            type="button"
          >
            <Menu className="w-5 h-5 text-gray-400" />
          </button>
        )}
        <div className="justify-center text-black text-xs font-bold font-sans leading-snug">{title}</div>
        <span title={infoTooltip || ''}>
          <Info className="w-4 h-4 text-gray-400 cursor-pointer" />
        </span>
      </div>
      <div className="flex-1 self-stretch" />
      <AvatarMenu username={username} avatar={avatar} inToolbar />
      <button
        className="size-4 flex items-center justify-center text-gray-400 hover:text-gray-600 ml-2"
        onClick={onHelpClick}
        title="Help"
        type="button"
      >
        <HelpCircle className="w-4 h-4" />
      </button>
    </div>
  );
}; 