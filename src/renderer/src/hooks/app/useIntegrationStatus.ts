// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { logger } from '../../utils/logger';
import { useToast } from './useToast';
import type { IntegrationStatus } from '../../components/settings/types';
import { appleSyncClient, settingsClient } from '../../ipc/clients';
import {
  fetchCalendarStatus,
  fetchLinkedinStatus,
  fetchMacContactsStatus,
  invokeConnectChannel,
  invokeRefreshChannel,
} from './integrationStatusChannels';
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

  const toast = useToast();
  const { t } = useTranslation();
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
          toast.error(t('companies.gmailSessionExpired'), {
            description: t('companies.gmailSessionExpiredDescription'),
          });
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
  }, [toast, t]);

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
      refreshConsents(),
      loadConsentSeal(),
    ]);
  }, [
    loadGmailStatus,
    loadLinkedinStatus,
    loadMacContactsStatus,
    loadCalendarStatus,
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
    },
    [
      loadGmailStatus,
      loadLinkedinStatus,
      loadMacContactsStatus,
      loadCalendarStatus,
    ]
  );

  const clearStatusFor = useCallback((serviceId: string): void => {
    if (serviceId === 'gmail') setGmailStatus({ connected: false });
    else if (serviceId === 'linkedin') setLinkedinStatus({ connected: false });
    else if (serviceId === 'macContacts')
      setMacContactsStatus({ connected: false });
    else if (serviceId === 'calendar') setCalendarStatus({ connected: false });
  }, []);

  // Mac Contacts uses TCC permissions — macOS doesn't let us revoke those
  // programmatically, so we disconnect at the app level. The service clears
  // the connection flag, all apple_sync_state rows, and import settings in
  // one transaction; the user can fully revoke TCC via System Settings →
  // Privacy & Security.
  const handleAppleContactsDisconnect = useCallback(async (): Promise<{
    success: boolean;
    error?: string;
  }> => {
    const disconnectResult = await appleSyncClient.disconnect();
    if (!disconnectResult.success) {
      return {
        success: false,
        error:
          disconnectResult.error ||
          t('companies.integrationDisconnectionFailed'),
      };
    }
    return { success: true };
  }, [t]);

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
        // Gmail authorizes asynchronously via the RFC 8252 loopback flow: at
        // this point the browser has only just opened and the account is still
        // "pending", so a success toast here would be premature and misleading.
        // The `gmail:oauth:completed` subscription fires the real success toast
        // once authorization actually lands.
        if (serviceId !== 'gmail') {
          toast.success(
            t('companies.integrationConnected', { service: serviceId }),
            { description: t('companies.integrationSetupSuccess') }
          );
        }
        if (serviceId === 'gmail') {
          const oauthAttemptId = (
            result.data as { state?: unknown } | undefined
          )?.state;
          if (
            typeof oauthAttemptId !== 'string' ||
            oauthAttemptId.trim().length === 0
          ) {
            throw new Error('Gmail OAuth start returned no attempt identity');
          }
          return { oauthAttemptId };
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
        const result =
          serviceId === 'macContacts'
            ? await handleAppleContactsDisconnect()
            : await globalThis.kg.invoke(`${serviceId}:disconnect`, {});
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
    [handleAppleContactsDisconnect, clearStatusFor, toast, t]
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

  const gmailStatusWithConsent = useMemo(
    () =>
      applyConsentBlocked(
        gmailStatus,
        'gmail',
        consents,
        consentSealPresent,
        consentReadError !== null || consentSealReadFailed
      ),
    [
      gmailStatus,
      consents,
      consentSealPresent,
      consentReadError,
      consentSealReadFailed,
    ]
  );
  const macContactsStatusWithConsent = useMemo(
    () =>
      applyConsentBlocked(
        macContactsStatus,
        'macContacts',
        consents,
        consentSealPresent,
        consentReadError !== null || consentSealReadFailed
      ),
    [
      macContactsStatus,
      consents,
      consentSealPresent,
      consentReadError,
      consentSealReadFailed,
    ]
  );

  return {
    gmailStatus: gmailStatusWithConsent,
    linkedinStatus,
    macContactsStatus: macContactsStatusWithConsent,
    calendarStatus,
    connectIntegration,
    disconnectIntegration,
    refreshIntegration,
    loadAllStatuses,
  };
};
