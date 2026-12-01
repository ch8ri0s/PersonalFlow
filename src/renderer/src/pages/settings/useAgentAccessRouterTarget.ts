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
/** The location entry whose card was scrolled to (survives remounts). */
let scrolledLocationKey: string | null = null;

/**
 * How long to keep looking for the card: a notice can open a freshly created
 * window whose Settings page is still on its loading skeleton.
 */
const SCROLL_TIMEOUT_MS = 10_000;
const SCROLL_RETRY_MS = 100;

/**
 * Scrolls the AI Agent Access card into view once it exists, retrying until
 * {@link SCROLL_TIMEOUT_MS}. Returns a cancel function.
 */
function scrollToAgentAccess(onScrolled: () => void): () => void {
  let timer: number | undefined;
  let waited = 0;
  const attempt = (): void => {
    timer = undefined;
    const card = document.querySelector(
      `[data-testid="${AGENT_ACCESS_SECTION_TEST_ID}"]`
    );
    if (card) {
      card.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
      onScrolled();
      return;
    }
    if (waited >= SCROLL_TIMEOUT_MS) return;
    waited += SCROLL_RETRY_MS;
    timer = window.setTimeout(attempt, SCROLL_RETRY_MS);
  };
  attempt();
  return () => {
    if (timer !== undefined) window.clearTimeout(timer);
  };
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
  }, [location.key, location.state, setActiveTab, clearSearch]);

  // Keyed on the location only: a tab change (new callbacks) must not
  // restart it; unmount or a new location entry cancels a pending retry.
  useEffect(() => {
    if (!isAgentAccessRouterState(location.state)) return undefined;
    if (scrolledLocationKey === location.key) return undefined;
    const key = location.key;
    return scrollToAgentAccess(() => {
      scrolledLocationKey = key;
    });
  }, [location.key, location.state]);
}
