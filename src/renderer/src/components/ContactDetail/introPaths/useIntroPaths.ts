// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.4 — state of the "How can I reach {name}?" card.
 *
 * The card searches only when the user clicks "Find a way"; after that, a
 * `kg:change` touching the contact searches again. Whether the user already
 * knows the contact comes from `useKnownPersonally` (95.3), so that state
 * shows without a search. The card is keyed by contact, so another
 * contact never shows this one's paths.
 */
import { useCallback, useRef, useState } from 'react';
import {
  useAllPaths,
  type UseAllPathsResult,
} from '../../../hooks/domain/useAllPaths';
import { useRecordChangeRefresh } from '../../../hooks/domain/useRecordChangeRefresh';
import { useKnownPersonally } from '../knowPersonally/useKnownPersonally';

export type IntroPathsView =
  | 'idle'
  | 'loading'
  | 'alreadyKnown'
  | 'noOrigins'
  | 'noPath'
  | 'error'
  | 'found';

export interface UseIntroPathsResult {
  view: IntroPathsView;
  paths: UseAllPathsResult;
  /** Run the search (the "Find a way" button). */
  find: () => void;
  /** The user asked at least once. */
  requested: boolean;
}

function viewOf(
  known: boolean | null,
  requested: boolean,
  paths: UseAllPathsResult
): IntroPathsView {
  if (known === true) return 'alreadyKnown';
  if (!requested) return 'idle';
  const showsPaths = paths.found && paths.allPaths.length > 0;
  // While searching, only a found result stays on screen (a refresh); a
  // retry after an error or an empty answer shows loading, not stale text.
  if (paths.isLoading && !showsPaths) return 'loading';
  if (paths.error) return 'error';
  if (paths.alreadyKnown) return 'alreadyKnown';
  if (paths.noOrigins) return 'noOrigins';
  if (showsPaths) return 'found';
  return paths.searched ? 'noPath' : 'loading';
}

export function useIntroPaths(contactId: string): UseIntroPathsResult {
  const { known } = useKnownPersonally(contactId);
  const paths = useAllPaths();
  const [requested, setRequested] = useState(false);
  const requestedRef = useRef(false);
  const { searchPaths } = paths;

  const find = useCallback(() => {
    requestedRef.current = true;
    setRequested(true);
    void searchPaths(contactId);
  }, [contactId, searchPaths]);

  useRecordChangeRefresh('contact', contactId, () => {
    if (requestedRef.current) void searchPaths(contactId);
  });

  return { view: viewOf(known, requested, paths), paths, find, requested };
}
