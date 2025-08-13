import React from 'react';
import { CollapsedSidebar } from './Collapsed';
import { ExpandedSidebar } from './Expanded';
import { SidebarProps } from '../../types';
import './sidebar.css';

export const Sidebar: React.FC<
  SidebarProps & {
    contextVariant?: 'default' | 'companies' | 'contacts' | 'settings' | 'network';
    density?: 'compact' | 'spacious';
  }
> = ({ collapsed, currentPath, onCollapse, contextVariant = 'default', density = 'compact' }) => {
  const className = `sidebar sidebar--${contextVariant} sidebar--${density}`;
  if (collapsed) return (
    <div className={className}>
      <CollapsedSidebar currentPath={currentPath} collapsed={collapsed} onCollapse={onCollapse} />
    </div>
  ) as any;
  return (
    <div className={className}>
      <ExpandedSidebar currentPath={currentPath} collapsed={collapsed} onCollapse={onCollapse} />
    </div>
  ) as any;
};

export default Sidebar;


