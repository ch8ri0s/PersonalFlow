// SPDX-License-Identifier: EUPL-1.2
/**
 * What the assistant guide reached (Story 93.7), as pure data: the latest
 * connect result, or the copyable setup being shown. The onboarding guide
 * writes it to step 2's session; Settings ignores it.
 */
import type { AssistantEntry } from './assistantEntries';
import type { ConnectResultView } from './assistantConnectResult';
import { connectableHostId } from './useAssistantConnect';
import { copyableSetupHostId } from './copyableSetupContent';

export type AssistantGuideOutcomeKind = 'connected' | 'failed' | 'handSetup';

export interface AssistantGuideOutcome {
  kind: AssistantGuideOutcomeKind;
  /** The host connected, or the host the copyable setup watches. */
  hostId: string;
  /** The assistant's display name. */
  name: string;
  /** Connected, but the skills step failed. */
  skillsFailed: boolean;
  /** The ChatGPT desktop app (the approval dialog's Codex sentence). */
  sharesWithCodex: boolean;
  /** Other or a not-verified entry (the dialog's "not tested" sentence). */
  untested: boolean;
}

const entryFlags = (entry: AssistantEntry) => ({
  sharesWithCodex: entry.labelHostId === 'chatgpt-desktop',
  untested: entry.untested,
});

/** The outcome of one connect (or register-only) result. */
export function connectOutcome(
  entry: AssistantEntry,
  view: ConnectResultView,
  name: string
): AssistantGuideOutcome | null {
  const hostId = connectableHostId(entry);
  if (!hostId) return null;
  return {
    kind: view.failed ? 'failed' : 'connected',
    hostId,
    name,
    skillsFailed: view.rows.some(
      (row) => row.id === 'skills' && row.state === 'failed'
    ),
    ...entryFlags(entry),
  };
}

/**
 * The outcome of showing the copyable setup; `null` for a named host with no
 * rendered configuration (there is no grant to watch).
 */
export function handSetupOutcome(
  entry: AssistantEntry,
  name: string
): AssistantGuideOutcome | null {
  const hostId = copyableSetupHostId(entry);
  if (!hostId) return null;
  return {
    kind: 'handSetup',
    hostId,
    name,
    skillsFailed: false,
    ...entryFlags(entry),
  };
}
