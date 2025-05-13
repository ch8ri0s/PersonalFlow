import React, { FC } from 'react';
import { Link } from 'react-router-dom';
import {
  FaTachometerAlt,
  FaAddressBook,
  FaBuilding,
  FaBell,
  FaCog,
  FaChartBar,
} from 'react-icons/fa';
import { ChevronLeft } from 'lucide-react';
import { SidebarProps } from '../types';

const Sidebar: React.FC<SidebarProps> = ({ collapsed, currentPath, onCollapse }) => {
  const navItems = [
    { path: '/dashboard', label: 'Dashboard', icon: <FaTachometerAlt /> },
    { path: '/contacts', label: 'Contacts', icon: <FaAddressBook /> },
    { path: '/organizations', label: 'Organizations', icon: <FaBuilding /> },
    { path: '/reminders', label: 'Reminders', icon: <FaBell /> },
    { path: '/reports', label: 'Reports', icon: <FaChartBar /> },
    { path: '/settings', label: 'Settings', icon: <FaCog /> },
  ];

  if (collapsed) return null;

  return (
    <div className="w-64 self-stretch bg-neutral-50 border-r-2 border-gray-100 flex flex-col justify-start items-start overflow-hidden">
      <div className="self-stretch h-12 p-2.5 border-b border-gray-100 flex justify-between items-center overflow-hidden">
        <div className="h-9 rounded flex justify-start items-center gap-2.5 overflow-hidden">
          <div className="w-6 h-6 bg-sky-500 rounded-[5px] flex items-center justify-center text-white font-semibold text-xs">S</div>
          <div className="text-black text-sm font-semibold font-sans leading-none">SaaS Design Studio</div>
        </div>
        <button
          className="ml-2 p-1 rounded hover:bg-gray-200"
          onClick={onCollapse}
          title="Collapse sidebar"
        >
          <ChevronLeft className="w-5 h-5 text-gray-400" />
        </button>
      </div>
      <nav className="flex-1 w-full p-2.5 border-b border-gray-100 flex flex-col justify-start items-start overflow-hidden">
        <ul className="w-full">
          {navItems.map((item) => (
            <li key={item.path} className="w-full mb-1 last:mb-0">
              <Link
                to={item.path}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg transition-colors w-full text-black text-sm font-medium hover:bg-gray-100 ${
                  currentPath.startsWith(item.path) ? 'bg-gray-200 font-bold' : ''
                }`}
                title={item.label}
              >
                <span className="text-lg">{item.icon}</span>
                <span>{item.label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
};

export default Sidebar;
