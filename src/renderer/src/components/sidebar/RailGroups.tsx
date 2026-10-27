// SPDX-License-Identifier: EUPL-1.2
/**
 * RailGroups — the Classic rail content: the three nav groups VIEWS,
 * SMART LISTS and LIBRARY (Story 87.3, AD-103). The sidebar frame owns the
 * brand, the footer (with Settings) and the width; this is only what the
 * `classic` registry entry renders, so a rail-content error replaces these
 * groups and nothing else.
 *
 * - Each group is a `<ul aria-labelledby>` its section label. On the rail the
 *   label collapses to a 1px `aria-hidden` divider (none above the first
 *   group) and the label text stays in the DOM as `sr-only`, so the group
 *   keeps its name in every state; both switch on the root's `data-state`.
 * - Items are router `<Link>`s, except Network: a `button` calling
 *   `switchToGraph()`, never `aria-current`.
 * - `aria-current` comes only from `activeNavRoute`; nothing here reads the
 *   pathname (AD-112).
 * - Duplicates carries the pending-groups badge once the count resolves,
 *   and the count joins its accessible name (Story 87.4).
 */
import React, { useId } from 'react';
import { useTranslation } from '../../hooks';
import { useDuplicateCount } from '../../hooks/domain/useDuplicateCount';
import { useUIStore } from '../../stores/uiStore';
import type { NavRailState } from '../../stores/uiStore';
import { buildNavItems, getNavSection } from './components';
import { isNavItemActive, navSegment } from './navShared';
import type { NavItem, NavSection } from './navShared';
import { RailNavItem } from './RailNavItem';
import { RailBadge } from './RailBadge';

const GROUPS: ReadonlyArray<{ section: NavSection; labelKey: string }> = [
  { section: 'views', labelKey: 'sectionViews' },
  { section: 'smartLists', labelKey: 'sectionSmartLists' },
  { section: 'library', labelKey: 'sectionLibrary' },
];

export interface RailGroupsProps {
  /** The shell's `activeNavRoute`: the one input for `aria-current`. */
  activeNavRoute: string | null;
  /** `selectNavRailState`: picks the badge form and the legacy test ids. */
  navRailState: NavRailState;
}

export const RailGroups: React.FC<RailGroupsProps> = ({
  activeNavRoute,
  navRailState,
}) => {
  const { tNavigation, tSidebar } = useTranslation();
  const { count, isLoading } = useDuplicateCount();
  const switchToGraph = useUIStore((state) => state.switchToGraph);
  const idPrefix = useId();
  const items = buildNavItems(tNavigation, {
    duplicates: isLoading ? undefined : count,
  });
  const isRail = navRailState === 'rail';

  const renderItem = (item: NavItem) => {
    // Network enters Graph mode: never the current page.
    const isActive =
      item.action === undefined && isNavItemActive(item.path, activeNavRoute);
    return (
      <li key={item.path}>
        <RailNavItem
          path={item.path}
          label={item.label}
          icon={item.icon}
          isActive={isActive}
          navRailState={navRailState}
          onSelect={item.action === 'switchToGraph' ? switchToGraph : undefined}
          badgeCount={item.badge}
          badge={
            <RailBadge
              count={item.badge}
              isRail={isRail}
              isActive={isActive}
              segment={navSegment(item.path)}
            />
          }
        />
      </li>
    );
  };

  return (
    <div className="flex flex-col" data-testid="sidebar-groups">
      {GROUPS.map(({ section, labelKey }, index) => {
        const labelId = `${idPrefix}-${section}`;
        return (
          <div
            key={section}
            className={index === 0 ? '' : 'pt-shell-section-gap'}
            data-testid={`sidebar-group-${section}`}
          >
            {/* On the rail the label's 16px slot holds the divider instead
                (an empty slot above VIEWS), so rows keep their position. */}
            <span
              aria-hidden="true"
              className="hidden h-4 items-center px-1 group-data-[state=rail]/sidebar:flex"
            >
              {index > 0 && (
                <span
                  data-testid={`sidebar-group-divider-${section}`}
                  className="h-px w-full bg-shell-sidebar-border"
                />
              )}
            </span>
            <span
              id={labelId}
              className="block h-4 px-3 font-shell text-shell-nav-section uppercase text-shell-nav-fg-muted group-data-[state=rail]/sidebar:sr-only"
            >
              {tSidebar(labelKey)}
            </span>
            <ul
              aria-labelledby={labelId}
              className="flex flex-col gap-shell-nav-item-gap"
            >
              {getNavSection(items, section).map(renderItem)}
            </ul>
          </div>
        );
      })}
    </div>
  );
};

export default RailGroups;
