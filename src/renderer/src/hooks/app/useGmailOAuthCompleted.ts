// SPDX-License-Identifier: EUPL-1.2
/**
 * useGmailOAuthCompleted — subscribe to the main-process OAuth completion.
 *
 * The Gmail loopback flow completes in the main process (RFC 8252), so
 * clicking "Connect" only opens the browser — the real completion lands
 * seconds later with no return value the renderer can await. Without this
 * bridge the UI stays stuck on the stale "not connected" snapshot.
 *
 * Mounted once at the application root so route changes cannot miss the
 * completion. Consent confirmation is correlated by OAuth `state`; route-level
 * status hooks subscribe to the normalized completion store below this bridge.
 */
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { logger } from '../../utils/logger';
import { useToast } from './useToast';
import { useConsentRecordedToast } from '../privacy/useConsentRecordedToast';
import { publishGmailOAuthCompletion } from './gmailOAuthCompletionStore';

export function useGmailOAuthCompleted(): void {
  const toast = useToast();
  const { t } = useTranslation();
  const confirmConsentRecorded = useConsentRecordedToast();
  const handledAttemptsRef = useRef(new Set<string>());

  useEffect(() => {
    const unsubscribe = globalThis.kg?.on?.(
      'gmail:oauth:completed',
      (data?: {
        integration_id?: string;
        email?: string;
        oauth_state?: string;
      }) => {
        logger.info('Gmail OAuth completed (loopback)', {
          hasEmail: Boolean(data?.email),
        });
        if (
          !data?.integration_id ||
          !data.email ||
          !data.oauth_state ||
          handledAttemptsRef.current.has(data.oauth_state)
        ) {
          if (!data?.oauth_state) {
            logger.error('Gmail OAuth completion missing attempt identity');
          }
          return;
        }

        handledAttemptsRef.current.add(data.oauth_state);
        toast.success(
          t('companies.integrationConnected', { service: 'Gmail' }),
          { description: t('companies.integrationSetupSuccess') }
        );
        confirmConsentRecorded('gmail', data.oauth_state);
        publishGmailOAuthCompletion({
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

export default useGmailOAuthCompleted;
