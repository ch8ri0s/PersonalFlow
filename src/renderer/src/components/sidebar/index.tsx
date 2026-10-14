// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { CollapsedSidebar } from './Collapsed';
import { ExpandedSidebar } from './Expanded';
import { SidebarProps } from '../../types';

export const Sidebar: React.FC<
  SidebarProps & {
    contextVariant?:
      | 'default'
      | 'companies'
      | 'contacts'
      | 'settings'
      | 'network';
    'data-testid'?: string;
  }
> = ({
  collapsed,
  currentPath,
  activeNavRoute,
  onCollapse,
  contextVariant = 'default',
  'data-testid': dataTestId,
}) => {
  // Density was removed in Story 86.1: the sidebar always renders the
  // `spacious` look users got at the default window width.
  const className = `sidebar sidebar--${contextVariant} sidebar--spacious`;

  if (collapsed)
    return (
      <div
        data-testid={
          dataTestId ? `${dataTestId}-collapsed` : 'sidebar-collapsed'
        }
        className={className}
      >
        <CollapsedSidebar
          currentPath={currentPath}
          activeNavRoute={activeNavRoute}
          collapsed={collapsed}
          onCollapse={onCollapse}
          data-testid={
            dataTestId
              ? `${dataTestId}-collapsed-content`
              : 'sidebar-collapsed-content'
          }
        />
      </div>
    ) as any;
  return (
    <div
      data-testid={dataTestId ? `${dataTestId}-expanded` : 'sidebar-expanded'}
      className={className}
    >
      <ExpandedSidebar
        currentPath={currentPath}
        activeNavRoute={activeNavRoute}
        collapsed={collapsed}
        onCollapse={onCollapse}
        data-testid={
          dataTestId
            ? `${dataTestId}-expanded-content`
            : 'sidebar-expanded-content'
        }
      />
    </div>
  ) as any;
};

export { GraphSidebar } from './GraphSidebar';

export default Sidebar;
