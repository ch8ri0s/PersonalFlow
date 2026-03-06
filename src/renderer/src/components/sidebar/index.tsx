// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { CollapsedSidebar } from './Collapsed';
import { ExpandedSidebar } from './Expanded';
import { SidebarProps } from '../../types';
import { useDarkModeShadow, SIDEBAR_SHADOW_DARK } from './components';

function useSidebarShadow(): React.CSSProperties {
  const shadow = useDarkModeShadow();
  const isDark = shadow === SIDEBAR_SHADOW_DARK;
  return React.useMemo(
    () => ({
      boxShadow: shadow,
      background: isDark ? '#17304A' : '#FFFFFF',
    }),
    [shadow, isDark]
  );
}

export const Sidebar: React.FC<
  SidebarProps & {
    contextVariant?:
      | 'default'
      | 'companies'
      | 'contacts'
      | 'settings'
      | 'network';
    density?: 'compact' | 'spacious';
    'data-testid'?: string;
  }
> = ({
  collapsed,
  currentPath,
  onCollapse,
  contextVariant = 'default',
  density = 'compact',
  'data-testid': dataTestId,
}) => {
  const className = `sidebar sidebar--${contextVariant} sidebar--${density}`;
  const sidebarStyle = useSidebarShadow();

  if (collapsed)
    return (
      <div
        data-testid={
          dataTestId ? `${dataTestId}-collapsed` : 'sidebar-collapsed'
        }
        className={className}
        style={sidebarStyle}
      >
        <CollapsedSidebar
          currentPath={currentPath}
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
      style={sidebarStyle}
    >
      <ExpandedSidebar
        currentPath={currentPath}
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
