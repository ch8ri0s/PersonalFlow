// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { CollapsedSidebar } from './Collapsed';
import { ExpandedSidebar } from './Expanded';
import { SidebarProps } from '../../types';
import type { NavRailState } from '../../stores/uiStore';

export const Sidebar: React.FC<
  SidebarProps & {
    contextVariant?:
      'default' | 'companies' | 'contacts' | 'settings' | 'network';
    'data-testid'?: string;
    /**
     * The `selectNavRailState` result, exposed verbatim as the root's
     * `data-state` (Story 87.2). Never derived from `collapsed`.
     */
    navRailState: NavRailState;
  }
> = ({
  collapsed,
  navRailState,
  activeNavRoute,
  onCollapse,
  contextVariant = 'default',
  'data-testid': dataTestId,
}) => {
  // One density (36px rows, Story 87.1): the `sidebar--spacious` token is gone;
  // styles/layout.css, which held its rules, is not imported anywhere.
  const className = `sidebar sidebar--${contextVariant}`;
  // Story 87.2: one stable root id; state lives in `data-state`.
  const rootTestId = dataTestId || 'sidebar';

  if (collapsed)
    return (
      <div
        data-testid={rootTestId}
        data-state={navRailState}
        className={className}
      >
        {/* legacy test id — remove in Epic 88 */}
        <span hidden inert data-testid={`${rootTestId}-collapsed`} />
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
      data-testid={rootTestId}
      data-state={navRailState}
      className={className}
    >
      {/* legacy test id — remove in Epic 88 */}
      <span hidden inert data-testid={`${rootTestId}-expanded`} />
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
