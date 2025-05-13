import React, { FC, useState } from 'react';
import { Link } from 'react-router-dom';
import { FaMoon, FaSun, FaBars, FaSync, FaPlus } from 'react-icons/fa';
import '../styles/Header.css';
import { HeaderProps } from '../types';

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
      await window.api.startSync();
    } catch (error) {
      console.error('Sync error:', error);
      // Show error notification
    }
  };

  return (
    <header className="app-header">
      <div className="header-left">
        <button className="btn btn-icon sidebar-toggle" onClick={toggleSidebar}>
          <FaBars />
        </button>
        <div className="logo-container bg-emerald-500 text-white rounded px-2 py-1">
          <h1>PersonalFlow</h1>
        </div>
      </div>

      <div className="header-right">
        <button className="btn btn-icon" title="Sync" onClick={handleSync}>
          <FaSync />
        </button>

        <button
          className="btn btn-icon"
          title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          onClick={toggleDarkMode}
        >
          {darkMode ? <FaSun /> : <FaMoon />}
        </button>

        <div className="new-entity-container">
          <button
            className="btn btn-primary new-entity-button"
            onClick={handleNewEntityClick}
          >
            <FaPlus /> New
          </button>

          {showNewMenu && (
            <div className="new-entity-menu">
              <Link to="/contacts/new" onClick={() => setShowNewMenu(false)}>
                New Contact
              </Link>
              <Link
                to="/organizations/new"
                onClick={() => setShowNewMenu(false)}
              >
                New Organization
              </Link>
              <Link to="/reminders/new" onClick={() => setShowNewMenu(false)}>
                New Reminder
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;
