// SPDX-License-Identifier: EUPL-1.2
/**
 * useGraphNavigation Hook
 *
 * Opens an entity's Classic detail page from the knowledge graph (a node
 * double-click), through `navigateClassic` — the one way to a shell route,
 * which leaves Graph mode and lands the URL (Story 86.9, AD-116). On Classic
 * `/network` it just navigates.
 *
 * Email and Phone open their OWNING contact, resolved through the graph's
 * `has_email` / `has_phone` edge (DW-244) — never `/contacts/<emailId>`. An
 * identifier with no owner in the graph is not navigable.
 */

import { useCallback } from 'react';
import { useUIStore } from '../../stores/uiStore';
import { logger } from '../../utils/logger';
import {
  isOwnedIdentifierType,
  resolveOwnerContactId,
  type OwnerLookupGraph,
} from './graphOwnerContact';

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
};

/**
 * useGraphNavigation Hook
 *
 * @param graph The graph on screen — resolves an Email/Phone node's owner.
 * @returns `navigateToEntity`, the graph's one navigation handler, and
 *   `isOrphanIdentifier`, which says when it would do nothing for an
 *   Email/Phone
 */
export function useGraphNavigation(graph?: OwnerLookupGraph | null) {
  const navigateClassic = useUIStore((state) => state.navigateClassic);

  /**
   * Open an entity's classic detail page.
   *
   * Returns true when the navigation was requested (`navigateClassic` lands
   * it), false for types without a classic page (Tag, Meeting, Note, …) and
   * for an Email/Phone with no owning contact in the graph.
   */
  const navigateToEntity = useCallback(
    (entityId: string, entityType: string): boolean => {
      if (isOwnedIdentifierType(entityType)) {
        const ownerId = graph ? resolveOwnerContactId(graph, entityId) : null;
        if (ownerId === null) {
          logger.debug(
            `No owning contact for ${entityType} node — staying in graph`
          );
          return false;
        }
        navigateClassic(`/contacts/${ownerId}`);
        return true;
      }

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
    [navigateClassic, graph]
  );

  /**
   * Is this an Email/Phone with no owning contact in the graph? Navigation
   * would do nothing, so surfaces hide their navigate action for it.
   */
  const isOrphanIdentifier = useCallback(
    (entityId: string, entityType: string): boolean =>
      isOwnedIdentifierType(entityType) &&
      (!graph || resolveOwnerContactId(graph, entityId) === null),
    [graph]
  );

  /**
   * A menu's navigate action for this node, or `undefined` when navigation
   * would do nothing (no id — a label is never an entity id — or an orphan
   * Email/Phone), so the menu can omit the item. `onDone` runs after it.
   */
  const navigateActionFor = useCallback(
    (
      entityId: string | undefined,
      entityType: string,
      onDone?: () => void
    ): (() => void) | undefined => {
      if (!entityId || isOrphanIdentifier(entityId, entityType)) {
        return undefined;
      }
      return () => {
        navigateToEntity(entityId, entityType);
        onDone?.();
      };
    },
    [isOrphanIdentifier, navigateToEntity]
  );

  return { navigateToEntity, isOrphanIdentifier, navigateActionFor };
}
