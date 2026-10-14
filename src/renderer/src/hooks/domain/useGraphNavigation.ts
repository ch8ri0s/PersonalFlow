// SPDX-License-Identifier: EUPL-1.2
/**
 * useGraphNavigation Hook
 *
 * Opens an entity's Classic detail page from the knowledge graph (a node
 * double-click), through `navigateClassic` — the one way to a shell route,
 * which leaves Graph mode and lands the URL (Story 86.9, AD-116). On Classic
 * `/network` it just navigates.
 */

import { useCallback } from 'react';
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
 * @returns `navigateToEntity`, the graph's one navigation handler
 */
export function useGraphNavigation() {
  const navigateClassic = useUIStore((state) => state.navigateClassic);

  /**
   * Open an entity's classic detail page.
   *
   * Returns true when the navigation was requested (`navigateClassic` lands
   * it), false for types without a classic page (Tag, Meeting, Note, …).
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

      navigateClassic(getRoute(entityId));
      return true;
    },
    [navigateClassic]
  );

  return { navigateToEntity };
}
