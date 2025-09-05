/* eslint-disable react/jsx-max-depth */
import React from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  LayoutDashboard,
  Users,
  Building2,
  BarChart4,
  Settings,
  Info,
  User,
  LogOut,
} from 'lucide-react';
import { SidebarProps } from '../../types';
import {
  Avatar,
  AvatarFallback,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../../ui';
import { useTranslation } from '../../hooks/useTranslation';
import { AboutModal } from '../AboutModal';

// eslint-disable-next-line max-lines-per-function
export const ExpandedSidebar: React.FC<SidebarProps> = ({
  collapsed: _collapsed,
  currentPath,
  onCollapse,
}) => {
  const [isAboutModalOpen, setIsAboutModalOpen] = React.useState(false);
  const { tNavigation, tSidebar } = useTranslation();
  const isDev = process.env.NODE_ENV === 'development';

  const navItems = [
    {
      path: '/dashboard',
      label: tNavigation('dashboard'),
      icon: <LayoutDashboard size={18} />,
    },
    {
      path: '/contacts',
      label: tNavigation('contacts'),
      icon: <Users size={18} />,
    },
    {
      path: '/companies',
      label: tNavigation('companies'),
      icon: <Building2 size={18} />,
    },
    {
      path: '/network',
      label: tNavigation('network'),
      icon: <BarChart4 size={18} />,
    },
    {
      path: '/settings',
      label: tNavigation('settings'),
      icon: <Settings size={18} />,
    },
  ];

  return (
    <div
      className="w-64 bg-sidebar h-screen flex flex-col"
      data-testid="sidebar"
    >
      <div className="h-16 px-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-md flex items-center justify-center bg-blue-primary text-white relative">
            <span className="font-bold">P</span>
            {isDev && (
              <span className="absolute -top-1 -right-1 text-[8px] bg-orange-500 text-white px-0.5 rounded font-bold">
                DEV
              </span>
            )}
          </div>
          <span className="text-[15px] font-medium text-sidebar-foreground">
            PersonalFlow
            {isDev && <span className="text-orange-500 text-xs ml-1">(Dev)</span>}
          </span>
        </div>
        <button
          onClick={onCollapse}
          className="text-muted-foreground hover:text-foreground p-1 rounded-md hover:bg-sidebar-accent transition-colors"
          aria-label="Collapse sidebar"
        >
          <ChevronLeft size={18} />
        </button>
      </div>

      <nav className="flex-1 py-4 px-2">
        {navItems.map((item) => (
          <Link
            key={item.path}
            to={item.path}
            className={`h-9 mb-1 px-3 rounded-md flex items-center gap-2.5 transition-colors ${
              currentPath?.startsWith(item.path)
                ? 'bg-blue-accent text-blue-primary'
                : 'text-sidebar-foreground hover:bg-sidebar-accent'
            }`}
          >
            <span>{item.icon}</span>
            <span className="text-sm font-medium">{item.label}</span>
          </Link>
        ))}
      </nav>

      <div className="border-t border-border p-4">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <div className="flex items-center gap-2 cursor-pointer hover:bg-sidebar-accent p-1 rounded-md transition-colors">
              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-blue-accent text-blue-primary">
                  US
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-sidebar-foreground truncate">
                  User
                </p>
                <p className="text-xs text-muted-foreground truncate">
                  olivier@example.com
                </p>
              </div>
            </div>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <div className="flex items-center justify-start p-2">
              <Avatar className="h-8 w-8 mr-3">
                <AvatarFallback className="bg-blue-accent text-blue-primary">
                  US
                </AvatarFallback>
              </Avatar>
              <div className="flex flex-col space-y-1">
                <p className="text-sm font-medium text-foreground">
                  User
                </p>
                <p className="text-xs text-muted-foreground">
                  olivier@example.com
                </p>
              </div>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setIsAboutModalOpen(true)}>
              <Info size={16} className="mr-2" />
              <span>{tSidebar('aboutPersonalCRM')}</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => (window.location.href = '/settings')}
            >
              <User size={16} className="mr-2" />
              <span>{tSidebar('profileSettings')}</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => (window.location.href = '/dashboard')}
            >
              <LogOut size={16} className="mr-2" />
              <span>{tSidebar('logout')}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* About Modal */}
      <AboutModal 
        open={isAboutModalOpen} 
        onOpenChange={setIsAboutModalOpen} 
      />
    </div>
  );
};
