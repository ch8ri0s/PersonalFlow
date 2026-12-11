// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 3's live inputs (Story 93.9), read once for the tiles and the privacy
 * line: step 1's stored count, ways-in session and Apple runner (read-only),
 * the shared hidden-source detector, and step 2's `useAiChoices()` (session,
 * watched grant, the one AD-29 status), and the first `enabled` grant
 * (`useEnabledAssistantHost`) for a missing, failed or revoked outcome and
 * for the privacy line. No polling: every
 * input arrives by `kg:change`, a grant-change event or a status event.
 */
import { useHiddenSources } from '../../../hooks/app/useHiddenSources';
import { useStoredContactCount } from '../step1/useStoredContactCount';
import { useWayInStates } from '../step1/waysInSession';
import { useAppleSync } from '../step1/appleSync';
import { useAiChoices, type AiChoices } from '../step2/useAiChoices';
import { useEnabledAssistantHost } from './useEnabledAssistantHost';
import {
  deriveAssistantTile,
  deriveContactsTile,
  deriveLocalAiTile,
  privacyKey,
  type AssistantTileView,
  type SummaryTileView,
  type TileText,
} from './summaryTiles';

export interface SummaryTiles {
  contacts: SummaryTileView;
  assistant: AssistantTileView;
  localAi: SummaryTileView;
  privacy: TileText;
  /** Step 2's inputs (the Approve flow needs the outcome and the grant). */
  choices: AiChoices;
}

export function useSummaryTiles(): SummaryTiles {
  const count = useStoredContactCount();
  const wayStates = useWayInStates();
  const apple = useAppleSync();
  const { isHidden } = useHiddenSources();
  const choices = useAiChoices();
  const { session, grant, localAiStatus } = choices;
  // The live grants: they stand in for a missing, failed or revoked
  // outcome, and the privacy line names any enabled assistant.
  const fallback = useEnabledAssistantHost(true);

  const contacts = deriveContactsTile({
    count,
    applePhase: apple.phase,
    wayStates,
    isHidden,
  });
  const assistant = deriveAssistantTile({
    session,
    grant,
    enabledHost: fallback.host,
    enabledHostRead: fallback.read,
  });
  const localAi = deriveLocalAiTile({ session, status: localAiStatus });
  return {
    contacts,
    assistant,
    localAi,
    privacy: privacyKey(assistant, fallback.host),
    choices,
  };
}
