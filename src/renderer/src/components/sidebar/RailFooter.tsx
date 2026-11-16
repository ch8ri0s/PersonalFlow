// SPDX-License-Identifier: EUPL-1.2
/**
 * RailFooter — the sidebar footer, the same in Classic and Graph mode
 * (Stories 87.3, 87.10), until Epic 88 replaces its activity card and
 * offline cue:
 *
 * - labels visible: the `ActivitySection` card (import progress and its
 *   Cancel / Retry / Dismiss / View actions);
 * - on the rail: a dot while activities run;
 * - `OfflineIndicator` (`compact`, icon only, on the rail);
 * - Settings: a `button` calling `navigateClassic('/settings')` (AD-116),
 *   current — like any item — only when `activeNavRoute` is `/settings`
 *   (never in Graph mode, where `activeNavRoute` is `null`). In Graph mode it
 *   carries no `data-rail-item` (it is the next Tab stop after the view-mode
 *   radiogroup, not part of a roving set) and has the legacy
 *   `graph-sidebar-settings` id as a hidden inert first child (one release).
 *
 * `useActivityCenter` is called once, here, and its data passed down, so no
 * completion toast is emitted twice.
 */
import React, { useCallback } from 'react';
import { Activity, Settings } from 'lucide-react';
import { useTranslation } from '../../hooks';
import { useActivityCenter } from '../../hooks/activity/useActivityCenter';
import { useShellContext } from '../../hooks/ui/useShellContext';
import { useUIStore } from '../../stores/uiStore';
import type { NavRailState } from '../../stores/uiStore';
import { OfflineIndicator } from '../OfflineIndicator';
import { ActivitySection } from '../activity/ActivitySection';
import { RailNavItem } from './RailNavItem';
import { isNavItemActive } from './navShared';

const SETTINGS_PATH = '/settings';

/** The rail's running-activity cue: the activity glyph with a dot. */
const RailActivityDot: React.FC<{ label: string }> = ({ label }) => (
  <div
    role="img"
    aria-label={label}
    data-testid="sidebar-activity-dot"
    className="relative flex h-shell-nav-item-height w-shell-rail-item items-center justify-center text-shell-nav-fg-muted"
  >
    <Activity size={16} aria-hidden="true" />
    <span
      aria-hidden="true"
      className="absolute right-2 top-1.5 size-2 rounded-shell-full bg-shell-status-progress"
    />
  </div>
);

interface RailFooterProps {
  navRailState: NavRailState;
  /** Graph mode: Settings leaves the roving set and gets its Graph alias. */
  isGraphMode?: boolean;
}

export const RailFooter: React.FC<RailFooterProps> = ({
  navRailState,
  isGraphMode = false,
}) => {
  const { t, tNavigation } = useTranslation();
  const { activeNavRoute } = useShellContext();
  const {
    activities,
    activeCount,
    cancelActivity,
    retryActivity,
    dismissActivity,
    getStageTimestamps,
  } = useActivityCenter();
  // Story 86.9 (AD-116): activity cards and Settings reach their page through
  // the one way to a shell route.
  const navigateClassic = useUIStore((state) => state.navigateClassic);
  const openSettings = useCallback(
    () => navigateClassic(SETTINGS_PATH),
    [navigateClassic]
  );
  const isRail = navRailState === 'rail';

  return (
    <div
      data-testid="sidebar-footer"
      className="flex shrink-0 flex-col gap-shell-nav-item-gap border-t border-shell-sidebar-border px-shell-rail-padding-x py-2"
    >
      {isRail ? (
        activeCount > 0 && (
          <RailActivityDot
            label={t('activity.activeWorkflows', { count: activeCount })}
          />
        )
      ) : (
        <ActivitySection
          activities={activities}
          activeCount={activeCount}
          onCancel={cancelActivity}
          onRetry={retryActivity}
          onDismiss={dismissActivity}
          onNavigate={navigateClassic}
          getStageTimestamps={getStageTimestamps}
        />
      )}
      {/* On the rail only the WifiOff glyph shows; the text stays for AT. */}
      <OfflineIndicator compact={isRail} />
      <RailNavItem
        path={SETTINGS_PATH}
        label={tNavigation('settings')}
        icon={<Settings size={16} />}
        isActive={isNavItemActive(SETTINGS_PATH, activeNavRoute)}
        navRailState={navRailState}
        onSelect={openSettings}
        railItem={!isGraphMode}
        leadingAlias={
          isGraphMode ? (
            // legacy test id — remove in Epic 88
            <span hidden inert data-testid="graph-sidebar-settings" />
          ) : undefined
        }
      />
    </div>
  );
};

export default RailFooter;
