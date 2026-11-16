// SPDX-License-Identifier: EUPL-1.2
/**
 * useShellContext — the shell's page context (Story 86.4, AD-112, FR6).
 *
 * One answer to "where is the user", read by the AI chat panel (its page and
 * target entity) and by the sidebar nav (`aria-current`):
 *
 * - `currentPage` — the AI panel's page id: `graph` in Graph mode, otherwise
 *   `contact-detail`, `companies` or `dashboard` from the pathname.
 * - `selectedEntityId` — the entity the user is looking at: in Graph mode the
 *   selected node while its detail is open (a mode round trip closes the
 *   detail but keeps `selectedNodeId`, so the id alone can be stale); in
 *   Classic the contact on a contact-detail path; else `null`.
 * - `activeNavRoute` — the nav route of the Classic pathname (`/contacts/42` →
 *   `/contacts`; `/` → `/dashboard`, Story 87.3), `null` in Graph mode.
 *
 * Graph mode derives nothing from the pathname: the URL keeps the last Classic
 * location while the graph is shown, so it says nothing about the graph.
 */
import { useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { useUIStore, selectViewMode } from '../../stores/uiStore';
import type { ViewMode } from '../../stores/uiStore';
import {
  getContactDetailId,
  getNavRoute,
  isCompaniesPage,
  isContactDetailPage,
} from '../../utils/routeMetadata';

export type ShellPage = 'graph' | 'contact-detail' | 'companies' | 'dashboard';

export interface ShellContext {
  currentPage: ShellPage;
  selectedEntityId: string | null;
  activeNavRoute: string | null;
}

export interface ShellContextInput {
  viewMode: ViewMode;
  pathname: string;
  selectedNodeId: string | null;
  /** Whether the graph's node detail is open — the node is visibly selected. */
  nodeDetailOpen: boolean;
}

/** The AI chat panel's page id for a Classic pathname. */
function getClassicPage(pathname: string): ShellPage {
  if (isContactDetailPage(pathname)) return 'contact-detail';
  if (isCompaniesPage(pathname)) return 'companies';
  return 'dashboard';
}

/** The page context for a view mode, pathname and selected graph node. */
export function getShellContext({
  viewMode,
  pathname,
  selectedNodeId,
  nodeDetailOpen,
}: ShellContextInput): ShellContext {
  if (viewMode === 'graph') {
    return {
      currentPage: 'graph',
      selectedEntityId: nodeDetailOpen ? (selectedNodeId ?? null) : null,
      activeNavRoute: null,
    };
  }
  return {
    currentPage: getClassicPage(pathname),
    selectedEntityId: getContactDetailId(pathname) ?? null,
    activeNavRoute: getNavRoute(pathname),
  };
}

export function useShellContext(): ShellContext {
  const { pathname } = useLocation();
  const viewMode = useUIStore(selectViewMode);
  const selectedNodeId = useUIStore((state) => state.graphMode.selectedNodeId);
  const nodeDetailOpen = useUIStore((state) => state.graphMode.nodeDetailOpen);

  return useMemo(
    () =>
      getShellContext({ viewMode, pathname, selectedNodeId, nodeDetailOpen }),
    [viewMode, pathname, selectedNodeId, nodeDetailOpen]
  );
}

export default useShellContext;
