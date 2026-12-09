// SPDX-License-Identifier: EUPL-1.2
/**
 * Onboarding status — the single reader (AD-32, Story 93.1).
 *
 * A leaf module: it imports only types, so the pre-init
 * early IPC handler (`earlyHandlers.ts`) can call it without pulling in the
 * UserService graph. `UserService.getOnboardingStatus` delegates here too, so
 * both paths return the same payload for the same stored properties.
 */
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type { OnboardingStatusPayload } from '../../../types/services/user.types';

/** The three onboarding steps (welcome, ask your contacts, setup complete). */
export const ONBOARDING_STEP_COUNT = 3;

/**
 * The onboarding status payload. `completed` is kept for existing callers
 * (additive change); `step` is always 1–3 — the step to resume at.
 */
export type OnboardingStatus = OnboardingStatusPayload;
export type OnboardingState = OnboardingStatus['state'];

/** The two stored `User.properties` fields the status derives from. */
export interface StoredOnboardingFields {
  completed?: unknown;
  step?: unknown;
}

const NOT_STARTED: OnboardingStatus = {
  state: 'not_started',
  step: 1,
  completed: false,
};

/**
 * Derive the status from the stored fields:
 * - `onboarding_completed` truthy (1 / true) → `completed`, step 3;
 * - else a stored `onboarding_step` of 1–3 → `in_progress` at that step;
 * - anything else (missing, 0, out of range, wrong type) → `not_started`, step 1.
 *
 * Old writers only ever stored step 1 uncompleted (or `(2, true)` on
 * completion), so legacy values map as-is.
 */
export function deriveOnboardingStatus(
  fields: StoredOnboardingFields | null | undefined
): OnboardingStatus {
  if (!fields) return { ...NOT_STARTED };
  if (fields.completed === 1 || fields.completed === true) {
    return { state: 'completed', step: ONBOARDING_STEP_COUNT, completed: true };
  }
  const { step } = fields;
  if (
    typeof step === 'number' &&
    Number.isInteger(step) &&
    step >= 1 &&
    step <= ONBOARDING_STEP_COUNT
  ) {
    return { state: 'in_progress', step, completed: false };
  }
  return { ...NOT_STARTED };
}

const READ_ONBOARDING_SQL = `
  SELECT json_extract(properties, '$.onboarding_completed') AS completed,
         json_extract(properties, '$.onboarding_step') AS step
  FROM entities
  WHERE type = 'User'
    AND json_extract(properties, '$.username') = 'admin'
    AND is_current = 1
  LIMIT 1
`;

/**
 * Read the local admin user's onboarding status. Throws on a database error;
 * callers decide the fallback (the early handler answers `not_started`).
 */
export async function readOnboardingStatus(
  db: Pick<IDatabaseAccess, 'all'>
): Promise<OnboardingStatus> {
  // An explicit empty params list: some adapters bind `undefined` as a value.
  const rows = await db.all<{ completed: unknown; step: unknown }>(
    READ_ONBOARDING_SQL,
    []
  );
  return deriveOnboardingStatus(rows[0]);
}
