/* eslint-disable react/jsx-max-depth */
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

// eslint-disable-next-line max-lines-per-function
export const CollapsedSidebar: React.FC<SidebarProps> = ({ currentPath }) => {
  const { tNavigation } = useTranslation();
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
      className="w-16 bg-sidebar h-screen flex flex-col"
      data-testid="sidebar"
    >
      <div className="h-16 flex items-center justify-center">
        <div className="w-8 h-8 rounded-md flex items-center justify-center bg-blue-primary text-white relative">
          <span className="font-bold">P</span>
          {isDev && (
            <span className="absolute -top-1 -right-1 text-[8px] bg-orange-500 text-white px-0.5 rounded font-bold">
              DEV
            </span>
          )}
        </div>
      </div>
      <nav className="flex-1 py-4">
        {navItems.map((item) => (
          <div key={item.path} className="mb-1 px-2">
            <Link
              to={item.path}
              className={`h-10 w-10 rounded-md flex items-center justify-center transition-colors ${
                currentPath?.startsWith(item.path)
                  ? 'bg-blue-accent text-blue-primary'
                  : 'text-sidebar-foreground hover:bg-sidebar-accent'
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
                <AvatarFallback className="bg-blue-accent text-blue-primary">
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
