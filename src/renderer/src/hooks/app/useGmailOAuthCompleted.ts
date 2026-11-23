// SPDX-License-Identifier: EUPL-1.2
/**
 * useGmailOAuthCompleted — subscribe to the main-process OAuth outcome.
 *
 * The Gmail loopback flow completes in the main process (RFC 8252), so
 * clicking "Connect" only opens the browser — the real completion lands
 * seconds later with no return value the renderer can await. Without this
 * bridge the UI stays stuck on the stale "not connected" snapshot.
 *
 * DW-201 — a denial, failed callback or (DW-277) a sign-in with no callback
 * before the loopback window closed arrives as `gmail:oauth:failed`. It
 * gets an error toast, drops the attempt's consent marker, and is published so
 * route-level connect flows stop waiting.
 *
 * DW-310 — an attempt a newer Connect replaced arrives with
 * `GMAIL_OAUTH_REPLACED`: only its marker is dropped. It gets no toast and is
 * not published — the user's newer attempt is still running, and a status
 * re-read would clear that attempt's `loading`.
 *
 * Mounted once at the application root so route changes cannot miss the
 * outcome. Each attempt (keyed by its OAuth `state`) is handled once, whether
 * it completed or failed. Route-level status hooks subscribe to the normalized
 * store below this bridge.
 */
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { logger } from '../../utils/logger';
import {
  GMAIL_OAUTH_FAILED_EVENT,
  GMAIL_OAUTH_REPLACED_CODE,
  GMAIL_OAUTH_TIMEOUT_CODE,
} from '../../../../shared/ipcChannelAllowlist';
import { useToast } from './useToast';
import { useConsentRecordedToast } from '../privacy/useConsentRecordedToast';
import { discardPendingOAuthConsentGrant } from '../privacy/pendingConsentGrant';
import { consentRefusalMessage } from '../../utils/consentRefusalMessage';
import {
  publishGmailOAuthCompletion,
  publishGmailOAuthFailure,
} from './gmailOAuthCompletionStore';

interface GmailOAuthFailedPayload {
  integration_id?: string;
  oauth_state?: string;
  error?: string;
  code?: string;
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

        handledAttemptsRef.current.add(data.oauth_state);
        discardPendingOAuthConsentGrant('gmail', data.oauth_state);
        if (data.code === GMAIL_OAUTH_REPLACED_CODE) {
          logger.info('Gmail OAuth attempt replaced by a newer Connect');
          return;
        }
        logger.warn('Gmail OAuth failed (loopback)', { code: data.code });
        // `error` is main-process English: show translated copy only.
        // DW-277 — a closed Google tab ends as a timeout with its own copy.
        const description =
          data.code === GMAIL_OAUTH_TIMEOUT_CODE
            ? t('companies.gmailSignInTimedOut')
            : (consentRefusalMessage(data.code, t) ??
              t('companies.integrationConnectionFailed'));
        toast.error(t('companies.failedToConnect', { service: 'Gmail' }), {
          description,
        });
        publishGmailOAuthFailure({
          integrationId: data.integration_id ?? '',
          oauthAttemptId: data.oauth_state,
          error: data.error ?? '',
          ...(data.code ? { code: data.code } : {}),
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
