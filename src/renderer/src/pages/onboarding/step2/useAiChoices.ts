// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 2's live inputs (Story 93.7), read once for the list and the footer:
 * the session store, the one AD-29 status (`useLocalAIStatus`, events only:
 * no polling in step 2) and, only after a copyable setup, the watched host's
 * grant (`useHostGrantState`, re-read on grant-change events). Nothing reads
 * online state (owner ruling 3).
 */
import { useLocalAIStatus } from '../../../hooks/ai/useLocalAIStatus';
import {
  useHostGrantState,
  type HostGrantState,
} from '../../../components/assistant/useHostGrantState';
import { useAiChoiceSession, type AiChoiceSession } from './aiChoiceSession';
import { deriveAiRows, type AiRowsView } from './aiRowStates';

export interface AiChoices {
  session: AiChoiceSession;
  rows: AiRowsView;
  /** The watched grant, or `null` (no copyable setup, or not read yet). */
  grant: HostGrantState | null;
  reloadGrant: () => void;
}

export function useAiChoices(): AiChoices {
  const session = useAiChoiceSession();
  const { status } = useLocalAIStatus();
  const watchedHostId =
    session.assistant?.kind === 'handSetup' ? session.assistant.hostId : null;
  const { state: grant, reload: reloadGrant } =
    useHostGrantState(watchedHostId);
  const rows = deriveAiRows({ session, localAiStatus: status, grant });
  return { session, rows, grant, reloadGrant };
}
