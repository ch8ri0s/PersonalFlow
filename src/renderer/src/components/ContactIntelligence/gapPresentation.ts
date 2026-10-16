// SPDX-License-Identifier: EUPL-1.2
/**
 * Presentation rules shared by the Profile Gaps panel (Story 49.3/49.4) and
 * the "What to Fix" list (Story 49.5).
 */
import type {
  GapDispositionAction,
  GapSignalView,
} from '../../ipc/operations/intelligenceOperations';

/** Orphan groups the contact's other gaps under it (Design Principle 5). */
export function groupGaps(gaps: GapSignalView[]): {
  top: GapSignalView[];
  nested: GapSignalView[];
} {
  const orphan = gaps.find((g) => g.gapType === 'orphan');
  if (!orphan) return { top: gaps, nested: [] };
  return { top: [orphan], nested: gaps.filter((g) => g !== orphan) };
}

/** Key for a gap that left the list: a disposition names itself (Story 49.4). */
function resolvedKey(cause: GapDispositionAction | undefined): string {
  if (cause === 'dismiss') return 'gaps.announce.dismissed';
  if (cause === 'snooze') return 'gaps.announce.snoozed';
  return 'gaps.announce.resolved';
}

/** Announcement keys; a delta caused by a disposition names it (Story 49.4). */
export function announceKeys(cause: GapDispositionAction | undefined) {
  return {
    resolved: resolvedKey(cause),
    // An undo shows the gap again.
    appeared:
      cause === 'clear' ? 'gaps.announce.restored' : 'gaps.announce.appeared',
  };
}
