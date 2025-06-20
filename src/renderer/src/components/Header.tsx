import React, { FC, useState } from 'react';
import { Link } from 'react-router-dom';
import { FaMoon, FaSun, FaBars, FaSync, FaPlus } from 'react-icons/fa';
import '../styles/Header.css';
import { HeaderProps } from '../types/index';
import { Bell, Search } from 'lucide-react';
import { UserNav } from './UserNav';

const Header: React.FC<HeaderProps> = ({
  darkMode,
  toggleDarkMode,
  toggleSidebar,
}) => {
  const [showNewMenu, setShowNewMenu] = useState<boolean>(false);

  const handleNewEntityClick = () => {
    setShowNewMenu(!showNewMenu);
  };

  const handleSync = async () => {
    try {
      await (window.api as any).invoke('sync:start');
    } catch (error) {
      console.error('Sync error:', error);
      // Show error notification
    }
  };

  return (
    <header className="flex items-center justify-between p-4 bg-white dark:bg-gray-800 border-b dark:border-gray-700">
      <button onClick={toggleSidebar} className="p-2 rounded-md hover:bg-gray-100 dark:hover:bg-gray-700">
        <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>
      <div className="flex-1 mx-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input
            type="search"
            placeholder="Search..."
            className="w-full pl-10 pr-4 py-2 rounded-md border bg-gray-50 dark:bg-gray-700 dark:border-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>
      <div className="flex items-center space-x-4">
        <button
          onClick={handleSync}
          className="p-2 rounded-md hover:bg-gray-100 dark:hover:bg-gray-700"
        >
          <Bell className="w-6 h-6" />
        </button>
        <UserNav />
      </div>
    </header>
  );
};

export default Header;




