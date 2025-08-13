import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, LayoutDashboard, Users, Building2, BarChart4, Settings, Info, User, LogOut } from 'lucide-react';
import { SidebarProps } from '../../types';
import { Avatar, AvatarFallback, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '../../ui';
import { useTranslation } from '../../hooks/useTranslation';

export const ExpandedSidebar: React.FC<SidebarProps> = ({ collapsed, currentPath, onCollapse }) => {
  const [isAboutModalOpen, setIsAboutModalOpen] = React.useState(false);
  const { tNavigation, tSidebar } = useTranslation();

  const navItems = [
    { path: '/dashboard', label: tNavigation('dashboard'), icon: <LayoutDashboard size={18} /> },
    { path: '/contacts', label: tNavigation('contacts'), icon: <Users size={18} /> },
    { path: '/companies', label: tNavigation('companies'), icon: <Building2 size={18} /> },
    { path: '/network', label: tNavigation('network'), icon: <BarChart4 size={18} /> },
    { path: '/settings', label: tNavigation('settings'), icon: <Settings size={18} /> },
  ];

  return (
    <div className="w-64 bg-white dark:bg-gray-900 h-screen flex flex-col" data-testid="sidebar">
      <div className="h-16 px-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-md flex items-center justify-center bg-blue-600 text-white">
            <span className="font-bold">P</span>
          </div>
          <span className="text-[15px] font-medium text-gray-900 dark:text-gray-100">PersonalFlow</span>
        </div>
        <button
          onClick={onCollapse}
          className="text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200 p-1 rounded-md hover:bg-blue-50 dark:hover:bg-blue-900/20"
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
                ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                : 'text-gray-700 dark:text-gray-300 hover:bg-blue-50 dark:hover:bg-blue-900/20'
            }`}
          >
            <span>{item.icon}</span>
            <span className="text-sm font-medium">{item.label}</span>
          </Link>
        ))}
      </nav>

      <div className="border-t border-gray-200 dark:border-gray-700 p-4">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <div className="flex items-center gap-2 cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800 p-1 rounded-md">
              <Avatar className="h-8 w-8">
                <AvatarFallback className="bg-brand-100 dark:bg-brand-900 text-brand-700 dark:text-brand-400">US</AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 dark:text-white truncate">User</p>
                <p className="text-xs text-gray-500 dark:text-gray-400 truncate">olivier@example.com</p>
              </div>
            </div>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 dark:bg-gray-800 dark:border-gray-700">
            <div className="flex items-center justify-start p-2">
              <Avatar className="h-8 w-8 mr-3">
                <AvatarFallback className="bg-brand-100 dark:bg-brand-900 text-brand-700 dark:text-brand-400">US</AvatarFallback>
              </Avatar>
              <div className="flex flex-col space-y-1">
                <p className="text-sm font-medium dark:text-white">User</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">olivier@example.com</p>
              </div>
            </div>
            <DropdownMenuSeparator className="dark:border-gray-700" />
            <DropdownMenuItem onClick={() => setIsAboutModalOpen(true)}>
              <Info size={16} className="mr-2" />
              <span>{tSidebar('aboutPersonalCRM')}</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => (window.location.href = '/settings')} className="dark:text-gray-300 dark:hover:bg-gray-700 dark:focus:bg-gray-700">
              <User size={16} className="mr-2" />
              <span>{tSidebar('profileSettings')}</span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => (window.location.href = '/dashboard')} className="dark:text-gray-300 dark:hover:bg-gray-700 dark:focus:bg-gray-700">
              <LogOut size={16} className="mr-2" />
              <span>{tSidebar('logout')}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
};



