import React from 'react';
import { Link } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  Building2,
  BarChart4,
  Settings,
} from 'lucide-react';
import { SidebarProps } from '../../types';
import {
  Avatar,
  AvatarFallback,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../ui';
import { useTranslation } from '../../hooks/useTranslation';

export const CollapsedSidebar: React.FC<SidebarProps> = ({ currentPath }) => {
  const { tNavigation } = useTranslation();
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
      className="w-16 bg-[var(--surface-default)] h-screen flex flex-col"
      data-testid="sidebar"
    >
      <div className="h-16 flex items-center justify-center">
        <div className="w-8 h-8 rounded-md flex items-center justify-center bg-[var(--color-brand-600)] text-white">
          <span className="font-bold">P</span>
        </div>
      </div>
      <nav className="flex-1 py-4">
        {navItems.map((item) => (
          <div key={item.path} className="mb-1 px-2">
            <Link
              to={item.path}
              className={`h-10 w-10 rounded-md flex items-center justify-center transition-colors ${
                currentPath?.startsWith(item.path)
                  ? 'bg-[var(--color-brand-100)] text-[var(--color-brand-700)] dark:bg-[var(--color-brand-900)]/40 dark:text-[var(--color-brand-300)]'
                  : 'text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] hover:bg-[var(--color-brand-50)] dark:hover:bg-[var(--color-brand-900)]/20'
              }`}
            >
              {item.icon}
            </Link>
          </div>
        ))}
      </nav>
      <div className="p-4 flex justify-center">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="cursor-pointer">
              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-[var(--color-brand-100)] text-[var(--color-brand-700)] dark:bg-[var(--color-brand-900)]/40 dark:text-[var(--color-brand-300)]">
                  US
                </AvatarFallback>
              </Avatar>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem>Profile</DropdownMenuItem>
            <DropdownMenuItem>Settings</DropdownMenuItem>
            <DropdownMenuItem>Logout</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
};
