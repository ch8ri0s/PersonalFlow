// SPDX-License-Identifier: EUPL-1.2
/**
 * The graph pane's helper nodes as pure data (Story 93.8, FR-L32, UX-DR19):
 * from step 2's session, the one AD-29 status and the watched assistant
 * grant, which helpers are drawn joined to "You" and which caption sentences
 * say what is set up or being set up. Text is returned as i18n keys; the
 * hook translates.
 *
 * Triggers come from the outcome, not from step 2's row state:
 *
 * - Assistant `connected` (skills failed included) → drawn, unless its grant
 *   reads `revoked` or `none` (a grant not read yet keeps it); sentence
 *   "{name} is connected.".
 * - Assistant hand setup → drawn once its grant reads `enabled`; while it is
 *   `pending`: "{name} needs your approval."; otherwise (none, revoked, not
 *   read yet): "{name} is not connected yet.". A failed registration adds
 *   nothing.
 * - Ollama → only after the local AI guide was visited this session: `ready`
 *   → drawn, with the shared `localAiStatus.modelInUse` sentence; any other
 *   state except the unavailable ones → the shared AD-29 sentence, no node.
 *   A `null` status (pending or failed read) adds nothing.
 *
 * A drawn helper always gets a sentence too: the pill is `aria-hidden`, so
 * the caption is its text equivalent.
 */
import { localAIStatusSentence } from '../../../components/ai/LocalAIStatusNotice';
import {
  UNAVAILABLE_STATES,
  type DeriveAiRowsInput,
  type RowText,
} from './aiRowStates';

const GRAPH_KEY = 'onboarding.graph';

/** Helper ids, stable across renders (the pane keys and places by them). */
export const ASSISTANT_HELPER_ID = 'assistant';
export const LOCAL_AI_HELPER_ID = 'localAi';

export interface GraphHelperNode {
  id: string;
  name: RowText;
}

export interface GraphHelperSentenceView {
  /** The helper it is about (its React key). */
  id: string;
  text: RowText;
}

export interface GraphHelpersView {
  /** Helpers drawn joined to "You", assistant first. */
  nodes: GraphHelperNode[];
  /** Caption sentences, assistant first, one per helper at most. */
  sentences: GraphHelperSentenceView[];
}

function assistantHelper({
  session,
  grant,
}: DeriveAiRowsInput): GraphHelpersView {
  const outcome = session.assistant;
  if (!outcome || outcome.kind === 'failed')
    return { nodes: [], sentences: [] };
  const values = { name: outcome.name };
  const drawn: GraphHelpersView = {
    nodes: [
      {
        id: ASSISTANT_HELPER_ID,
        name: { key: `${GRAPH_KEY}.helperAssistantName`, values },
      },
    ],
    sentences: [
      {
        id: ASSISTANT_HELPER_ID,
        text: { key: `${GRAPH_KEY}.helperConnected`, values },
      },
    ],
  };
  if (outcome.kind === 'connected') {
    return grant === 'revoked' || grant === 'none'
      ? { nodes: [], sentences: [] }
      : drawn;
  }
  if (grant === 'enabled') return drawn;
  const key =
    grant === 'pending' ? 'helperNeedsApproval' : 'helperNotConnectedYet';
  return {
    nodes: [],
    sentences: [
      { id: ASSISTANT_HELPER_ID, text: { key: `${GRAPH_KEY}.${key}`, values } },
    ],
  };
}

function localAiHelper({
  session,
  localAiStatus,
}: DeriveAiRowsInput): GraphHelpersView {
  if (!session.localAi.visited || !localAiStatus) {
    return { nodes: [], sentences: [] };
  }
  if (UNAVAILABLE_STATES.has(localAiStatus.state)) {
    return { nodes: [], sentences: [] };
  }
  const sentence = {
    id: LOCAL_AI_HELPER_ID,
    text: localAIStatusSentence(localAiStatus),
  };
  if (localAiStatus.state !== 'ready')
    return { nodes: [], sentences: [sentence] };
  return {
    nodes: [
      { id: LOCAL_AI_HELPER_ID, name: { key: `${GRAPH_KEY}.helperOllama` } },
    ],
    sentences: [sentence],
  };
}

export function deriveGraphHelpers(input: DeriveAiRowsInput): GraphHelpersView {
  const assistant = assistantHelper(input);
  const localAi = localAiHelper(input);
  return {
    nodes: [...assistant.nodes, ...localAi.nodes],
    sentences: [...assistant.sentences, ...localAi.sentences],
  };
}
