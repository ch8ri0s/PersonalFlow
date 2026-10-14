// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { logger } from '../../utils/logger';
import { useToast } from './useToast';
import type { IntegrationStatus } from '../../components/settings/types';
import { settingsClient } from '../../ipc/clients';
import {
  fetchCalendarStatus,
  fetchLinkedinStatus,
  fetchMacContactsStatus,
  invokeConnectChannel,
  invokeDisconnectChannel,
  invokeRefreshChannel,
  isAsyncOAuthService,
} from './integrationStatusChannels';
import { useOutlookIntegrationStatus } from './useOutlookIntegrationStatus';
import { useConsent } from '../useConsent';
import { deriveConsentBlockReason } from '../../utils/consentBlocked';
import { lookupIntegrationType } from '../../utils/integrationServiceMapping';
import { CONSENT_BACKFILL_SEAL_KEY } from '../../../../services/kg/privacy/consentInterlock';
import { subscribeToGmailOAuthCompletion } from './gmailOAuthCompletionStore';

interface UseIntegrationStatusReturn {
  gmailStatus: IntegrationStatus | null;
  linkedinStatus: IntegrationStatus | null;
  macContactsStatus: IntegrationStatus | null;
  calendarStatus: IntegrationStatus | null;
  outlookStatus: IntegrationStatus | null;
  connectIntegration: (
    serviceId: string
  ) => Promise<void | { oauthAttemptId: string }>;
  disconnectIntegration: (serviceId: string) => Promise<void>;
  refreshIntegration: (serviceId: string) => Promise<void>;
  loadAllStatuses: () => Promise<void>;
}

/**
 * Hook for managing integration statuses
 * Handles OAuth connections, disconnections, and status management for integrations
 */

/** Story 62.6 — stamp consentBlocked from the consent list (module-level to
 * keep useIntegrationStatus under its function-size baseline). */
function applyConsentBlocked(
  status: IntegrationStatus | null,
  serviceId: string,
  consents: ReturnType<typeof useConsent>['consents'],
  sealPresent: boolean,
  readFailed: boolean
): IntegrationStatus | null {
  if (!status) return status;
  const integrationType = lookupIntegrationType(serviceId);
  const record = integrationType
    ? consents.find((c) => c.integrationType === integrationType)
    : undefined;
  const consentBlockReason = deriveConsentBlockReason({
    consent: record,
    sealPresent,
    readFailed,
  });
  return {
    ...status,
    consentBlocked: consentBlockReason !== undefined,
    consentBlockReason,
  };
}

/** The consent inputs every consent-gated card is stamped from. */
interface ConsentBlockInputs {
  consents: ReturnType<typeof useConsent>['consents'];
  sealPresent: boolean;
  readFailed: boolean;
}

/** Memoised {@link applyConsentBlocked} for one service's status. */
function useConsentBlockedStatus(
  status: IntegrationStatus | null,
  serviceId: string,
  { consents, sealPresent, readFailed }: ConsentBlockInputs
): IntegrationStatus | null {
  return useMemo(
    () =>
      applyConsentBlocked(status, serviceId, consents, sealPresent, readFailed),
    [status, serviceId, consents, sealPresent, readFailed]
  );
}

/**
 * The OAuth `state` an async-OAuth connect (Gmail, Outlook) returned — the
 * id that correlates the later `*:oauth:completed` event. Throws when absent.
 */
function requireOAuthAttemptId(serviceId: string, data: unknown): string {
  const oauthAttemptId = (data as { state?: unknown } | undefined)?.state;
  if (
    typeof oauthAttemptId !== 'string' ||
    oauthAttemptId.trim().length === 0
  ) {
    throw new Error(`${serviceId} OAuth start returned no attempt identity`);
  }
  return oauthAttemptId;
}

