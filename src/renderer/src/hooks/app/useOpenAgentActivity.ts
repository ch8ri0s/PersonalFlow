// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 70.6 — the tray's Agent Activity entry. Main shows the window and
 * sends `app:open-agent-activity`; this routes to Settings with router state
 * the Settings page reads once mounted, which opens the Agent Activity tab
 * (Story 71.6; Privacy keeps the raw Audit Log).
 *
 * Mounted once at the application root, so it works from any route and in
 * Graph mode (`navigateClassic` leaves it).
 */
import { useCallback } from 'react';
import { appEvents } from '../../ipc/clients';
import { useIPCEvent } from '../../ipc/hooks/useIPCEvent';
import { useUIStore } from '../../stores/uiStore';
import { agentActivityRouterState } from '../../pages/settings/settingsNavigation';
import { OPEN_AGENT_ACTIVITY_EVENT } from '../../../../shared/ipcChannelAllowlist';

export const SETTINGS_PATH = '/settings';

export function useOpenAgentActivity(): void {
  const navigateClassic = useUIStore((state) => state.navigateClassic);
  const open = useCallback(
    () => navigateClassic(SETTINGS_PATH, agentActivityRouterState()),
    [navigateClassic]
  );
  useIPCEvent(appEvents, OPEN_AGENT_ACTIVITY_EVENT, open);
}
