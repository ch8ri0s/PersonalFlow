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

export const ExpandedSidebar: React.FC<SidebarProps> = ({
  collapsed,
  currentPath,
  onCollapse,
}) => {
  const [isAboutModalOpen, setIsAboutModalOpen] = React.useState(false);
  const { tNavigation, tSidebar } = useTranslation();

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
      className="w-64 bg-[var(--surface-default)] h-screen flex flex-col"
      data-testid="sidebar"
    >
      <div className="h-16 px-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-md flex items-center justify-center bg-[var(--color-brand-600)] text-white">
            <span className="font-bold">P</span>
          </div>
          <span className="text-[15px] font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
            PersonalFlow
          </span>
        </div>
        <button
          onClick={onCollapse}
          className="text-[var(--color-gray-500)] hover:text-[var(--color-gray-700)] dark:text-[var(--color-gray-400)] dark:hover:text-[var(--color-gray-200)] p-1 rounded-md hover:bg-[var(--hover-bg)] dark:hover:bg-[var(--hover-bg-dark)]"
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
                ? 'bg-[var(--color-brand-100)] text-[var(--color-brand-700)] dark:bg-[var(--color-brand-900)]/40 dark:text-[var(--color-brand-300)]'
                : 'text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)] hover:bg-[var(--color-brand-50)] dark:hover:bg-[var(--color-brand-900)]/20'
            }`}
          >
            <span>{item.icon}</span>
            <span className="text-sm font-medium">{item.label}</span>
          </Link>
        ))}
      </nav>

      <div className="border-t border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] p-4">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <div className="flex items-center gap-2 cursor-pointer hover:bg-[var(--hover-bg)] dark:hover:bg-[var(--hover-bg-dark)] p-1 rounded-md">
              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-brand-100 dark:bg-brand-900 text-brand-700 dark:text-brand-400">
                  US
                </AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] truncate">
                  User
                </p>
                <p className="text-xs text-[var(--color-gray-500)] truncate">
                  olivier@example.com
                </p>
              </div>
            </div>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <div className="flex items-center justify-start p-2">
              <Avatar className="h-8 w-8 mr-3">
                <AvatarFallback className="bg-brand-100 dark:bg-brand-900 text-brand-700 dark:text-brand-400">
                  US
                </AvatarFallback>
              </Avatar>
              <div className="flex flex-col space-y-1">
                <p className="text-sm font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
                  User
                </p>
                <p className="text-xs text-[var(--color-gray-500)]">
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
    </div>
  );
};
