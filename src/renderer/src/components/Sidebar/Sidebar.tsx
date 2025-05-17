import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  LayoutDashboard,
  Users,
  Building2,
  Bell,
  Calendar,
  MessagesSquare,
  Settings,
  Menu,
  X,
  Moon,
  Sun,
  User,
  LogOut
} from 'lucide-react';
import { Tooltip } from 'react-tooltip';
import { cn } from '../../utils/cn';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { Avatar, AvatarFallback } from '../ui/avatar';

export interface SidebarProps {
  collapsed?: boolean;
  currentPath?: string;
  username?: string;
  avatar?: string;
  darkMode?: boolean;
  onToggleDarkMode?: () => void;
}

interface NavItemProps {
  to: string;
  icon: React.ReactNode;
  label: string;
  isActive: boolean;
  collapsed?: boolean;
}

const NavItem: React.FC<NavItemProps> = ({ to, icon, label, isActive, collapsed = false }) => {
  const id = `nav-tooltip-${label.toLowerCase().replace(/\s+/g, '-')}`;
  
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        cn(
          'flex h-10 w-full items-center rounded-md px-3 py-2 text-sm transition-all duration-200',
          collapsed ? 'justify-center px-0' : 'gap-3 px-3',
          isActive
            ? 'bg-primary/10 text-primary'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground group'
        )
      }
      data-tooltip-id={collapsed ? id : undefined}
    >
      {icon}
      
      {!collapsed && (
        <motion.span
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="font-medium"
        >
          {label}
        </motion.span>
      )}
      
      {collapsed && (
        <Tooltip id={id} content={label} place="right" />
      )}
    </NavLink>
  );
};

export const Sidebar: React.FC<SidebarProps> = ({ 
  collapsed: propCollapsed,
  currentPath = '/',
  username = 'User',
  avatar,
  darkMode = false,
  onToggleDarkMode,
}) => {
  const [localCollapsed, setLocalCollapsed] = useState(false);
  
  // Use either prop collapsed or local state
  const collapsed = propCollapsed !== undefined ? propCollapsed : localCollapsed;
  
  const toggleSidebar = () => {
    setLocalCollapsed(!localCollapsed);
  };

  // Handle profile settings click
  const handleProfileClick = () => {
    window.location.href = '/settings';
  };

  // Handle logout click
  const handleLogout = () => {
    // Log the action - in a real app, this would handle the logout process
    window.api.log('info', 'User logged out');
    console.log('Logging out...');
    
    // For demo purposes, just redirect to dashboard
    window.location.href = '/dashboard';
  };
  
  // Get initials from username
  const initials = username
    .split(' ')
    .map(n => n[0])
    .join('')
    .toUpperCase();

  const sidebarVariants = {
    expanded: {
      width: '16rem',
      transition: {
        duration: 0.3,
      },
    },
    collapsed: {
      width: '3.5rem',
      transition: {
        duration: 0.3,
      },
    },
  };
  
  const navItems = [
    { to: '/dashboard', icon: <LayoutDashboard className="h-5 w-5" />, label: 'Dashboard' },
    { to: '/contacts', icon: <Users className="h-5 w-5" />, label: 'Contacts' },
    { to: '/organizations', icon: <Building2 className="h-5 w-5" />, label: 'Organizations' },
    { to: '/reminders', icon: <Bell className="h-5 w-5" />, label: 'Reminders' },
    { to: '/tasks', icon: <Calendar className="h-5 w-5" />, label: 'Tasks' },
    { to: '/timeline', icon: <MessagesSquare className="h-5 w-5" />, label: 'Timeline' },
  ];

  return (
    <motion.aside
      variants={sidebarVariants}
      initial={collapsed ? 'collapsed' : 'expanded'}
      animate={collapsed ? 'collapsed' : 'expanded'}
      className={cn(
        'flex h-full shrink-0 flex-col border-r bg-background z-10'
      )}
    >
      <div className="flex h-14 items-center justify-between border-b px-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex items-center w-full text-left cursor-pointer hover:bg-muted rounded-md px-2 py-1.5 transition-colors">
              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-brand-100 text-brand-700">
                  {initials}
                </AvatarFallback>
              </Avatar>
              {!collapsed && (
                <span className="ml-3 text-sm font-medium">User</span>
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="right" className="w-56">
            <div className="flex items-center justify-start p-2">
              <Avatar className="h-8 w-8 mr-3">
                <AvatarFallback className="bg-brand-100 text-brand-700">
                  {initials}
                </AvatarFallback>
              </Avatar>
              <div className="flex flex-col space-y-1">
                <p className="text-sm font-medium">{username}</p>
                <p className="text-xs text-gray-500">olivier@example.com</p>
              </div>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleProfileClick}>
              <User size={16} className="mr-2" />
              <span>Profile Settings</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={handleLogout}>
              <LogOut size={16} className="mr-2" />
              <span>Log out</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        <button 
          onClick={toggleSidebar}
          className="flex w-full items-center justify-center rounded-md p-2 mb-2 hover:bg-muted text-muted-foreground transition-colors"
        >
          {collapsed ? <Menu className="h-5 w-5" /> : <X className="h-5 w-5" />}
        </button>
        
        {navItems.map((item) => (
          <NavItem
            key={item.to}
            to={item.to}
            icon={item.icon}
            label={item.label}
            isActive={currentPath.startsWith(item.to)}
            collapsed={collapsed}
          />
        ))}
      </div>
      
      <div className="border-t p-2">
        <div className="flex flex-col gap-1">
          <NavItem
            to="/settings"
            icon={<Settings className="h-5 w-5" />}
            label="Settings"
            isActive={currentPath === '/settings'}
            collapsed={collapsed}
          />
          
          {onToggleDarkMode && (
            <button
              onClick={onToggleDarkMode}
              className={cn(
                'flex h-10 w-full items-center rounded-md px-3 py-2 text-sm transition-colors',
                collapsed ? 'justify-center px-0' : 'gap-3 px-3',
                'text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              {darkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
              
              {!collapsed && (
                <motion.span
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="font-medium"
                >
                  {darkMode ? 'Light Mode' : 'Dark Mode'}
                </motion.span>
              )}
            </button>
          )}
        </div>
      </div>
    </motion.aside>
  );
}; 