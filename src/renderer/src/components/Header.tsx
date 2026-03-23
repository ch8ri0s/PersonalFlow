// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { HeaderProps } from '../types/index';
import { Bell, Search } from 'lucide-react';
import { UserNav } from './UserNav';
import { logger } from '../utils/logger';

const Header: React.FC<HeaderProps> = ({
  darkMode: _darkMode,
  toggleDarkMode: _toggleDarkMode,
  toggleSidebar,
  dataTestId,
}) => {
  const handleSync = async () => {
    try {
      await (window.kg as any).invoke('sync:start');
    } catch (error) {
      logger.error('Sync error:', { error });
      // Show error notification
    }
  };

  return (
    <header
      className="flex items-center justify-between p-4 bg-background border-b border-border"
      data-testid={dataTestId || 'header'}
    >
      <button
        onClick={toggleSidebar}
        className="p-2 rounded-md hover:bg-action-accent transition-colors"
        data-testid={
          dataTestId ? `${dataTestId}-sidebar-toggle` : 'header-sidebar-toggle'
        }
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="h-6 w-6"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          data-testid={
            dataTestId
              ? `${dataTestId}-sidebar-toggle-icon`
              : 'header-sidebar-toggle-icon'
          }
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M4 6h16M4 12h16M4 18h16"
          />
        </svg>
      </button>
      <div
        className="flex-1 mx-4"
        data-testid={
          dataTestId
            ? `${dataTestId}-search-container`
            : 'header-search-container'
        }
      >
        <div className="relative">
          <Search
            className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground"
            data-testid={
              dataTestId ? `${dataTestId}-search-icon` : 'header-search-icon'
            }
          />
          <input
            type="search"
            placeholder="Search..."
            className="w-full pl-10 pr-4 py-2 rounded-md border border-transparent bg-transparent text-foreground focus:outline-none focus:bg-[var(--surface-subtle)]"
            data-testid={
              dataTestId ? `${dataTestId}-search-input` : 'header-search-input'
            }
          />
        </div>
      </div>
      <div
        className="flex items-center space-x-4"
        data-testid={dataTestId ? `${dataTestId}-actions` : 'header-actions'}
      >
        <button
          onClick={handleSync}
          className="p-2 rounded-md hover:bg-action-accent transition-colors"
          data-testid={
            dataTestId ? `${dataTestId}-sync-button` : 'header-sync-button'
          }
        >
          <Bell
            className="w-6 h-6"
            data-testid={
              dataTestId ? `${dataTestId}-sync-icon` : 'header-sync-icon'
            }
          />
        </button>
        <UserNav
          data-testid={
            dataTestId ? `${dataTestId}-user-nav` : 'header-user-nav'
          }
        />
      </div>
    </header>
  );
};

export default Header;
