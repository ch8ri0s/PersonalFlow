// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.9 — a navigation to Settings whose router state asks for AI Agent
 * Access (a pending host's first-call notice) is applied once the page is
 * mounted, once per location entry: any active search is cleared (its
 * effect would switch straight back to a matching tab), the Integrations tab
 * is opened through the analytics-tracked handler, and the AI Agent Access
 * card is scrolled into view once it has rendered.
 */
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import {
  AGENT_ACCESS_SECTION_TEST_ID,
  AGENT_ACCESS_TAB,
  isAgentAccessRouterState,
} from './agentAccessNavigation';

/** The location entry whose request was applied (survives remounts). */
let appliedLocationKey: string | null = null;

/** How long to wait for the card to render before giving up. */
const SCROLL_ATTEMPTS = 20;
const SCROLL_RETRY_MS = 50;

function scrollToAgentAccess(attempt = 0): void {
  const card = document.querySelector(
    `[data-testid="${AGENT_ACCESS_SECTION_TEST_ID}"]`
  );
  if (card) {
    card.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    return;
  }
  if (attempt + 1 < SCROLL_ATTEMPTS) {
    window.setTimeout(() => scrollToAgentAccess(attempt + 1), SCROLL_RETRY_MS);
  }
}

export function useAgentAccessRouterTarget(options: {
  setActiveTab: (tab: string) => void;
  clearSearch: () => void;
}): void {
  const { setActiveTab, clearSearch } = options;
  const location = useLocation();

  useEffect(() => {
    if (!isAgentAccessRouterState(location.state)) return;
    if (appliedLocationKey === location.key) return;
    appliedLocationKey = location.key;
    clearSearch();
    setActiveTab(AGENT_ACCESS_TAB);
    scrollToAgentAccess();
  }, [location.key, location.state, setActiveTab, clearSearch]);
}
