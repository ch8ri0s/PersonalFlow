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
  activeNavRoute,
  onCollapse,
  contextVariant = 'default',
  'data-testid': dataTestId,
}) => {
  // One density (36px rows, Story 87.1): the `sidebar--spacious` token is gone;
  // styles/layout.css, which held its rules, is not imported anywhere.
  const className = `sidebar sidebar--${contextVariant}`;

  if (collapsed)
    return (
      <div
        data-testid={
          dataTestId ? `${dataTestId}-collapsed` : 'sidebar-collapsed'
        }
        className={className}
      >
        <CollapsedSidebar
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
