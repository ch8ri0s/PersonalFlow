// SPDX-License-Identifier: EUPL-1.2
/**
 * Stories 95.4 / 95.5 — state of the intro-path cards.
 *
 * The card searches only when the user clicks "Find a way"; after that, a
 * `kg:change` touching the target searches again. For a contact, whether
 * the user already knows them comes from `useKnownPersonally` (95.3), so
 * that state shows without a search. A company has no such marker: its
 * known employees come back with the search. The card is keyed by target,
 * so another record never shows this one's paths.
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
  | 'noEmployees'
  | 'noPath'
  | 'error'
  | 'found';

export type IntroPathTargetKind = 'contact' | 'company';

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
  // Company: known employees are an answer on their own (Story 95.5).
  const showsAnswer = showsPaths || paths.knownEmployees.length > 0;
  // While searching, only a found result stays on screen (a refresh); a
  // retry after an error or an empty answer shows loading, not stale text.
  if (paths.isLoading && !showsAnswer) return 'loading';
  if (paths.error) return 'error';
  if (paths.noEmployees) return 'noEmployees';
  if (paths.alreadyKnown) return 'alreadyKnown';
  if (paths.noOrigins) return 'noOrigins';
  if (showsAnswer) return 'found';
  return paths.searched ? 'noPath' : 'loading';
}

function useIntroPathsFor(
  kind: IntroPathTargetKind,
  targetId: string,
  known: boolean | null
): UseIntroPathsResult {
  const paths = useAllPaths();
  const [requested, setRequested] = useState(false);
  const requestedRef = useRef(false);
  const { searchPaths } = paths;

  const find = useCallback(() => {
    requestedRef.current = true;
    setRequested(true);
    void searchPaths(targetId);
  }, [targetId, searchPaths]);

  useRecordChangeRefresh(kind, targetId, () => {
    if (requestedRef.current) void searchPaths(targetId);
  });

  return { view: viewOf(known, requested, paths), paths, find, requested };
}

/** "How can I reach {name}?" (Story 95.4). */
export function useIntroPaths(contactId: string): UseIntroPathsResult {
  const { known } = useKnownPersonally(contactId);
  return useIntroPathsFor('contact', contactId, known);
}

/** "How can I reach someone at {org}?" (Story 95.5). */
export function useCompanyIntroPaths(companyId: string): UseIntroPathsResult {
  return useIntroPathsFor('company', companyId, null);
}
