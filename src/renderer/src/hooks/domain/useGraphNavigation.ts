// SPDX-License-Identifier: EUPL-1.2
/**
 * useGraphNavigation Hook
 *
 * Handles navigation from the knowledge graph to entity detail pages.
 * Supports different entity types with appropriate routing.
 *
 * Features:
 * - Double-click to navigate to entity details
 * - Entity type-aware routing
 * - Navigation history tracking
 */

import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUIStore } from '../../stores/uiStore';
import { logger } from '../../utils/logger';

/**
 * Entity type to route mapping.
 *
 * Only types with a real classic detail page belong here — AppRoutes has no
 * /tags, /meetings, or /notes routes, so mapping those types would land on
 * NotFound. Non-mapped types are not navigable: double-clicking them keeps
 * the user in the graph (where the node detail overlay covers them).
 */
const ENTITY_ROUTES: Record<string, (id: string) => string> = {
  Contact: (id) => `/contacts/${id}`,
  Company: (id) => `/companies/${id}`,
  Email: (id) => `/contacts/${id}`, // Email navigates to parent contact
  Phone: (id) => `/contacts/${id}`, // Phone navigates to parent contact
};

/**
 * useGraphNavigation Hook
 *
 * @returns Navigation handlers
 */
export function useGraphNavigation() {
  const navigate = useNavigate();
  const switchToClassic = useUIStore((state) => state.switchToClassic);

  /**
   * Navigate to an entity's classic detail page.
   *
   * Returns true when navigation happened, false for types without a
   * classic page (Tag, Meeting, Note, …).
   */
  const navigateToEntity = useCallback(
    (entityId: string, entityType: string): boolean => {
      const getRoute = ENTITY_ROUTES[entityType];

      if (!getRoute) {
        logger.debug(
          `No classic detail page for entity type: ${entityType} — staying in graph`
        );
        return false;
      }

      // Graph mode ignores the route (the shell's content slot renders the
      // graph while viewMode === 'graph'), so a bare navigate() would
      // change the URL without changing what's on screen. Switch to classic
      // first — same pattern as the node detail overlay's "Open in Classic".
      switchToClassic();
      navigate(getRoute(entityId));
      return true;
    },
    [navigate, switchToClassic]
  );

  /**
   * Navigate to related entities (e.g., from context menu)
   */
  const navigateToRelated = useCallback(
    (entityId: string, relationType: string) => {
      // This could be enhanced to show a filtered graph view
      navigate(`/network?entity=${entityId}&relation=${relationType}`);
    },
    [navigate]
  );

  /**
   * Navigate to filtered graph view
   */
  const navigateToFilteredGraph = useCallback(
    (filters: {
      entityId?: string;
      relationType?: string;
      tag?: string;
      company?: string;
      jobTitle?: string;
    }) => {
      const params = new URLSearchParams();

      if (filters.entityId) params.set('entity', filters.entityId);
      if (filters.relationType) params.set('relation', filters.relationType);
      if (filters.tag) params.set('tag', filters.tag);
      if (filters.company) params.set('company', filters.company);
      if (filters.jobTitle) params.set('jobTitle', filters.jobTitle);

      navigate(`/network?${params.toString()}`);
    },
    [navigate]
  );

  /**
   * Go back to previous view
   */
  const goBack = useCallback(() => {
    navigate(-1);
  }, [navigate]);

  return {
    navigateToEntity,
    navigateToRelated,
    navigateToFilteredGraph,
    goBack,
  };
}

/**
 * Get entity route for a given entity type and ID
 */
export function getEntityRoute(entityType: string, entityId: string): string {
  const getRoute = ENTITY_ROUTES[entityType];
  return getRoute ? getRoute(entityId) : `/entities/${entityId}`;
}

/**
 * Check if entity type is navigable
 */
export function isNavigableEntity(entityType: string): boolean {
  return entityType in ENTITY_ROUTES;
}