export const useIntegrationStatus = (): UseIntegrationStatusReturn => {
  const [gmailStatus, setGmailStatus] = useState<IntegrationStatus | null>(
    null
  );
  const [linkedinStatus, setLinkedinStatus] =
    useState<IntegrationStatus | null>(null);
  const [macContactsStatus, setMacContactsStatus] =
    useState<IntegrationStatus | null>(null);
  const [calendarStatus, setCalendarStatus] =
    useState<IntegrationStatus | null>(null);
  const { outlookStatus, loadOutlookStatus, clearOutlookStatus } =
    useOutlookIntegrationStatus();

  const toast = useToast();
  const { t } = useTranslation();
  // Keep toast/i18n out of loadGmailStatus deps — a new `t` identity on
  // language change must not re-key loadAllStatuses (which remounted Settings
  // and closed the consent disclosure). Mirror useSettings' tRef pattern.
  const tRef = useRef(t);
  tRef.current = t;
  const toastRef = useRef(toast);
  toastRef.current = toast;
  // Story 62.6 AC4/AC5 — consentBlocked comes from the consent record, never
  // from OAUTH_REAUTH_REQUIRED or IntegrationStatus.error.
  const {
    consents,
    error: consentReadError,
    refresh: refreshConsents,
  } = useConsent();
  const [consentSealPresent, setConsentSealPresent] = useState(false);
  const [consentSealReadFailed, setConsentSealReadFailed] = useState(false);
  const gmailLoadIdRef = useRef(0);

  const loadConsentSeal = useCallback(async () => {
    try {
      const result = await settingsClient.get({
        key: CONSENT_BACKFILL_SEAL_KEY,
      });
      if (!result.success) {
        setConsentSealReadFailed(true);
        return;
      }
      setConsentSealPresent(result.data === true);
      setConsentSealReadFailed(false);
    } catch {
      setConsentSealReadFailed(true);
    }
  }, []);

  const loadGmailStatus = useCallback(async () => {
    const loadId = ++gmailLoadIdRef.current;
    try {
      logger.debug('Loading Gmail status');

      const result = await globalThis.kg.invoke('gmail:getStatus', {});

      if (result.success && result.data) {
        const data = result.data;
        const status: IntegrationStatus = {
          connected: data.connected,
          authenticated: data.authenticated,
          email: data.email,
          lastSync: data.lastSync ? new Date(data.lastSync) : undefined,
        };
        logger.debug('Gmail status:', status);
        if (loadId !== gmailLoadIdRef.current) return true;
        setGmailStatus(status);

        if (data.connected && data.authenticated === false) {
          toastRef.current.error(
            tRef.current('companies.gmailSessionExpired'),
            {
              description: tRef.current(
                'companies.gmailSessionExpiredDescription'
              ),
            }
          );
        }
        return true;
      } else {
        logger.warn('Gmail status check failed:', result);
        return false;
      }
    } catch (error) {
      logger.error('Gmail status not available:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }, []);

  const loadLinkedinStatus = useCallback(async () => {
    const status = await fetchLinkedinStatus();
    if (status) setLinkedinStatus(status);
  }, []);

  const loadMacContactsStatus = useCallback(async () => {
    const status = await fetchMacContactsStatus();
    if (status) setMacContactsStatus(status);
  }, []);

  const loadCalendarStatus = useCallback(async () => {
    const status = await fetchCalendarStatus();
    if (status) setCalendarStatus(status);
  }, []);

  const loadAllStatuses = useCallback(async () => {
    await Promise.all([
      loadGmailStatus(),
      loadLinkedinStatus(),
      loadMacContactsStatus(),
      loadCalendarStatus(),
      loadOutlookStatus(),
      refreshConsents(),
      loadConsentSeal(),
    ]);
  }, [
    loadGmailStatus,
    loadLinkedinStatus,
    loadMacContactsStatus,
    loadCalendarStatus,
    loadOutlookStatus,
    refreshConsents,
    loadConsentSeal,
  ]);

  // ---- Per-service dispatch helpers (extracted to keep cognitive complexity
  //      of the three main useCallbacks ≤ 15, Sonar S3776). Channel calls live
  //      in integrationStatusChannels.ts; the helpers here close over state:
  //      reload a status, clear a status, or handle a service-specific edge
  //      case (Apple TCC, Gmail reauth). ----

  const reloadStatusFor = useCallback(
    async (serviceId: string): Promise<void> => {
      if (serviceId === 'gmail') {
        await loadGmailStatus();
        return;
      }
      if (serviceId === 'linkedin') return loadLinkedinStatus();
      if (serviceId === 'macContacts') return loadMacContactsStatus();
      if (serviceId === 'calendar') return loadCalendarStatus();
      if (serviceId === 'outlook') return loadOutlookStatus();
    },
    [
      loadGmailStatus,
      loadLinkedinStatus,
      loadMacContactsStatus,
      loadCalendarStatus,
      loadOutlookStatus,
    ]
  );

  const clearStatusFor = useCallback(
    (serviceId: string): void => {
      if (serviceId === 'gmail') setGmailStatus({ connected: false });
      else if (serviceId === 'linkedin')
        setLinkedinStatus({ connected: false });
      else if (serviceId === 'macContacts')
        setMacContactsStatus({ connected: false });
      else if (serviceId === 'calendar')
        setCalendarStatus({ connected: false });
      else if (serviceId === 'outlook') clearOutlookStatus();
    },
    [clearOutlookStatus]
  );

  // Gmail token revoked or expired — auto-trigger re-authentication.
  const handleGmailReauth = useCallback(async (): Promise<void> => {
    logger.info('Gmail token revoked, starting re-authentication');
    toast.info(t('companies.gmailReauthRequired'), {
      description: t('companies.gmailReauthDescription'),
    });

    const oauthResult = await globalThis.kg.invoke('gmail:startOAuth', {});
    if (!oauthResult.success) {
      throw new Error(
        oauthResult.error || t('companies.integrationConnectionFailed')
      );
    }
    await loadGmailStatus();
  }, [toast, t, loadGmailStatus]);

  // ---- Main callbacks — kept thin via the helpers above. ----

  const connectIntegration = useCallback(
    async (serviceId: string) => {
      try {
        const result = await invokeConnectChannel(serviceId);
        if (!result?.success) {
          if (serviceId === 'gmail' || serviceId === 'linkedin') {
            logger.error(`${serviceId} OAuth failed:`, result);
          }
          throw new Error(
            result?.error || t('companies.integrationConnectionFailed')
          );
        }
        await reloadStatusFor(serviceId);
        // Gmail and Outlook authorize asynchronously via the RFC 8252 loopback
        // flow: at this point the browser has only just opened and the account
        // is still "pending", so a success toast here would be premature and
        // misleading. The `*:oauth:completed` subscriptions fire the real
        // success toast once authorization actually lands.
        if (!isAsyncOAuthService(serviceId)) {
          toast.success(
            t('companies.integrationConnected', { service: serviceId }),
            { description: t('companies.integrationSetupSuccess') }
          );
        }
        if (isAsyncOAuthService(serviceId)) {
          return {
            oauthAttemptId: requireOAuthAttemptId(serviceId, result.data),
          };
        }
      } catch (error) {
        logger.error(`Failed to connect ${serviceId}:`, {
          error: error instanceof Error ? error.message : String(error),
        });
        toast.error(t('companies.failedToConnect', { service: serviceId }), {
          description:
            error instanceof Error
              ? error.message
              : t('companies.integrationCredentialCheckFailed'),
        });
        throw error;
      }
    },
    [reloadStatusFor, toast, t]
  );

  const disconnectIntegration = useCallback(
    async (serviceId: string) => {
      try {
        const result = await invokeDisconnectChannel(serviceId);
        if (!result.success) {
          throw new Error(
            result.error || t('companies.integrationDisconnectionFailed')
          );
        }
        clearStatusFor(serviceId);
        toast.success(
          t('companies.integrationDisconnected', { service: serviceId }),
          { description: t('companies.integrationRemoved') }
        );
      } catch (error) {
        logger.error(`Failed to disconnect ${serviceId}:`, {
          error: error instanceof Error ? error.message : String(error),
        });
        toast.error(t('companies.failedToDisconnect', { service: serviceId }), {
          description:
            error instanceof Error
              ? error.message
              : t('companies.unexpectedError'),
        });
        throw error;
      }
    },
    [clearStatusFor, toast, t]
  );

  const refreshIntegration = useCallback(
    async (serviceId: string) => {
      try {
        const result = await invokeRefreshChannel(serviceId);
        if (result.success) {
          await reloadStatusFor(serviceId);
          toast.success(
            t('companies.integrationRefreshed', { service: serviceId }),
            { description: t('companies.integrationStatusUpdated') }
          );
          return;
        }
        if (
          serviceId === 'gmail' &&
          result.error?.includes('OAUTH_REAUTH_REQUIRED')
        ) {
          await handleGmailReauth();
          return;
        }
        throw new Error(
          result.error || t('companies.integrationRefreshFailed')
        );
      } catch (error) {
        logger.error(`Failed to refresh ${serviceId}:`, {
          error: error instanceof Error ? error.message : String(error),
        });
        toast.error(t('companies.failedToRefresh', { service: serviceId }), {
          description:
            error instanceof Error
              ? error.message
              : t('companies.unexpectedError'),
        });
        throw error;
      }
    },
    [reloadStatusFor, handleGmailReauth, toast, t]
  );

  useEffect(
    () =>
      subscribeToGmailOAuthCompletion(() => {
        void loadGmailStatus().then((success) => {
          if (!success) {
            logger.error('Failed to refresh Gmail status after OAuth');
          }
        });
      }),
    [loadGmailStatus]
  );

  const consentInputs: ConsentBlockInputs = {
    consents,
    sealPresent: consentSealPresent,
    readFailed: consentReadError !== null || consentSealReadFailed,
  };

  return {
    gmailStatus: useConsentBlockedStatus(gmailStatus, 'gmail', consentInputs),
    linkedinStatus,
    macContactsStatus: useConsentBlockedStatus(
      macContactsStatus,
      'macContacts',
      consentInputs
    ),
    calendarStatus,
    outlookStatus: useConsentBlockedStatus(
      outlookStatus,
      'outlook',
      consentInputs
    ),
    connectIntegration,
    disconnectIntegration,
    refreshIntegration,
    loadAllStatuses,
  };
};
