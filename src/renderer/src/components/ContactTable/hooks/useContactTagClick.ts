// SPDX-License-Identifier: EUPL-1.2
/**
 * Tag click in the contact table: open the graph in tag-linked mode, centred
 * on the clicked tag's entity when it resolves to a valid id.
 */

import { useCallback } from 'react';
import { logger } from '../../../utils/logger';
import { useTranslation, useToast } from '../../../hooks';
import { useUIStore } from '../../../stores/uiStore';
import { TagService } from '../../../services/domain/TagService';

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function useContactTagClick(): (tagName: string) => Promise<void> {
  const { tContacts } = useTranslation();
  const toast = useToast();
  const switchToGraph = useUIStore((state) => state.switchToGraph);
  const setGraphViewMode = useUIStore((state) => state.setGraphViewMode);
  const setGraphCenterEntity = useUIStore(
    (state) => state.setGraphCenterEntity
  );

  return useCallback(
    async (tagName: string) => {
      const openTagGraph = (centerId: string | null) => {
        setGraphCenterEntity(centerId);
        setGraphViewMode('tagLinked');
        switchToGraph();
      };

      try {
        const result = await TagService.search(tagName);
        const tagEntity = result.success
          ? result.data?.find(
              (t) => t.name?.toLowerCase() === tagName.toLowerCase()
            )
          : undefined;

        // Only center on tag entity if it has a valid UUID
        const validId =
          tagEntity?.id && UUID_RE.test(tagEntity.id) ? tagEntity.id : null;

        // Tell the user when the graph could not be centred. Opening an
        // uncentred graph silently is indistinguishable from the feature
        // working badly, which is how this stayed broken (#743).
        if (!validId) {
          logger.warn('Tag click could not resolve a tag entity to centre on', {
            tagName,
            searchSucceeded: result.success,
          });
          toast.warning(tContacts('tagCenterUnavailable'));
        }

        openTagGraph(validId);
      } catch (error) {
        logger.error('Tag click failed to resolve tag entity', {
          tagName,
          error,
        });
        toast.warning(tContacts('tagCenterUnavailable'));
        openTagGraph(null);
      }
    },
    [switchToGraph, setGraphViewMode, setGraphCenterEntity, toast, tContacts]
  );
}
