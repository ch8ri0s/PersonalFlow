// SPDX-License-Identifier: EUPL-1.2
/**
 * activityErrorMessage — DW-280.
 *
 * Text for a failed activity. A consent refusal (`CONSENT_REQUIRED` /
 * `CONSENT_UNAVAILABLE`, carried as `errorCode`) shows the translated consent
 * copy, never the backend English in `errorMessage`. Any other failure keeps
 * its error text, or `activity.failed` when there is none.
 */
import { consentRefusalMessage } from '../../utils/consentRefusalMessage';
import type { ActivityItem } from '../../hooks/activity/useActivityCenter';

type Translate = (key: string) => string;

/** The translated consent copy for the activity's code, or `null`. */
export function activityConsentMessage(
  activity: Pick<ActivityItem, 'errorCode'>,
  t: Translate
): string | null {
  return consentRefusalMessage(activity.errorCode ?? undefined, t);
}

/**
 * The failure text the expanded step list shows under the failed step, or
 * `null` — read by the card so the consent message is never shown twice
 * (DW-321).
 */
export function activityStepFailureText(
  activity: Pick<ActivityItem, 'status' | 'errorCode' | 'errorMessage'>,
  t: Translate
): string | null {
  if (activity.status !== 'failed') return null;
  return activityConsentMessage(activity, t) ?? activity.errorMessage;
}

export function activityErrorMessage(
  activity: Pick<ActivityItem, 'errorCode' | 'errorMessage'>,
  t: Translate
): string {
  return (
    activityConsentMessage(activity, t) ||
    activity.errorMessage ||
    t('activity.failed')
  );
}
