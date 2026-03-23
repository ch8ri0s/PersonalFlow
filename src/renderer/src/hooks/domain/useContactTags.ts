// SPDX-License-Identifier: EUPL-1.2
/**
 * useContactTags Hook (Feature: 006-contact-details-page)
 *
 * Manages contact tags with CRUD operations:
 * - Fetch available tags across all contacts
 * - Add tags to a contact
 * - Remove tags from a contact
 * - Set (replace) all tags on a contact
 *
 * Uses native React state management pattern (matching project conventions).
 */
import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../app/useToast';
import { logger } from '../../utils/logger';

/**
 * Tags response from IPC
 */
interface TagsResponse {
  success: boolean;
  data?: {
    tags: string[];
    total?: number;
    contactId?: string;
  };
  error?: string;
}

/**
 * Tag operation type
 */
type TagOperation = 'set' | 'add' | 'remove';

/**
 * Hook options for useContactTags
 */
interface UseContactTagsOptions {
  /** Enable available tags query (default: true) */
  enabled?: boolean;
}

/**
 * Hook return type
 */
interface UseContactTagsResult {
  /** Available tags across all contacts */
  availableTags: string[];
  /** Total count of unique tags */
  totalTags: number;
  /** Loading available tags */
  isLoadingTags: boolean;
  /** Error loading tags */
  error: Error | null;
  /** Refetch available tags */
  refetchTags: () => void;
  /** Search for tags */
  searchTags: (search: string) => Promise<string[]>;
  /** Add tags to a contact */
  addTags: (contactId: string, tags: string[]) => Promise<void>;
  /** Remove tags from a contact */
  removeTags: (contactId: string, tags: string[]) => Promise<void>;
  /** Set (replace) all tags on a contact */
  setTags: (contactId: string, tags: string[]) => Promise<void>;
  /** Tag operation in progress */
  isUpdating: boolean;
}

/**
 * Query keys for tags (for external cache invalidation)
 */
export const contactTagsKeys = {
  all: ['contact-tags'] as const,
  available: (search?: string) =>
    search
      ? ([...contactTagsKeys.all, 'available', search] as const)
      : ([...contactTagsKeys.all, 'available'] as const),
};

/**
 * useContactTags - Manage tags for contacts
 *
 * @param options - Hook options
 * @returns Tags data and operations
 *
 * @example
 * ```tsx
 * const { availableTags, addTags, removeTags, isUpdating } = useContactTags();
 *
 * const handleAddTag = async (tag: string) => {
 *   await addTags(contactId, [tag]);
 * };
 * ```
 */
export function useContactTags(
  options: UseContactTagsOptions = {}
): UseContactTagsResult {
  const { t } = useTranslation();
  const toast = useToast();
  const { enabled = true } = options;

  // State
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [totalTags, setTotalTags] = useState(0);
  const [isLoadingTags, setIsLoadingTags] = useState(false);
  const [isUpdating, setIsUpdating] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  /**
   * Fetch available tags
   */
  const loadAvailableTags = useCallback(async () => {
    if (!enabled) {
      return;
    }

    setIsLoadingTags(true);
    setError(null);

    try {
      const result = (await window.kg.contact.getAvailableTags({
        limit: 100,
      })) as TagsResponse;

      if (!result.success || !result.data) {
        throw new Error(result.error || 'Failed to fetch available tags');
      }

      setAvailableTags(result.data.tags || []);
      setTotalTags(result.data.total || result.data.tags?.length || 0);

      logger.debug('Available tags loaded', {
        tagCount: result.data.tags?.length || 0,
        total: result.data.total,
      });
    } catch (err) {
      const errorObj = err instanceof Error ? err : new Error(String(err));
      logger.error('Failed to load available tags', {
        error: errorObj.message,
      });
      setError(errorObj);
    } finally {
      setIsLoadingTags(false);
    }
  }, [enabled]);

  /**
   * Search for tags matching a search term
   */
  const searchTags = useCallback(async (search: string): Promise<string[]> => {
    try {
      const result = (await window.kg.contact.getAvailableTags({
        search,
        limit: 100,
      })) as TagsResponse;

      if (!result.success || !result.data) {
        throw new Error(result.error || 'Failed to search tags');
      }

      return result.data.tags || [];
    } catch (err) {
      logger.error('Failed to search tags', { search, error: err });
      return [];
    }
  }, []);

  /**
   * Update tags on a contact
   */
  const updateTags = useCallback(
    async (contactId: string, tags: string[], operation: TagOperation) => {
      setIsUpdating(true);

      try {
        const result = (await window.kg.contact.updateTags({
          contactId,
          tags,
          operation,
        })) as TagsResponse;

        if (!result.success || !result.data) {
          throw new Error(result.error || 'Failed to update tags');
        }

        // Refresh available tags (new tags may have been added)
        await loadAvailableTags();

        const actionText =
          operation === 'add'
            ? t('tags.addSuccess', 'Tags added')
            : operation === 'remove'
              ? t('tags.removeSuccess', 'Tags removed')
              : t('tags.updateSuccess', 'Tags updated');

        toast.success(actionText);
        logger.debug('Tags updated', { contactId, operation, tags });

        return result.data.tags || [];
      } catch (err) {
        const errorObj = err instanceof Error ? err : new Error(String(err));
        logger.error('Failed to update tags', {
          contactId,
          operation,
          error: errorObj.message,
        });
        toast.error(
          errorObj.message || t('tags.updateError', 'Failed to update tags')
        );
        throw errorObj;
      } finally {
        setIsUpdating(false);
      }
    },
    [loadAvailableTags, t, toast]
  );

  /**
   * Add tags to a contact
   */
  const addTags = useCallback(
    async (contactId: string, tags: string[]) => {
      await updateTags(contactId, tags, 'add');
    },
    [updateTags]
  );

  /**
   * Remove tags from a contact
   */
  const removeTags = useCallback(
    async (contactId: string, tags: string[]) => {
      await updateTags(contactId, tags, 'remove');
    },
    [updateTags]
  );

  /**
   * Set (replace) all tags on a contact
   */
  const setTags = useCallback(
    async (contactId: string, tags: string[]) => {
      await updateTags(contactId, tags, 'set');
    },
    [updateTags]
  );

  // Load available tags on mount
  useEffect(() => {
    loadAvailableTags();
  }, [loadAvailableTags]);

  return {
    availableTags,
    totalTags,
    isLoadingTags,
    error,
    refetchTags: loadAvailableTags,
    searchTags,
    addTags,
    removeTags,
    setTags,
    isUpdating,
  };
}
