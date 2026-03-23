/* eslint-disable max-lines-per-function */
// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import {
  Users,
  Building2,
  Search,
  Plus,
  ChevronRight,
  Star,
  Settings,
} from 'lucide-react';

const light = {
  bg: '#fefefe',
  fg: '#1E3D59',
  card: '#fefefe',
  secondary: '#E8EBEF',
  muted: '#48749E',
  accent: '#DEEEFE',
  border: 'rgba(30,61,89,0.15)',
  sidebar:
    'linear-gradient(180deg, #F4F6F8, color-mix(in oklab, #DEEEFE 15%, #F4F6F8))',
  sidebarBorder: '#DEEEFE',
  orange: '#FA9819',
  inputBg: '#F4F6F8',
};

const dark = {
  bg: '#0C1420',
  fg: '#E8EBEF',
  card: '#111D2E',
  secondary: '#1A2A3D',
  muted: '#8BBFDE',
  accent: '#1A2A3D',
  border: '#1E3D59',
  sidebar:
    'linear-gradient(180deg, #111D2E, color-mix(in oklab, #1E3D59 15%, #111D2E))',
  sidebarBorder: '#1E3D59',
  orange: '#E88A0F',
  inputBg: '#1A2A3D',
};

const navItems = [
  { icon: Users, label: 'Contacts', active: true },
  { icon: Building2, label: 'Companies', active: false },
  { icon: Star, label: 'Favorites', active: false },
];

