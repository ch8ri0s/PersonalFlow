// SPDX-License-Identifier: EUPL-1.2
/**
 * useOutlookOAuthCompleted — subscribe to the main-process Outlook OAuth
 * completion (Story 54.1), the twin of `useGmailOAuthCompleted`.
 *
 * The Outlook loopback flow completes in the main process (RFC 8252), so
 * clicking "Connect" only opens the browser — the real completion lands later
 * with no return value the renderer can await.
 *
 * Mounted once at the application root so a route change cannot miss the
 * completion. Each attempt (keyed by its OAuth `state`) is handled once: the
 * success toast, the consent-recorded confirmation correlated by `state`, and
 * a publish to the completion store that the Outlook status slice reloads on.
 */
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { logger } from '../../utils/logger';
import { OUTLOOK_OAUTH_COMPLETED_EVENT } from '../../../../shared/ipcChannelAllowlist';
import { useToast } from './useToast';
import { useConsentRecordedToast } from '../privacy/useConsentRecordedToast';
import { publishOutlookOAuthCompletion } from './outlookOAuthCompletionStore';

interface OutlookOAuthCompletedPayload {
  integration_id?: string;
  email?: string;
  oauth_state?: string;
}

export function useOutlookOAuthCompleted(): void {
  const toast = useToast();
  const { t } = useTranslation();
  const confirmConsentRecorded = useConsentRecordedToast();
  const handledAttemptsRef = useRef(new Set<string>());

  useEffect(() => {
    const unsubscribe = globalThis.kg?.on?.(
      OUTLOOK_OAUTH_COMPLETED_EVENT,
      (data?: OutlookOAuthCompletedPayload) => {
        logger.info('Outlook OAuth completed (loopback)', {
          hasEmail: Boolean(data?.email),
        });
        if (
          !data?.integration_id ||
          !data.email ||
          !data.oauth_state ||
          handledAttemptsRef.current.has(data.oauth_state)
        ) {
          if (!data?.oauth_state) {
            logger.error('Outlook OAuth completion missing attempt identity');
          }
          return;
        }

        handledAttemptsRef.current.add(data.oauth_state);
        toast.success(
          t('settings.integrationServices.outlook.connectedToast', {
            email: data.email,
          })
        );
        confirmConsentRecorded('outlook', data.oauth_state);
        publishOutlookOAuthCompletion({
          integrationId: data.integration_id,
          email: data.email,
          oauthAttemptId: data.oauth_state,
        });
      }
    );
    return () => {
      unsubscribe?.();
    };
  }, [confirmConsentRecorded, toast, t]);
}

export default useOutlookOAuthCompleted;
