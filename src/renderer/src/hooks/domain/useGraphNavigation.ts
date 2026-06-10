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

import React, { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Node } from '@xyflow/react';
import type { EntityNodeData } from './useGraphLayout';
import { logger } from '../../utils/logger';

/**
 * Entity type to route mapping
 */
const ENTITY_ROUTES: Record<string, (id: string) => string> = {
  Contact: (id) => `/contacts/${id}`,
  Company: (id) => `/companies/${id}`,
  Meeting: (id) => `/meetings/${id}`,
  Note: (id) => `/notes/${id}`,
  Tag: (id) => `/tags/${id}`,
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

  /**
   * Navigate to entity detail page
   */
  const navigateToEntity = useCallback(
    (entityId: string, entityType: string) => {
      const getRoute = ENTITY_ROUTES[entityType];

      if (getRoute) {
        navigate(getRoute(entityId));
      } else {
        // Fallback for unknown entity types
        logger.warn(`No route defined for entity type: ${entityType}`);
        navigate(`/entities/${entityId}`);
      }
    },
    [navigate]
  );

  /**
   * Handle double-click on node to navigate
   */
  const handleNodeDoubleClick = useCallback(
    (event: React.MouseEvent, node: Node) => {
      event.stopPropagation();

      const data = node.data as unknown as EntityNodeData;
      const entityId = data.entityId || node.id;
      const entityType = data.entityType;

      navigateToEntity(entityId, entityType);
    },
    [navigateToEntity]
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
    handleNodeDoubleClick,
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
