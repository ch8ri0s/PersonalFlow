// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 2's two rows as pure data (Story 93.7): each row's `{state, status,
 * note}` from the session store, the one AD-29 status and the watched
 * assistant grant, plus whether any row shows a result status (the footer's
 * Skip → Continue). Text is returned as i18n keys; the list translates.
 *
 * - Assistant (first): its note is always the privacy sentence. No outcome
 *   or a failed registration → idle. Connected → Done "Connected · {name}"
 *   (skills failed → Needs attention "Connected; skills not added"), back to
 *   idle once its grant reads `revoked` or `none` (not read yet keeps it). Copyable
 *   setup shown → the live grant: `enabled` → Done (Connected), `pending` →
 *   Needs your approval + Approve, anything else (`none`, `revoked`, not read
 *   yet) → Not connected yet.
 * - Ollama: `os_unsupported` / `below_memory_floor` → Unavailable on first
 *   render with the shared sentence as its note (UX-DR48). Otherwise idle
 *   until the guide was opened this session; then `ready` → Done with the
 *   model in use, any other state → still activatable with the In progress
 *   mark and the shared sentence. A `null` status (pending or failed read)
 *   is idle, never unavailable.
 * - `hasStatus`: a row shows a result status. Unavailable is not an outcome,
 *   so it does not count.
 */
import type { ChoiceRowState } from '../../../components/setup/ChoiceRow';
import type { StatusState } from '../../../components/setup/StatusMark';
import type { LocalAIStatus } from '../../../ipc/events/aiEvents';
import { localAIStatusSentence } from '../../../components/ai/LocalAIStatusNotice';
import type { HostGrantState } from '../../../components/assistant/useHostGrantState';
import type { AiChoiceSession } from './aiChoiceSession';

const AI_KEY = 'onboarding.ai';

export interface RowText {
  key: string;
  values?: Record<string, string>;
}

export interface AiRowView {
  state: ChoiceRowState;
  /** The status line: its mark override (if any) and words. */
  status?: { mark?: StatusState; words: RowText };
  note?: RowText;
  /** Shows Approve (the assistant is waiting for approval). */
  approve: boolean;
  /** Counts as a result status for the footer. */
  hasStatus: boolean;
}

export interface AiRowsView {
  assistant: AiRowView;
  localAi: AiRowView;
  /** Some row shows a result status: the footer reads Continue. */
  hasStatus: boolean;
}

export interface DeriveAiRowsInput {
  session: AiChoiceSession;
  localAiStatus: LocalAIStatus | null;
  /** The grant of the outcome's host (connected or hand setup), or `null` (none, or not read yet). */
  grant: HostGrantState | null;
}

/** AD-29 states where local AI cannot run here (UX-DR48). */
export const UNAVAILABLE_STATES: ReadonlySet<LocalAIStatus['state']> = new Set([
  'os_unsupported',
  'below_memory_floor',
]);

const idle = (note?: RowText): AiRowView => ({
  state: 'idle',
  note,
  approve: false,
  hasStatus: false,
});

const withStatus = (
  state: ChoiceRowState,
  words: RowText,
  extra: { mark?: StatusState; note?: RowText; approve?: boolean }
): AiRowView => ({
  state,
  status: { mark: extra.mark, words },
  note: extra.note,
  approve: extra.approve ?? false,
  hasStatus: true,
});

export function deriveAssistantRow(
  session: AiChoiceSession,
  grant: HostGrantState | null
): AiRowView {
  const privacy: RowText = { key: `${AI_KEY}.privacy` };
  const outcome = session.assistant;
  if (!outcome || outcome.kind === 'failed') return idle(privacy);
  const connected: RowText = {
    key: `${AI_KEY}.connected`,
    values: { name: outcome.name },
  };
  if (outcome.kind === 'connected') {
    // Revoked (or removed) elsewhere since: no longer an outcome. A grant
    // not read yet keeps Connected.
    if (grant === 'revoked' || grant === 'none') return idle(privacy);
    return outcome.skillsFailed
      ? withStatus(
          'failed',
          { key: `${AI_KEY}.skillsNotAdded` },
          { mark: 'needsAttention', note: privacy }
        )
      : withStatus('done', connected, { note: privacy });
  }
  if (grant === 'enabled')
    return withStatus('done', connected, { note: privacy });
  if (grant === 'pending') {
    return withStatus(
      'needsYourApproval',
      { key: `${AI_KEY}.needsApproval` },
      { note: privacy, approve: true }
    );
  }
  return withStatus(
    'notConnectedYet',
    { key: `${AI_KEY}.notConnectedYet` },
    { note: privacy }
  );
}

export function deriveLocalAiRow(
  session: AiChoiceSession,
  status: LocalAIStatus | null
): AiRowView {
  if (status && UNAVAILABLE_STATES.has(status.state)) {
    return {
      state: 'unavailable',
      note: localAIStatusSentence(status),
      approve: false,
      hasStatus: false,
    };
  }
  if (!session.localAi.visited || !status) return idle();
  const sentence = localAIStatusSentence(status);
  return status.state === 'ready'
    ? withStatus('done', sentence, {})
    : withStatus('idle', sentence, { mark: 'inProgress' });
}

export function deriveAiRows({
  session,
  localAiStatus,
  grant,
}: DeriveAiRowsInput): AiRowsView {
  const assistant = deriveAssistantRow(session, grant);
  const localAi = deriveLocalAiRow(session, localAiStatus);
  return {
    assistant,
    localAi,
    hasStatus: assistant.hasStatus || localAi.hasStatus,
  };
}
