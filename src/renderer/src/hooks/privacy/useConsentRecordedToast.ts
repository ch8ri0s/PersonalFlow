// SPDX-License-Identifier: EUPL-1.2
/**
 * useConsentRecordedToast — Story 62.2 AC8
 *
 * Announces "your consent was recorded, see it at <audit log path>" after a
 * connect that followed an actual grant, and stays silent otherwise.
 *
 * The guard is the point. `gmail:oauth:completed` (and likewise
 * `outlook:oauth:completed`) fires for every OAuth completion — including `handleGmailReauth` and a grandfathered user
 * reconnecting, neither of which writes a consent record. Announcing an audit
 * entry for those is exactly the dishonesty Epic 62 exists to remove, so the
 * toast is gated on a marker the consent gate sets only once `grantConsent`
 * resolved.
 */
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '../app/useToast';
import {
  consumePendingOAuthConsentGrant,
  noteCompletedOAuthAttempt,
} from './pendingConsentGrant';
import { isAsyncOAuthIntegration } from '../../utils/integrationServiceMapping';

/** Fires at most once per grant, for the integration that was granted. */
export function useConsentRecordedToast(): (
  integrationType: string,
  oauthAttemptId?: string
) => void {
  const toast = useToast();
  const { t } = useTranslation();

  return useCallback(
    (integrationType: string, oauthAttemptId?: string) => {
      if (isAsyncOAuthIntegration(integrationType)) {
        if (!oauthAttemptId) return;
        if (!consumePendingOAuthConsentGrant(integrationType, oauthAttemptId)) {
          // Possibly ahead of its marker (silent redirect): a grant that
          // follows replays this confirmation; anything else stays silent.
          noteCompletedOAuthAttempt(integrationType, oauthAttemptId);
          return;
        }
      }
      toast.success(t('settings.consentDialog.consentRecordedTitle'), {
        description: t('settings.consentDialog.consentRecordedDescription', {
          path: t('settings.consentDialog.auditLogPath'),
        }),
      });
    },
    [toast, t]
  );
}

export default useConsentRecordedToast;
