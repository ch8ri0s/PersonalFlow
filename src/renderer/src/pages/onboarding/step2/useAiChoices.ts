// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 2's live inputs (Story 93.7), read once for the list and the footer:
 * the session store, the one AD-29 status (`useLocalAIStatus`, events only:
 * no polling in step 2) and, after a connection or a copyable setup, that
 * host's grant (`useHostGrantState`, re-read on grant-change events). Nothing reads
 * online state (owner ruling 3).
 */
import { useLocalAIStatus } from '../../../hooks/ai/useLocalAIStatus';
import type { LocalAIStatus } from '../../../ipc/events/aiEvents';
import {
  useHostGrantState,
  type HostGrantState,
} from '../../../components/assistant/useHostGrantState';
import { useAiChoiceSession, type AiChoiceSession } from './aiChoiceSession';
import { deriveAiRows, type AiRowsView } from './aiRowStates';

export interface AiChoices {
  session: AiChoiceSession;
  rows: AiRowsView;
  /** The watched grant, or `null` (nothing to watch, or not read yet). */
  grant: HostGrantState | null;
  reloadGrant: () => void;
  /** The one AD-29 status, or `null` (not read yet, or the read failed): step 3 reads it here too. */
  localAiStatus: LocalAIStatus | null;
}

export function useAiChoices(): AiChoices {
  const session = useAiChoiceSession();
  const { status } = useLocalAIStatus();
  // A failed outcome has nothing to watch; a connection or hand setup does.
  const watchedHostId =
    session.assistant && session.assistant.kind !== 'failed'
      ? session.assistant.hostId
      : null;
  const { state: grant, reload: reloadGrant } =
    useHostGrantState(watchedHostId);
  const rows = deriveAiRows({ session, localAiStatus: status, grant });
  return { session, rows, grant, reloadGrant, localAiStatus: status };
}
