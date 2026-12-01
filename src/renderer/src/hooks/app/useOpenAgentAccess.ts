// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.9 — a pending host's first-call notice. Main shows the window and
 * sends `app:open-agent-access`; this routes to Settings with router state
 * the Settings page reads once mounted, which opens Integrations → AI Agent
 * Access, where the host can be approved.
 *
 * Mounted once at the application root, beside `useOpenAgentActivity`, so it
 * works from any route and in Graph mode (`navigateClassic` leaves it).
 */
import { useCallback } from 'react';
import { appEvents } from '../../ipc/clients';
import { useIPCEvent } from '../../ipc/hooks/useIPCEvent';
import { useUIStore } from '../../stores/uiStore';
import { agentAccessRouterState } from '../../pages/settings/agentAccessNavigation';
import { OPEN_AGENT_ACCESS_EVENT } from '../../../../shared/ipcChannelAllowlist';

const SETTINGS_PATH = '/settings';

export function useOpenAgentAccess(): void {
  const navigateClassic = useUIStore((state) => state.navigateClassic);
  const open = useCallback(
    () => navigateClassic(SETTINGS_PATH, agentAccessRouterState()),
    [navigateClassic]
  );
  useIPCEvent(appEvents, OPEN_AGENT_ACCESS_EVENT, open);
}
