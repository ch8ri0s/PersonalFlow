// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 3's three tiles as pure data (Story 93.9, EXPERIENCE › "Step 3
 * summary", DESIGN › summary-tile): contacts, assistant, local AI, each
 * `{status, title, detail, button, announceKey}` derived live from step 1's
 * session (stored count, ways-in states, Apple runner), step 2's session (and
 * the watched grant) and the one AD-29 status. Text is returned as i18n keys;
 * the list translates.
 *
 * - Contacts: the stored count (never Apple's `added`). An Apple sync still
 *   running → In progress with the live count; a count > 0 → Done with the
 *   count and where the contacts came from: one way by its own sentence, more
 *   than one way or none recorded this session (a relaunch) by a generic
 *   sentence. A way is named only when its source is not hidden (FR-L6,
 *   AD-31). 0 → Not set up, no button. A count not read yet → no mark.
 * - Assistant: the step-2 outcome against its live grant (as on step 2).
 *   With no outcome (a relaunch), a failed connect or a connection revoked
 *   since, the first `enabled` grant shows Connected with its name; with
 *   none, the tile reads Not set up with "Connect an assistant".
 * - Local AI: `os_unsupported` / `below_memory_floor` → Not available with the
 *   reason; `ready` → Ready with the model (whether or not the guide was
 *   opened: it is the true state); guide opened, not ready → In progress with
 *   the shared sentence; otherwise Not set up. Both unfinished states offer
 *   "Set up local AI".
 * - `announceKey`: the tile's state identity (never a count), or `null` while
 *   an input the state depends on is not read yet, so the first read is never
 *   announced as a change.
 */
import type { StatusState } from '../../../components/setup/StatusMark';
import type { HostGrantState } from '../../../components/assistant/useHostGrantState';
import { localAIStatusSentence } from '../../../components/ai/LocalAIStatusNotice';
import type { LocalAIStatus } from '../../../ipc/events/aiEvents';
import type { AiChoiceSession } from '../step2/aiChoiceSession';
import type { AppleSyncPhase } from '../step1/appleSync';
import type { WayInStates } from '../step1/waysInSession';
import { WAYS_IN, type WayIn } from '../step1/waysIn';

const KEY = 'onboarding.summary';

export interface TileText {
  key: string;
  values?: Record<string, string | number>;
}

export type TileButton = 'connectAssistant' | 'setUpLocalAi' | 'approve';

export interface SummaryTileView {
  /** Absent while the tile's count is not read yet (no mark). */
  status?: { mark: StatusState; words: TileText };
  title: TileText;
  detail?: TileText;
  button?: TileButton;
  /** State identity for announce-once; `null` while an input is unread. */
  announceKey: string | null;
}

export interface AssistantTileView extends SummaryTileView {
  /** The assistant's name while the tile reads Connected (incl. skills not added). */
  connectedName?: string;
}

const text = (key: string, values?: TileText['values']): TileText => ({
  key: `${KEY}.${key}`,
  values,
});

const status = (mark: StatusState, words: string) => ({
  mark,
  words: text(words),
});

// ── Contacts ──────────────────────────────────────────────────────────────

export interface ContactsTileInput {
  /** Stored contact count; `null` while the first read is pending. */
  count: number | null;
  applePhase: AppleSyncPhase;
  wayStates: WayInStates;
  isHidden: (source: string) => boolean;
  /** Override for tests; defaults to `WAYS_IN`. */
  ways?: readonly WayIn[];
}

/** The ways that brought contacts in this session (the Apple row reads its runner). */
function waysDone(input: ContactsTileInput): WayIn[] {
  const { applePhase, wayStates, ways = WAYS_IN } = input;
  return ways.filter((way) =>
    way.id === 'appleContacts'
      ? applePhase === 'done'
      : wayStates[way.id]?.state === 'done'
  );
}

function sourceDetail(input: ContactsTileInput): TileText {
  const done = waysDone(input);
  if (done.length > 1) return text('contacts.several');
  const [only] = done;
  if (only && !input.isHidden(only.source)) {
    return text(`contacts.from.${only.id}`);
  }
  return text('contacts.stored');
}

function appleWay(ways: readonly WayIn[]): WayIn | undefined {
  return ways.find((way) => way.id === 'appleContacts');
}

export function deriveContactsTile(input: ContactsTileInput): SummaryTileView {
  const { count, applePhase, isHidden, ways = WAYS_IN } = input;
  const countTitle = (n: number) => text('contacts.count', { count: n });
  if (applePhase === 'checking' || applePhase === 'syncing') {
    const apple = appleWay(ways);
    const named = apple !== undefined && !isHidden(apple.source);
    return {
      status: status('inProgress', 'status.inProgress'),
      title: count === null ? text('contacts.title') : countTitle(count),
      detail: text(named ? 'contacts.appleSyncing' : 'contacts.adding'),
      announceKey: 'contacts:inProgress',
    };
  }
  if (count === null) {
    return { title: text('contacts.title'), announceKey: null };
  }
  if (count > 0) {
    return {
      status: status('done', 'status.done'),
      title: countTitle(count),
      detail: sourceDetail(input),
      announceKey: 'contacts:done',
    };
  }
  return {
    status: status('notAvailable', 'status.notSetUp'),
    title: text('contacts.noneTitle'),
    detail: text('contacts.noneDetail'),
    announceKey: 'contacts:notSetUp',
  };
}

// ── Assistant ─────────────────────────────────────────────────────────────

export interface EnabledAssistantHost {
  hostId: string;
  name: string;
}

export interface AssistantTileInput {
  session: AiChoiceSession;
  /** The grant of the outcome's host, or `null` (nothing watched, or not read yet). */
  grant: HostGrantState | null;
  /** The first `enabled` host (the empty-session fallback), or `null`. */
  enabledHost: EnabledAssistantHost | null;
  /** The fallback's first read has landed. */
  enabledHostRead: boolean;
}

function connectedTile(name: string, settled: boolean): AssistantTileView {
  return {
    status: status('done', 'status.connected'),
    title: text('assistant.connectedTitle', { name }),
    detail: text('assistant.askIn', { name }),
    announceKey: settled ? `assistant:connected:${name}` : null,
    connectedName: name,
  };
}

function notSetUpAssistant(settled: boolean): AssistantTileView {
  return {
    status: status('notAvailable', 'status.notSetUp'),
    title: text('assistant.notSetUpTitle'),
    detail: text('assistant.notSetUpDetail'),
    button: 'connectAssistant',
    announceKey: settled ? 'assistant:notSetUp' : null,
  };
}

function handSetupTile(
  name: string,
  grant: HostGrantState | null,
  enabledHost: EnabledAssistantHost | null
): AssistantTileView {
  if (grant === 'enabled') return connectedTile(name, true);
  // Ignored (revoked) in Settings: it can no longer be approved there.
  if (grant === 'revoked') {
    return enabledHost
      ? connectedTile(enabledHost.name, true)
      : notSetUpAssistant(true);
  }
  const title = text('assistant.handSetupTitle', { name });
  if (grant === 'pending') {
    return {
      status: status('needsAttention', 'needsApproval'),
      title,
      detail: text('assistant.needsApprovalDetail'),
      button: 'approve',
      announceKey: 'assistant:needsApproval',
    };
  }
  return {
    status: status('needsAttention', 'notConnectedYet'),
    title,
    detail: text('notConnectedHint'),
    announceKey: grant === null ? null : 'assistant:notConnectedYet',
  };
}

export function deriveAssistantTile(
  input: AssistantTileInput
): AssistantTileView {
  const { session, grant, enabledHost, enabledHostRead } = input;
  const outcome = session.assistant;
  if (!outcome || outcome.kind === 'failed') {
    // No outcome this session (a relaunch, step 2 skipped) or a failed
    // connect: the live grants, so an assistant enabled before still shows.
    return enabledHost
      ? connectedTile(enabledHost.name, true)
      : notSetUpAssistant(enabledHostRead);
  }
  if (outcome.kind === 'handSetup') {
    return handSetupTile(outcome.name, grant, enabledHost);
  }
  // Connected this session; revoked (or removed) elsewhere since → another
  // enabled assistant if there is one, else Not set up.
  if (grant === 'revoked' || grant === 'none') {
    return enabledHost
      ? connectedTile(enabledHost.name, true)
      : notSetUpAssistant(true);
  }
  if (!outcome.skillsFailed) return connectedTile(outcome.name, grant !== null);
  return {
    status: status('needsAttention', 'status.needsAttention'),
    title: text('assistant.connectedTitle', { name: outcome.name }),
    detail: text('assistant.skillsNotAdded'),
    button: 'connectAssistant',
    announceKey: grant === null ? null : 'assistant:needsAttention',
    connectedName: outcome.name,
  };
}

// ── Local AI ──────────────────────────────────────────────────────────────

export interface LocalAiTileInput {
  session: AiChoiceSession;
  /** The one AD-29 status; `null` while pending or after a failed read. */
  status: LocalAIStatus | null;
}

const UNAVAILABLE_STATES: ReadonlySet<LocalAIStatus['state']> = new Set([
  'os_unsupported',
  'below_memory_floor',
]);

export function deriveLocalAiTile({
  session,
  status: aiStatus,
}: LocalAiTileInput): SummaryTileView {
  if (aiStatus && UNAVAILABLE_STATES.has(aiStatus.state)) {
    return {
      status: status('notAvailable', 'status.notAvailable'),
      title: text('localAi.notAvailableTitle'),
      detail: localAIStatusSentence(aiStatus),
      announceKey: 'localAi:notAvailable',
    };
  }
  if (aiStatus?.state === 'ready') {
    return {
      status: status('done', 'status.ready'),
      title: text('localAi.readyTitle'),
      detail: text('localAi.readyDetail', { model: aiStatus.model }),
      announceKey: 'localAi:ready',
    };
  }
  if (aiStatus && session.localAi.visited) {
    return {
      status: status('inProgress', 'status.inProgress'),
      title: text('localAi.inProgressTitle'),
      detail: localAIStatusSentence(aiStatus),
      button: 'setUpLocalAi',
      announceKey: 'localAi:inProgress',
    };
  }
  return {
    status: status('notAvailable', 'status.notSetUp'),
    title: text('localAi.notSetUpTitle'),
    detail: text('localAi.notSetUpDetail'),
    button: 'setUpLocalAi',
    announceKey: aiStatus ? 'localAi:notSetUp' : null,
  };
}

// ── Privacy line ──────────────────────────────────────────────────────────

/**
 * The step-3 privacy line: it names the assistant while its tile reads
 * Connected (skills not added included), or else any `enabled` assistant (a
 * hand setup still waiting does not hide one that can read); otherwise
 * contacts stay here.
 */
export function privacyKey(
  assistant: AssistantTileView,
  enabledHost: EnabledAssistantHost | null = null
): TileText {
  const name = assistant.connectedName ?? enabledHost?.name;
  return name ? text('privacyConnected', { name }) : text('privacy');
}
