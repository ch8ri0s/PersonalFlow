import React from 'react';
import { Link } from 'react-router-dom';
import { 
  LayoutDashboard, 
  Users, 
  Building2, 
  Bell, 
  BarChart4, 
  Settings,
  ChevronLeft,
  LogOut
} from 'lucide-react';
import { SidebarProps } from '../types';
import { Avatar, AvatarFallback } from './ui/avatar';

const Sidebar: React.FC<SidebarProps> = ({ collapsed, currentPath, onCollapse }) => {
  const navItems = [
    { path: '/dashboard', label: 'Dashboard', icon: <LayoutDashboard size={18} /> },
    { path: '/contacts', label: 'Contacts', icon: <Users size={18} /> },
    { path: '/organizations', label: 'Companies', icon: <Building2 size={18} /> },
    { path: '/reminders', label: 'Reminders', icon: <Bell size={18} /> },
    { path: '/reports', label: 'Reports', icon: <BarChart4 size={18} /> },
    { path: '/settings', label: 'Settings', icon: <Settings size={18} /> },
  ];

  if (collapsed) {
    return (
      <div className="w-16 border-r border-gray-200 bg-white h-screen flex flex-col">
        <div className="h-16 border-b border-gray-200 flex items-center justify-center">
          <div className="w-8 h-8 bg-brand-600 rounded-md flex items-center justify-center">
            <span className="text-white font-bold">P</span>
          </div>
        </div>
        <nav className="flex-1 py-4">
          {navItems.map(item => (
            <div key={item.path} className="mb-1 px-2">
              <Link
                to={item.path}
                className={`h-10 w-10 rounded-md flex items-center justify-center ${
                  currentPath.startsWith(item.path) 
                    ? 'bg-brand-50 text-brand-600' 
                    : 'text-gray-500 hover:bg-gray-50'
                }`}
              >
                {item.icon}
              </Link>
            </div>
          ))}
        </nav>
        
        <div className="border-t border-gray-200 p-4 flex justify-center">
          <Avatar className="h-8 w-8">
            <AvatarFallback className="bg-gray-200 text-gray-700 text-xs">OU</AvatarFallback>
          </Avatar>
        </div>
      </div>
    );
  }

  return (
    <div className="w-64 border-r border-gray-200 bg-white h-screen flex flex-col">
      <div className="h-16 border-b border-gray-200 px-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-brand-600 rounded-md flex items-center justify-center">
            <span className="text-white font-bold">P</span>
          </div>
          <span className="font-semibold text-gray-900">PersonalFlow</span>
        </div>
        <button 
          onClick={onCollapse}
          className="text-gray-400 hover:text-gray-600 p-1 rounded-md hover:bg-gray-100"
        >
          <ChevronLeft size={18} />
        </button>
      </div>
      
      <div className="px-2 py-3 border-b border-gray-200">
        <button className="w-full py-1.5 px-3 text-sm font-medium text-gray-700 rounded-md hover:bg-gray-50 text-left flex items-center gap-2">
          <span className="w-5 h-5 rounded-sm bg-brand-100 flex items-center justify-center">
            <span className="text-xs text-brand-700">P</span>
          </span>
          <span>Personal Workspace</span>
        </button>
      </div>
      
      <nav className="flex-1 py-4 px-2">
        {navItems.map(item => (
          <Link
            key={item.path}
            to={item.path}
            className={`h-9 mb-1 px-3 rounded-md flex items-center gap-2.5 ${
              currentPath.startsWith(item.path) 
                ? 'bg-brand-50 text-brand-600' 
                : 'text-gray-700 hover:bg-gray-50'
            }`}
          >
            <span>{item.icon}</span>
            <span className="text-sm font-medium">{item.label}</span>
          </Link>
        ))}
      </nav>
      
      <div className="border-t border-gray-200 p-4">
        <div className="flex items-center gap-2">
          <Avatar className="h-8 w-8">
            <AvatarFallback className="bg-gray-200 text-gray-700">OU</AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-gray-900 truncate">Olivier U</p>
            <p className="text-xs text-gray-500 truncate">olivier@example.com</p>
          </div>
          <button className="p-1 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100">
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </div>
  );
};

export default Sidebar;
