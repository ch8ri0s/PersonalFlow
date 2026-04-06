import React from 'react';
import { colors, fonts, radius } from '../tokens/brand';

interface AppShellProps {
  children: React.ReactNode;
  activePage?: string;
  opacity?: number;
}

const navItems = [
  { id: 'dashboard', label: 'Dashboard', icon: '⊞' },
  { id: 'contacts', label: 'Contacts', icon: '◎' },
  { id: 'companies', label: 'Companies', icon: '▣' },
  { id: 'network', label: 'Network', icon: '⬡' },
  { id: 'suggestions', label: 'Suggestions', icon: '✦' },
];

export const AppShell: React.FC<AppShellProps> = ({
  children,
  activePage = 'contacts',
  opacity = 1,
}) => {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        background: colors.background,
        fontFamily: fonts.sans,
        display: 'flex',
        flexDirection: 'column',
        opacity,
        overflow: 'hidden',
      }}
    >
      {/* TopBar */}
      <div
        style={{
          height: 48,
          background: colors.background,
          borderBottom: `1px solid ${colors.border}`,
          display: 'flex',
          alignItems: 'center',
          paddingInline: 16,
          gap: 12,
          flexShrink: 0,
        }}
      >
        {/* Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div
            style={{
              width: 24,
              height: 24,
              background: colors.primary,
              borderRadius: radius.sm,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <span style={{ color: '#fff', fontSize: 12, fontWeight: 700 }}>
              P
            </span>
          </div>
          <span
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: colors.primary,
              letterSpacing: '-0.01em',
            }}
          >
            Personal<strong>FLOW</strong>
          </span>
        </div>

        <div style={{ flex: 1 }} />

        {/* Search bar */}
        <div
          style={{
            height: 30,
            width: 200,
            background: colors.surfaceSubtle,
            border: `1px solid ${colors.border}`,
            borderRadius: radius.md,
            display: 'flex',
            alignItems: 'center',
            paddingInline: 10,
            gap: 6,
          }}
        >
          <span style={{ fontSize: 11, color: colors.muted }}>⌘</span>
          <span style={{ fontSize: 12, color: colors.muted }}>Search...</span>
        </div>
      </div>

      {/* Body */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        {/* Sidebar */}
        <div
          style={{
            width: 200,
            background: colors.surface,
            borderRight: `1px solid ${colors.border}`,
            display: 'flex',
            flexDirection: 'column',
            paddingTop: 12,
            gap: 2,
            flexShrink: 0,
          }}
        >
          {navItems.map((item) => {
            const isActive = item.id === activePage;
            return (
              <div
                key={item.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  paddingInline: 12,
                  paddingBlock: 7,
                  marginInline: 6,
                  borderRadius: radius.md,
                  background: isActive ? colors.accent : 'transparent',
                  cursor: 'default',
                }}
              >
                <span
                  style={{
                    fontSize: 14,
                    color: isActive ? colors.primary : colors.muted,
                  }}
                >
                  {item.icon}
                </span>
                <span
                  style={{
                    fontSize: 13,
                    fontWeight: isActive ? 600 : 400,
                    color: isActive ? colors.primary : colors.muted,
                  }}
                >
                  {item.label}
                </span>
              </div>
            );
          })}
        </div>

        {/* Content */}
        <div style={{ flex: 1, overflow: 'hidden', position: 'relative' }}>
          {children}
        </div>
      </div>
    </div>
  );
};
