// SPDX-License-Identifier: EUPL-1.2
/**
 * useGmailOAuthCompleted — subscribe to the main-process OAuth outcome.
 *
 * The Gmail loopback flow completes in the main process (RFC 8252), so
 * clicking "Connect" only opens the browser — the real completion lands
 * seconds later with no return value the renderer can await. Without this
 * bridge the UI stays stuck on the stale "not connected" snapshot.
 *
 * DW-201 — a denial, failed callback or timeout arrives as
 * `gmail:oauth:failed`. It gets an error toast, drops the attempt's consent
 * marker (or bars one that has not been set yet), and is published so
 * route-level connect flows stop waiting. A `stale` failure (Disconnect
 * cancelled the attempt, or a newer attempt replaced it) gets no toast: the
 * user did not just fail to connect.
 *
 * Mounted once at the application root so route changes cannot miss the
 * outcome. Each attempt (keyed by its OAuth `state`) is handled once, whether
 * it completed or failed. Route-level status hooks subscribe to the normalized
 * store below this bridge.
 */
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { logger } from '../../utils/logger';
import { GMAIL_OAUTH_FAILED_EVENT } from '../../../../shared/ipcChannelAllowlist';
import { useToast } from './useToast';
import { useConsentRecordedToast } from '../privacy/useConsentRecordedToast';
import { discardPendingOAuthConsentGrant } from '../privacy/pendingConsentGrant';
import { oauthFailureMessage } from '../../utils/consentRefusalMessage';
import {
  publishGmailOAuthCompletion,
  publishGmailOAuthFailure,
} from './gmailOAuthCompletionStore';

interface GmailOAuthFailedPayload {
  integration_id?: string;
  oauth_state?: string;
  error?: string;
  code?: string;
  stale?: boolean;
}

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
    const unsubscribeFailed = globalThis.kg?.on?.(
      GMAIL_OAUTH_FAILED_EVENT,
      (data?: GmailOAuthFailedPayload) => {
        if (!data?.oauth_state) {
          logger.error('Gmail OAuth failure missing attempt identity');
          return;
        }
        if (handledAttemptsRef.current.has(data.oauth_state)) return;

        const stale = data.stale === true;
        logger.warn('Gmail OAuth failed (loopback)', {
          code: data.code,
          stale,
        });
        handledAttemptsRef.current.add(data.oauth_state);
        discardPendingOAuthConsentGrant('gmail', data.oauth_state);
        if (!stale) {
          // `error` is main-process English: show translated copy only.
          toast.error(t('companies.failedToConnect', { service: 'Gmail' }), {
            description:
              oauthFailureMessage(data.code, t) ??
              t('companies.integrationConnectionFailed'),
          });
        }
        publishGmailOAuthFailure({
          integrationId: data.integration_id ?? '',
          oauthAttemptId: data.oauth_state,
          error: data.error ?? '',
          ...(data.code ? { code: data.code } : {}),
          ...(stale ? { stale: true } : {}),
        });
      }
    );
    return () => {
      unsubscribe?.();
      unsubscribeFailed?.();
    };
  }, [confirmConsentRecorded, toast, t]);
}

export default useGmailOAuthCompleted;
