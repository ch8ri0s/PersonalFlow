// SPDX-License-Identifier: EUPL-1.2
/**
 * useGmailOAuthCompleted — subscribe to the main-process OAuth completion.
 *
 * The Gmail loopback flow completes in the main process (RFC 8252), so
 * clicking "Connect" only opens the browser — the real completion lands
 * seconds later with no return value the renderer can await. Without this
 * bridge the UI stays stuck on the stale "not connected" snapshot.
 *
 * `confirmConsentRecorded` runs after the refresh so a connect that followed a
 * fresh grant can confirm its audit entry (Story 62.2 AC8); it is silent for
 * reauth and grandfathered reconnects.
 */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { logger } from '../../utils/logger';
import { useToast } from './useToast';

interface GmailOAuthCompletedOptions {
  loadGmailStatus: () => Promise<void>;
  confirmConsentRecorded: (integrationType: string) => void;
}

export function useGmailOAuthCompleted({
  loadGmailStatus,
  confirmConsentRecorded,
}: GmailOAuthCompletedOptions): void {
  const toast = useToast();
  const { t } = useTranslation();

  useEffect(() => {
    const unsubscribe = globalThis.kg?.on?.(
      'gmail:oauth:completed',
      (data?: { integration_id?: string; email?: string }) => {
        logger.info('Gmail OAuth completed (loopback) — refreshing status', {
          hasEmail: Boolean(data?.email),
        });
        loadGmailStatus()
          .then(() => {
            toast.success(
              t('companies.integrationConnected', { service: 'Gmail' }),
              { description: t('companies.integrationSetupSuccess') }
            );
            confirmConsentRecorded('gmail');
          })
          .catch((error) => {
            logger.error('Failed to refresh Gmail status after OAuth:', {
              error: error instanceof Error ? error.message : String(error),
            });
          });
      }
    );
    return () => {
      unsubscribe?.();
    };
  }, [loadGmailStatus, confirmConsentRecorded, toast, t]);
}

export default useGmailOAuthCompleted;
