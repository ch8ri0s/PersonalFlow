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
import '../styles/Sidebar.css';
import { SidebarProps } from '../types';

const Sidebar: React.FC<SidebarProps> = ({ collapsed, currentPath }) => {
  const navItems = [
    { path: '/dashboard', label: 'Dashboard', icon: <FaTachometerAlt /> },
    { path: '/contacts', label: 'Contacts', icon: <FaAddressBook /> },
    { path: '/organizations', label: 'Organizations', icon: <FaBuilding /> },
    { path: '/reminders', label: 'Reminders', icon: <FaBell /> },
    { path: '/reports', label: 'Reports', icon: <FaChartBar /> },
    { path: '/settings', label: 'Settings', icon: <FaCog /> },
  ];

  return (
    <div className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
      <nav className="sidebar-nav">
        <ul>
          {navItems.map((item) => (
            <li key={item.path}>
              <Link
                to={item.path}
                className={`nav-link ${
                  currentPath.startsWith(item.path) ? 'active' : ''
                }`}
                title={collapsed ? item.label : ''}
              >
                <span className="nav-icon">{item.icon}</span>
                {!collapsed && <span className="nav-label">{item.label}</span>}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
};

export default Sidebar;
