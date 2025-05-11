import React, { useState, useEffect } from 'react';
import { 
  LayoutDashboard, 
  Users, 
  Building, 
  Bell, 
  FileText, 
  Settings, 
  ChevronLeft,
  ChevronRight,
  BarChart2
} from 'lucide-react';

import { NavItem } from '../molecules/NavItem';
import { AvatarMenu } from '../molecules/AvatarMenu';
import { cn } from '../../utils/cn';

interface SidebarProps {
  defaultCollapsed?: boolean;
  currentPath?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  defaultCollapsed = false,
  currentPath = '',
}) => {
  const [isCollapsed, setIsCollapsed] = useState(defaultCollapsed);

  // Set collapsed state on small screens automatically
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 1024) {
        setIsCollapsed(true);
      }
    };

    handleResize(); // Initial check
    window.addEventListener('resize', handleResize);
    
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  // Navigation items
  const navItems = [
    { path: '/dashboard', label: 'Dashboard', icon: <LayoutDashboard size={20} /> },
    { path: '/contacts', label: 'Contacts', icon: <Users size={20} /> },
    { path: '/organizations', label: 'Companies', icon: <Building size={20} /> },
    { path: '/reminders', label: 'Reminders', icon: <Bell size={20} /> },
    { path: '/notes', label: 'Notes', icon: <FileText size={20} /> },
    { path: '/reports', label: 'Analytics', icon: <BarChart2 size={20} /> },
    { path: '/settings', label: 'Settings', icon: <Settings size={20} /> },
  ];

  return (
    <aside
      className={cn(
        'flex h-full flex-col border-r border-border bg-card transition-all duration-300 ease-in-out',
        isCollapsed ? 'w-sidebar-collapsed' : 'w-sidebar-expanded'
      )}
    >
      {/* Brand Logo & App Name */}
      <div className="flex h-toolbar items-center justify-center border-b border-border px-3">
        <div className="flex items-center">
          <div className="h-8 w-8 rounded-md bg-primary text-primary-foreground flex items-center justify-center font-bold">
            PF
          </div>
          {!isCollapsed && (
            <span className="ml-2 font-semibold text-foreground">PersonalFlow</span>
          )}
        </div>
      </div>

      {/* Navigation Items */}
      <div className="flex-1 overflow-y-auto py-4">
        <nav className="flex flex-col gap-1 px-2">
          {navItems.map((item) => (
            <NavItem
              key={item.path}
              to={item.path}
              icon={item.icon}
              label={item.label}
              collapsed={isCollapsed}
              exact={item.path === '/dashboard'}
            />
          ))}
        </nav>
      </div>

      {/* Collapse Control */}
      <div className="px-2 pb-2">
        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          className={cn(
            'flex w-full items-center justify-center rounded-md p-2 text-xs text-muted-foreground',
            'hover:bg-accent/10 hover:text-accent transition-colors',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
          )}
        >
          {isCollapsed ? (
            <ChevronRight size={16} />
          ) : (
            <>
              <ChevronLeft size={16} />
              <span className="ml-2">Collapse</span>
            </>
          )}
        </button>
      </div>

      {/* User Avatar & Menu */}
      <AvatarMenu collapsed={isCollapsed} username="John Doe" />
    </aside>
  );
}; 