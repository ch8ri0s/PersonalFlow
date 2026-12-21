// SPDX-License-Identifier: EUPL-1.2
/**
 * The frame's read of the graph helpers (Story 93.8): step 2's session, the
 * one AD-29 status (`useLocalAIStatus`: one cached read on mount, events
 * after, never polls) and the watched assistant grant
 * (`useHostGrantState`, re-read on grant-change events), derived by
 * `deriveGraphHelpers` and translated. The result keeps its identity while
 * its content is unchanged, so the pane and the inline text do not redraw
 * on unrelated renders. No writes, no new IPC channel.
 */
import { useMemo } from 'react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { useLocalAIStatus } from '../../../hooks/ai/useLocalAIStatus';
import { useHostGrantState } from '../../../components/assistant/useHostGrantState';
import type { GraphHelpers } from '../../../components/onboarding/graph/onboardingGraphModel';
import { useAiChoiceSession } from './aiChoiceSession';
import { deriveGraphHelpers } from './graphHelpers';

export function useOnboardingGraphHelpers(): GraphHelpers {
  const { t } = useTranslation();
  const session = useAiChoiceSession();
  const { status } = useLocalAIStatus();
  // Same watch as step 2's rows: a failed outcome has nothing to watch.
  const watchedHostId =
    session.assistant && session.assistant.kind !== 'failed'
      ? session.assistant.hostId
      : null;
  const { state: grant } = useHostGrantState(watchedHostId);

  const view = deriveGraphHelpers({ session, localAiStatus: status, grant });
  const nodes = view.nodes.map((node) => ({
    id: node.id,
    name: t(node.name.key, node.name.values),
  }));
  const sentences = view.sentences.map((sentence) => ({
    id: sentence.id,
    text: t(sentence.text.key, sentence.text.values),
  }));
  // Keyed by content: a new array with the same words keeps the old value.
  const content = JSON.stringify({ nodes, sentences });
  return useMemo(() => JSON.parse(content) as GraphHelpers, [content]);
}
