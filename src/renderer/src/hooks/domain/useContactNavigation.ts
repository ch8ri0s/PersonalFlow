// SPDX-License-Identifier: EUPL-1.2
/**
 * useContactNavigation Hook (Feature: 006-contact-details-page)
 *
 * Manages prev/next navigation through contacts while preserving list context.
 * Uses React Router location state to maintain the list of contact IDs
 * from the originating list view.
 */
import { useCallback, useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/**
 * List context passed via navigation state
 */
interface ListContext {
  /** Array of contact IDs in current list order */
  ids: string[];
  /** Current contact's index in the list */
  currentIndex: number;
  /** Optional: filter/sort state that produced this list */
  filters?: Record<string, unknown>;
  /** Optional: source route (e.g., '/contacts') */
  sourceRoute?: string;
}

/**
 * Navigation state in location
 */
interface LocationState {
  listContext?: ListContext;
}

/**
 * Hook return type
 */
interface UseContactNavigationResult {
  /** Can navigate to previous contact */
  hasPrev: boolean;
  /** Can navigate to next contact */
  hasNext: boolean;
  /** Navigate to previous contact */
  goToPrev: () => void;
  /** Navigate to next contact */
  goToNext: () => void;
  /** Navigate back to list view */
  goToList: () => void;
  /** Current position in list (1-indexed for display) */
  currentPosition: number;
  /** Total count of contacts in list */
  totalCount: number;
  /** Whether list context is available */
  hasListContext: boolean;
}

/**
 * useContactNavigation - Navigate between contacts in list context
 *
 * @returns Navigation controls and position info
 *
 * @example
 * ```tsx
 * const { hasPrev, hasNext, goToPrev, goToNext, currentPosition, totalCount } = useContactNavigation();
 *
 * <div>
 *   <Button onClick={goToPrev} disabled={!hasPrev}>Previous</Button>
 *   <span>{currentPosition} of {totalCount}</span>
 *   <Button onClick={goToNext} disabled={!hasNext}>Next</Button>
 * </div>
 * ```
 */
export function useContactNavigation(): UseContactNavigationResult {
  const location = useLocation();
  const navigate = useNavigate();

  // Extract list context from navigation state
  const listContext = useMemo<ListContext>(() => {
    const state = location.state as LocationState | null;

    if (!state?.listContext) {
      return {
        ids: [],
        currentIndex: -1,
      };
    }

    return state.listContext;
  }, [location.state]);

  const hasListContext =
    listContext.ids.length > 0 && listContext.currentIndex >= 0;
  const hasPrev = listContext.currentIndex > 0;
  const hasNext = listContext.currentIndex < listContext.ids.length - 1;

  const goToPrev = useCallback(() => {
    if (!hasPrev) return;

    const prevIndex = listContext.currentIndex - 1;
    const prevId = listContext.ids[prevIndex];

    navigate(`/contacts/${prevId}`, {
      state: {
        listContext: {
          ...listContext,
          currentIndex: prevIndex,
        },
      },
      replace: true, // Don't add to history stack
    });
  }, [hasPrev, listContext, navigate]);

  const goToNext = useCallback(() => {
    if (!hasNext) return;

    const nextIndex = listContext.currentIndex + 1;
    const nextId = listContext.ids[nextIndex];

    navigate(`/contacts/${nextId}`, {
      state: {
        listContext: {
          ...listContext,
          currentIndex: nextIndex,
        },
      },
      replace: true, // Don't add to history stack
    });
  }, [hasNext, listContext, navigate]);

  const goToList = useCallback(() => {
    const sourceRoute = listContext.sourceRoute || '/contacts';
    navigate(sourceRoute);
  }, [listContext.sourceRoute, navigate]);

  return {
    hasPrev,
    hasNext,
    goToPrev,
    goToNext,
    goToList,
    currentPosition: hasListContext ? listContext.currentIndex + 1 : 0,
    totalCount: listContext.ids.length,
    hasListContext,
  };
}

/**
 * Helper to create list context for navigation
 *
 * Use this when navigating from a list view to a detail view.
 *
 * @param contactIds - Array of contact IDs in list order
 * @param currentIndex - Index of the contact being navigated to
 * @param options - Optional filters and source route
 * @returns ListContext object to pass as navigation state
 *
 * @example
 * ```tsx
 * const handleContactClick = (contact: Contact, index: number) => {
 *   const listContext = createListContext(
 *     filteredContacts.map(c => c.id),
 *     index,
 *     { sourceRoute: '/contacts', filters: currentFilters }
 *   );
 *
 *   navigate(`/contacts/${contact.id}`, { state: { listContext } });
 * };
 * ```
 */
export function createListContext(
  contactIds: string[],
  currentIndex: number,
  options?: {
    filters?: Record<string, unknown>;
    sourceRoute?: string;
  }
): ListContext {
  return {
    ids: contactIds,
    currentIndex,
    filters: options?.filters,
    sourceRoute: options?.sourceRoute,
  };
}
