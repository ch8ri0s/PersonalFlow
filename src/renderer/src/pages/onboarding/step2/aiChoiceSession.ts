// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 2's session store (Story 93.7, UX-DR35): what the onboarding guides
 * reached in this renderer session. Module state, like step 1's
 * (`waysInSession`): it survives Back and route changes, and a relaunch
 * starts a fresh renderer with nothing visited.
 *
 * - `localAi.visited`: the local AI guide was opened (the row then shows the
 *   live AD-29 status as its result);
 * - `assistant`: the assistant guide's latest outcome (a connect result, or
 *   the copyable setup shown), or `null`; a failure never replaces an
 *   earlier outcome, and only a connection replaces a connection.
 *
 * The onboarding guides write it; step 2 reads it. It is also the seam the
 * graph helper nodes (93.8) and step 3's tiles (93.9) read.
 */
import { useSyncExternalStore } from 'react';
import type { AssistantGuideOutcome } from '../../../components/assistant/assistantGuideOutcome';

export interface AiChoiceSession {
  localAi: { visited: boolean };
  assistant: AssistantGuideOutcome | null;
}

const fresh = (): AiChoiceSession => ({
  localAi: { visited: false },
  assistant: null,
});

// Replaced (never mutated) on every write, so `useSyncExternalStore` sees a
// stable reference between writes.
let snapshot: AiChoiceSession = fresh();
const listeners = new Set<() => void>();

const write = (next: AiChoiceSession) => {
  snapshot = next;
  listeners.forEach((listener) => listener());
};

export function getAiChoiceSession(): AiChoiceSession {
  return snapshot;
}

/** The local AI guide was opened. A repeat visit writes nothing. */
export function markLocalAiVisited(): void {
  if (snapshot.localAi.visited) return;
  write({ ...snapshot, localAi: { visited: true } });
}

/**
 * The assistant guide's latest outcome. A failure never replaces what an
 * earlier outcome reached (a pending hand setup keeps its Approve), and a
 * connection is replaced only by another connection (a copyable setup
 * opened afterwards keeps it): Back never undoes work.
 */
export function setAssistantOutcome(outcome: AssistantGuideOutcome): void {
  const current = snapshot.assistant;
  if (current && outcome.kind === 'failed') return;
  if (current?.kind === 'connected' && outcome.kind !== 'connected') return;
  write({ ...snapshot, assistant: outcome });
}

/** Nothing visited (tests; a relaunch gets this for free). */
export function resetAiChoiceSession(): void {
  write(fresh());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const getSnapshot = () => snapshot;

/** The step-2 session; re-renders on each write. */
export function useAiChoiceSession(): AiChoiceSession {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
