import React from 'react';
import { Link } from 'react-router';
import {
  LayoutDashboard,
  Users,
  Building2,
  Bell,
  BarChart4,
  Settings,
  ChevronLeft,
  LogOut,
  User,
  Info,
} from 'lucide-react';
import { SidebarProps } from '../types/index';
import { Avatar, AvatarFallback } from './ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './ui/DropdownMenu';
import { AboutModal } from './AboutModal';
import { useTranslation } from '../hooks/useTranslation';

const Sidebar: React.FC<SidebarProps> = ({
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
      path: '/reminders',
      label: tNavigation('reminders'),
      icon: <Bell size={18} />,
    },
    {
      path: '/reports',
      label: tNavigation('network'),
      icon: <BarChart4 size={18} />,
    },
    {
      path: '/settings',
      label: tNavigation('settings'),
      icon: <Settings size={18} />,
    },
  ];

  if (collapsed) {
    return (
      <>
        <div
          className="w-16 border-r border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 h-screen flex flex-col"
          data-testid="sidebar"
        >
          <div className="h-16 border-b border-gray-200 dark:border-gray-700 flex items-center justify-center">
            <div className="w-8 h-8 bg-brand-600 dark:bg-brand-500 rounded-md flex items-center justify-center">
              <span className="text-white font-bold">P</span>
            </div>
          </div>
          <nav className="flex-1 py-4">
            {navItems.map((item) => (
              <div key={item.path} className="mb-1 px-2">
                <Link
                  to={item.path}
                  className={`h-10 w-10 rounded-md flex items-center justify-center ${
                    currentPath?.startsWith(item.path)
                      ? 'bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400'
                      : 'text-gray-500 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800'
                  }`}
                >
                  {item.icon}
                </Link>
              </div>
            ))}
          </nav>

          <div className="border-t border-gray-200 p-4 flex justify-center">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="cursor-pointer">
                  <Avatar className="h-8 w-8">
                    <AvatarFallback className="bg-brand-100 text-brand-700">
                      US
                    </AvatarFallback>
                  </Avatar>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <div className="flex items-center justify-start p-2">
                  <Avatar className="h-8 w-8 mr-3">
                    <AvatarFallback className="bg-brand-100 text-brand-700">
                      US
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex flex-col space-y-1">
                    <p className="text-sm font-medium">User</p>
                    <p className="text-xs text-gray-500">olivier@example.com</p>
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

        {/* About Modal */}
        <AboutModal
          isOpen={isAboutModalOpen}
          onClose={() => setIsAboutModalOpen(false)}
        />
      </>
    );
  }

  return (
    <>
      <div
        className="w-64 border-r border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 h-screen flex flex-col"
        data-testid="sidebar"
      >
        <div className="h-16 border-b border-gray-200 dark:border-gray-700 px-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-brand-600 dark:bg-brand-500 rounded-md flex items-center justify-center">
              <span className="text-white font-bold">P</span>
            </div>
            <span className="font-semibold text-gray-900 dark:text-white">
              PersonalFlow
            </span>
          </div>
          <button
            onClick={onCollapse}
            className="text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 p-1 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800"
          >
            <ChevronLeft size={18} />
          </button>
        </div>

        <nav className="flex-1 py-4 px-2">
          {navItems.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              className={`h-9 mb-1 px-3 rounded-md flex items-center gap-2.5 ${
                currentPath?.startsWith(item.path)
                  ? 'bg-brand-50 dark:bg-brand-900/30 text-brand-600 dark:text-brand-400'
                  : 'text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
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
                  <AvatarFallback className="bg-brand-100 dark:bg-brand-900 text-brand-700 dark:text-brand-400">
                    US
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-900 dark:text-white truncate">
                    User
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                    olivier@example.com
                  </p>
                </div>
              </div>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-56 dark:bg-gray-800 dark:border-gray-700"
            >
              <div className="flex items-center justify-start p-2">
                <Avatar className="h-8 w-8 mr-3">
                  <AvatarFallback className="bg-brand-100 dark:bg-brand-900 text-brand-700 dark:text-brand-400">
                    US
                  </AvatarFallback>
                </Avatar>
                <div className="flex flex-col space-y-1">
                  <p className="text-sm font-medium dark:text-white">User</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    olivier@example.com
                  </p>
                </div>
              </div>
              <DropdownMenuSeparator className="dark:border-gray-700" />
              <DropdownMenuItem onClick={() => setIsAboutModalOpen(true)}>
                <Info size={16} className="mr-2" />
                <span>{tSidebar('aboutPersonalCRM')}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => (window.location.href = '/settings')}
                className="dark:text-gray-300 dark:hover:bg-gray-700 dark:focus:bg-gray-700"
              >
                <User size={16} className="mr-2" />
                <span>{tSidebar('profileSettings')}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => (window.location.href = '/dashboard')}
                className="dark:text-gray-300 dark:hover:bg-gray-700 dark:focus:bg-gray-700"
              >
                <LogOut size={16} className="mr-2" />
                <span>{tSidebar('logout')}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* About Modal */}
      <AboutModal
        isOpen={isAboutModalOpen}
        onClose={() => setIsAboutModalOpen(false)}
      />
    </>
  );
};

export default Sidebar;
