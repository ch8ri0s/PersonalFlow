// SPDX-License-Identifier: EUPL-1.2
/**
 * LocalAIStatusNotice — one sentence for the current local AI state
 * (Story 91.4, FR-L20). Presentational: the caller reads the status
 * (`useLocalAIStatus`) and decides where the setup link goes.
 *
 * - `ready` names the model in use.
 * - `os_unsupported` / `below_memory_floor` state the reason with no setup
 *   link (UX-DR48: one statement, no install guidance).
 * - Every other state adds the "Set up local AI" link.
 * - `null` (no answer yet, or a failed read) shows nothing.
 *
 * The sentence sits in a polite live region that stays mounted, so only a
 * change of text is announced. Model tags come from the status and are
 * interpolated, never written into i18n values (UX-DR49). The sentence keys
 * (`localAiStatus.sentence.<state>`) are shared with the guide and Settings.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { LocalAIState, LocalAIStatus } from '../../ipc/events/aiEvents';

/** States whose statement replaces any setup guidance (UX-DR48). */
const STATES_WITHOUT_SETUP: ReadonlySet<LocalAIState> = new Set([
  'os_unsupported',
  'below_memory_floor',
]);

/** One literal sentence key per non-ready state: a new state fails to compile. */
const SENTENCE_KEYS: Record<Exclude<LocalAIState, 'ready'>, string> = {
  os_unsupported: 'localAiStatus.sentence.os_unsupported',
  below_memory_floor: 'localAiStatus.sentence.below_memory_floor',
  not_installed: 'localAiStatus.sentence.not_installed',
  not_running: 'localAiStatus.sentence.not_running',
  ollama_outdated: 'localAiStatus.sentence.ollama_outdated',
  model_missing: 'localAiStatus.sentence.model_missing',
  other_model_available: 'localAiStatus.sentence.other_model_available',
};

export interface LocalAIStatusNoticeProps {
  status: LocalAIStatus | null;
  /** Opens local AI setup; called by the link. */
  onOpenSetup: () => void;
}

/** The i18n key and values for a status's one sentence. */
export function localAIStatusSentence(status: LocalAIStatus): {
  key: string;
  values: Record<string, string>;
} {
  if (status.state === 'ready') {
    return { key: 'localAiStatus.modelInUse', values: { model: status.model } };
  }
  return {
    key: SENTENCE_KEYS[status.state],
    values: { model: status.model, foundModel: status.foundModel ?? '' },
  };
}

export const LocalAIStatusNotice: React.FC<LocalAIStatusNoticeProps> = ({
  status,
  onOpenSetup,
}) => {
  const { t } = useTranslation();
  const sentence = status ? localAIStatusSentence(status) : null;
  const showLink =
    !!status &&
    status.state !== 'ready' &&
    !STATES_WITHOUT_SETUP.has(status.state);

  return (
    <div
      className={
        status
          ? 'flex-shrink-0 px-4 pt-2 text-xs text-muted-foreground'
          : 'sr-only'
      }
      data-testid="local-ai-status-notice"
      data-state={status?.state}
    >
      <p role="status" aria-live="polite" aria-atomic="true">
        {sentence ? t(sentence.key, sentence.values) : null}
      </p>
      {showLink && (
        <button
          type="button"
          onClick={onOpenSetup}
          className="mt-1 text-xs font-medium text-action-primary underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
        >
          {t('localAiStatus.setupLink')}
        </button>
      )}
    </div>
  );
};

export default LocalAIStatusNotice;