const MockPage: React.FC<{ theme: typeof light; label: string }> = ({
  theme,
  label,
}) => (
  <div
    className="flex-1 rounded-xl overflow-hidden"
    style={{ border: `1px solid ${theme.border}`, background: theme.bg }}
  >
    <div
      className="text-xs font-semibold uppercase tracking-wider text-center py-1.5"
      style={{ background: theme.orange, color: '#fff' }}
    >
      {label}
    </div>
    <div className="flex" style={{ height: 400 }}>
      {/* Sidebar */}
      <div
        className="w-44 flex flex-col"
        style={{
          background: theme.sidebar,
          borderRight: `1px solid ${theme.sidebarBorder}`,
        }}
      >
        <div
          className="flex items-center gap-1.5 px-3 py-3"
          style={{ borderBottom: `1px solid ${theme.sidebarBorder}` }}
        >
          <div
            className="w-5 h-5 rounded flex items-center justify-center"
            style={{ background: theme.orange }}
          >
            <span className="text-[8px] font-bold text-white">P</span>
          </div>
          <span className="text-xs font-medium" style={{ color: theme.fg }}>
            PersonalFLOW
          </span>
        </div>
        <div className="px-2 py-2 space-y-0.5 flex-1">
          {navItems.map((item) => (
            <div
              key={item.label}
              className="flex items-center gap-1.5 px-2 py-1.5 rounded text-xs"
              style={{
                background: item.active ? theme.accent : 'transparent',
                color: item.active ? theme.fg : theme.muted,
              }}
            >
              <item.icon size={12} />
              <span>{item.label}</span>
            </div>
          ))}
        </div>
        <div
          className="px-2 py-2"
          style={{ borderTop: `1px solid ${theme.sidebarBorder}` }}
        >
          <div
            className="flex items-center gap-1.5 px-2 py-1.5 rounded text-xs"
            style={{ color: theme.muted }}
          >
            <Settings size={12} /> <span>Settings</span>
          </div>
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 flex flex-col">
        {/* Toolbar */}
        <div
          className="flex items-center justify-between px-4 py-2"
          style={{ borderBottom: `1px solid ${theme.border}` }}
        >
          <h2 className="text-sm font-semibold" style={{ color: theme.fg }}>
            Contacts
          </h2>
          <div className="flex gap-2">
            <div
              className="flex items-center gap-1 px-2 py-1 rounded text-xs"
              style={{ background: theme.inputBg, color: theme.muted }}
            >
              <Search size={10} /> Search...
            </div>
            <button
              className="flex items-center gap-1 px-2 py-1 rounded text-xs text-white"
              style={{ background: theme.orange }}
            >
              <Plus size={10} /> Add
            </button>
          </div>
        </div>

        {/* Table */}
        <div className="flex-1 px-4 py-2">
          <table className="w-full text-xs">
            <thead>
              <tr style={{ borderBottom: `1px solid ${theme.border}` }}>
                <th
                  className="text-left py-2 font-medium"
                  style={{ color: theme.muted }}
                >
                  Name
                </th>
                <th
                  className="text-left py-2 font-medium"
                  style={{ color: theme.muted }}
                >
                  Company
                </th>
                <th
                  className="text-left py-2 font-medium"
                  style={{ color: theme.muted }}
                >
                  Email
                </th>
              </tr>
            </thead>
            <tbody>
              {[
                {
                  name: 'John Doe',
                  company: 'Acme Inc',
                  email: 'john@acme.com',
                },
                {
                  name: 'Jane Smith',
                  company: 'Tech Corp',
                  email: 'jane@tech.co',
                },
                {
                  name: 'Alex Chen',
                  company: 'StartupXYZ',
                  email: 'alex@xyz.io',
                },
              ].map((row) => (
                <tr
                  key={row.name}
                  style={{ borderBottom: `1px solid ${theme.border}` }}
                >
                  <td className="py-2 font-medium" style={{ color: theme.fg }}>
                    <span className="flex items-center gap-1">
                      {row.name}{' '}
                      <ChevronRight size={10} style={{ color: theme.muted }} />
                    </span>
                  </td>
                  <td className="py-2" style={{ color: theme.muted }}>
                    {row.company}
                  </td>
                  <td className="py-2" style={{ color: theme.muted }}>
                    {row.email}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Cards row */}
        <div
          className="flex gap-2 px-4 py-3"
          style={{ borderTop: `1px solid ${theme.border}` }}
        >
          <div
            className="flex-1 rounded-lg p-2"
            style={{
              background: theme.card,
              border: `1px solid ${theme.border}`,
            }}
          >
            <p
              className="text-[10px] font-medium"
              style={{ color: theme.muted }}
            >
              Total
            </p>
            <p className="text-lg font-bold" style={{ color: theme.fg }}>
              247
            </p>
          </div>
          <div
            className="flex-1 rounded-lg p-2"
            style={{
              background: theme.card,
              border: `1px solid ${theme.border}`,
            }}
          >
            <p
              className="text-[10px] font-medium"
              style={{ color: theme.muted }}
            >
              This Week
            </p>
            <p className="text-lg font-bold" style={{ color: theme.orange }}>
              12
            </p>
          </div>
          <div
            className="flex-1 rounded-lg p-2"
            style={{
              background: theme.card,
              border: `1px solid ${theme.border}`,
            }}
          >
            <p
              className="text-[10px] font-medium"
              style={{ color: theme.muted }}
            >
              Favorites
            </p>
            <p className="text-lg font-bold" style={{ color: theme.fg }}>
              34
            </p>
          </div>
        </div>
      </div>
    </div>
  </div>
);

export const ThemeComparison: React.FC = () => (
  <div className="p-8 max-w-6xl mx-auto space-y-8">
    <div className="space-y-2">
      <p
        className="text-sm font-semibold uppercase tracking-wider"
        style={{ color: '#FA9819' }}
      >
        Section 09
      </p>
      <h1 className="text-4xl font-bold" style={{ color: 'var(--foreground)' }}>
        Light vs Dark
      </h1>
      <p className="text-sm" style={{ color: 'var(--muted-foreground)' }}>
        Side-by-side comparison of a typical page layout showing the full token
        system in action.
      </p>
    </div>

    <div className="flex gap-6">
      <MockPage theme={light} label="Light Mode" />
      <MockPage theme={dark} label="Dark Mode" />
    </div>
  </div>
);
