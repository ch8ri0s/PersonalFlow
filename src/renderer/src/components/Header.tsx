import React, { useState } from 'react';
import '../styles/Header.css';
import { HeaderProps } from '../types/index';
import { Bell, Search } from 'lucide-react';
import { UserNav } from './UserNav';
import { logger } from '../utils/logger';

const Header: React.FC<HeaderProps> = ({
  darkMode: _darkMode,
  toggleDarkMode: _toggleDarkMode,
  toggleSidebar,
}) => {
  const [showNewMenu, setShowNewMenu] = useState<boolean>(false);

  const _handleNewEntityClick = () => {
    setShowNewMenu(!showNewMenu);
  };

  const handleSync = async () => {
    try {
      await (window.api as any).invoke('sync:start');
    } catch (error) {
      logger.error('Sync error:', { error });
      // Show error notification
    }
  };

  return (
    <header className="flex items-center justify-between p-4 bg-[var(--surface-default)] border-b border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)]">
      <button
        onClick={toggleSidebar}
        className="p-2 rounded-[var(--radius-md)] hover:bg-[var(--color-brand-50)] dark:hover:bg-[var(--color-brand-900)]/20"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="h-6 w-6"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M4 6h16M4 12h16M4 18h16"
          />
        </svg>
      </button>
      <div className="flex-1 mx-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-gray-400)]" />
          <input
            type="search"
            placeholder="Search..."
            className="w-full pl-10 pr-4 py-2 rounded-[var(--radius-md)] border border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] bg-[var(--surface-default)] text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-600)]"
          />
        </div>
      </div>
      <div className="flex items-center space-x-4">
        <button
          onClick={handleSync}
          className="p-2 rounded-[var(--radius-md)] hover:bg-[var(--color-brand-50)] dark:hover:bg-[var(--color-brand-900)]/20"
        >
          <Bell className="w-6 h-6" />
        </button>
        <UserNav />
      </div>
    </header>
  );
};

export default Header;
