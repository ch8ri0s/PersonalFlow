// SPDX-License-Identifier: EUPL-1.2
import type { RelationshipStrength } from '../../ipc/operations/strengthOperations';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/**
 * Story 11.2: the human-readable "why" behind a score, built only from the
 * stored components ("last met 3 days ago, 14 interactions this year").
 * Pure: the caller supplies `t`.
 */
export function buildStrengthReasons(
  strength: RelationshipStrength,
  t: Translate
): string[] {
  const reasons: string[] = [];

  if (strength.daysSinceLast === null) {
    reasons.push(t('relationshipStrength.reasons.neverInteracted'));
  } else if (strength.daysSinceLast === 0) {
    reasons.push(t('relationshipStrength.reasons.lastToday'));
  } else {
    reasons.push(
      t('relationshipStrength.reasons.lastDays', {
        count: strength.daysSinceLast,
      })
    );
  }

  if (strength.interactions12m > 0) {
    reasons.push(
      t('relationshipStrength.reasons.interactions', {
        count: strength.interactions12m,
      })
    );
  }
  if (strength.mix > 0) {
    reasons.push(t('relationshipStrength.reasons.bothChannels'));
  }
  if (strength.meetingCount > 0) {
    reasons.push(
      t('relationshipStrength.reasons.meetings', {
        count: strength.meetingCount,
      })
    );
  }
  return reasons;
}
