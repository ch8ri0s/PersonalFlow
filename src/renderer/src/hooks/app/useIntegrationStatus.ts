// SPDX-License-Identifier: EUPL-1.2
import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { logger } from '../../utils/logger';
import { useToast } from './useToast';
import type { IntegrationStatus } from '../../components/settings/types';
import { appleSyncClient, settingsClient } from '../../ipc/clients';

interface UseIntegrationStatusReturn {
  gmailStatus: IntegrationStatus | null;
  linkedinStatus: IntegrationStatus | null;
  macContactsStatus: IntegrationStatus | null;
  imessageStatus: IntegrationStatus | null;
  calendarStatus: IntegrationStatus | null;
  connectIntegration: (serviceId: string) => Promise<void>;
  disconnectIntegration: (serviceId: string) => Promise<void>;
  refreshIntegration: (serviceId: string) => Promise<void>;
  loadAllStatuses: () => Promise<void>;
}

/**
 * Hook for managing integration statuses
 * Handles OAuth connections, disconnections, and status management for integrations
 */

export const useIntegrationStatus = (): UseIntegrationStatusReturn => {
  const [gmailStatus, setGmailStatus] = useState<IntegrationStatus | null>(
    null
  );
  const [linkedinStatus, setLinkedinStatus] =
    useState<IntegrationStatus | null>(null);
  const [macContactsStatus, setMacContactsStatus] =
    useState<IntegrationStatus | null>(null);
  const [imessageStatus, setImessageStatus] =
    useState<IntegrationStatus | null>(null);
  const [calendarStatus, setCalendarStatus] =
    useState<IntegrationStatus | null>(null);

  const toast = useToast();
  const { t } = useTranslation();

  const loadGmailStatus = useCallback(async () => {
    try {
      logger.debug('Loading Gmail status');

      const result = await globalThis.kg.invoke('gmail:getStatus', {});

      if (result.success) {
        const data = result.data;
        const status: IntegrationStatus = {
          connected: data.connected,
          authenticated: data.authenticated,
          email: data.email,
          lastSync: data.lastSync ? new Date(data.lastSync) : undefined,
        };
        logger.debug('Gmail status:', status);
        setGmailStatus(status);

        if (data.connected && data.authenticated === false) {
          toast.error(t('companies.gmailSessionExpired'), {
            description: t('companies.gmailSessionExpiredDescription'),
          });
        }
      } else {
        logger.warn('Gmail status check failed:', result);
      }
    } catch (error) {
      logger.error('Gmail status not available:', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }, [toast, t]);

  const loadLinkedinStatus = useCallback(async () => {
    try {
      logger.debug('Loading LinkedIn status');

      const result = await globalThis.kg.invoke('linkedin:getStatus', {});

      if (result.success) {
        const data = result.data;
        const status: IntegrationStatus = {
          connected: data.connected,
          authenticated: data.authenticated,
          email: data.email,
          lastSync: data.lastSync ? new Date(data.lastSync) : undefined,
        };
        logger.debug('LinkedIn status:', status);
        setLinkedinStatus(status);
      } else {
        logger.warn('LinkedIn status check failed:', result);
      }
    } catch (error) {
      logger.error('LinkedIn status not available:', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }, []);

  const loadMacContactsStatus = useCallback(async () => {
    try {
      const result = await globalThis.kg.invoke('macContacts:getStatus', {});
      if (result.success) {
        // Load import stats from settings
        let lastImportAt: string | undefined;
        let lastImportStats:
          | {
              created: number;
              updated: number;
              conflicts: number;
              errors: number;
            }
          | undefined;

        try {
          const [importAtResult, statsResult] = await Promise.all([
            settingsClient.get({
              key: 'macContacts.lastImportAt',
            }),
            settingsClient.get({
              key: 'macContacts.lastImportStats',
            }),
          ]);
          if (importAtResult.success && importAtResult.data?.value) {
            lastImportAt = importAtResult.data.value as string;
          }
          if (statsResult.success && statsResult.data?.value) {
            const raw = statsResult.data.value;
            lastImportStats = typeof raw === 'string' ? JSON.parse(raw) : raw;
          }
        } catch (settingsErr) {
          logger.debug('Mac Contacts import settings not available:', {
            error:
              settingsErr instanceof Error
                ? settingsErr.message
                : String(settingsErr),
          });
        }

        setMacContactsStatus({
          connected: result.data.connected,
          lastSync: result.data.lastSync
            ? new Date(result.data.lastSync)
            : undefined,
          contactCount: result.data.contactCount,
          lastImportAt,
          lastImportStats,
        });
      }
    } catch (error) {
      logger.debug('Mac Contacts status not available:', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }, []);

  const loadIMessageStatus = useCallback(async () => {
    try {
      const result = await globalThis.kg.invoke('imessage:getStatus', {});
      if (result.success) {
        setImessageStatus({
          connected: result.data.connected,
          lastSync: result.data.lastSync
            ? new Date(result.data.lastSync)
            : undefined,
        });
      }
    } catch (error) {
      logger.debug('iMessage status not available:', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }, []);

  const loadCalendarStatus = useCallback(async () => {
    try {
      const result = await globalThis.kg.invoke('calendar:getStatus', {});
      if (result.success) {
        setCalendarStatus({
          connected: result.data.connected,
          lastSync: result.data.lastSyncAt
            ? new Date(result.data.lastSyncAt)
            : undefined,
        });
      }
    } catch (error) {
      logger.debug('Calendar status not available:', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }, []);

  const loadAllStatuses = useCallback(async () => {
    await Promise.all([
      loadGmailStatus(),
      loadLinkedinStatus(),
      loadMacContactsStatus(),
      loadIMessageStatus(),
      loadCalendarStatus(),
    ]);
  }, [
    loadGmailStatus,
    loadLinkedinStatus,
    loadMacContactsStatus,
    loadIMessageStatus,
    loadCalendarStatus,
  ]);

  // ---- Per-service dispatch helpers (extracted to keep cognitive complexity
  //      of the three main useCallbacks ≤ 15, Sonar S3776). Each helper closes
  //      over one concern: invoke a channel, reload a status, clear a status,
  //      or handle a service-specific edge case (Apple TCC, Gmail reauth). ----

  const invokeConnectChannel = useCallback(
    async (
      serviceId: string
    ): Promise<{ success: boolean; data?: unknown; error?: string }> => {
      if (serviceId === 'gmail') {
        logger.debug('Starting Gmail OAuth flow');

        return globalThis.kg.invoke('gmail:startOAuth', {});
      }
      if (serviceId === 'linkedin') {
        logger.debug('Starting LinkedIn OAuth flow');

        return globalThis.kg.invoke('linkedin:startOAuth', {});
      }
      if (serviceId === 'macContacts') {
        logger.debug('Requesting Apple Contacts permission');

        return globalThis.kg.invoke('macContacts:requestPermission', {});
      }
      if (serviceId === 'imessage') {
        // No interactive auth — probing status triggers the macOS Full Disk
        // Access requirement; reloadStatusFor then reflects whether it worked.
        logger.debug('Checking iMessage Full Disk Access');

        return globalThis.kg.invoke('imessage:getStatus', {});
      }
      if (serviceId === 'calendar') {
        logger.debug('Connecting Google Calendar');

        return globalThis.kg.invoke('calendar:connect', {});
      }

      return globalThis.kg.invoke(`${serviceId}:connect`, {});
    },
    []
  );

  const reloadStatusFor = useCallback(
    async (serviceId: string): Promise<void> => {
      if (serviceId === 'gmail') return loadGmailStatus();
      if (serviceId === 'linkedin') return loadLinkedinStatus();
      if (serviceId === 'macContacts') return loadMacContactsStatus();
      if (serviceId === 'imessage') return loadIMessageStatus();
      if (serviceId === 'calendar') return loadCalendarStatus();
    },
    [
      loadGmailStatus,
      loadLinkedinStatus,
      loadMacContactsStatus,
      loadIMessageStatus,
      loadCalendarStatus,
    ]
  );

  const clearStatusFor = useCallback((serviceId: string): void => {
    if (serviceId === 'gmail') setGmailStatus({ connected: false });
    else if (serviceId === 'linkedin') setLinkedinStatus({ connected: false });
    else if (serviceId === 'macContacts')
      setMacContactsStatus({ connected: false });
    else if (serviceId === 'imessage') setImessageStatus({ connected: false });
    else if (serviceId === 'calendar') setCalendarStatus({ connected: false });
  }, []);

  // Mac Contacts uses TCC permissions — macOS doesn't let us revoke those
  // programmatically, so we disconnect at the app level: clear the connection
  // flag + sync states + import settings. The user can fully revoke via System
  // Settings → Privacy & Security.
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
    const syncStates = await appleSyncClient.getSyncStates();
    if (syncStates.success && syncStates.data?.length) {
      for (const state of syncStates.data) {
        await appleSyncClient.deleteSyncState({ syncStateId: state.id });
      }
    }
    await Promise.all([
      settingsClient.update({ key: 'macContacts.lastImportAt', value: null }),
      settingsClient.update({
        key: 'macContacts.lastImportStats',
        value: null,
      }),
      settingsClient.update({
        key: 'macContacts.importDismissed',
        value: false,
      }),
    ]);
    return { success: true };
  }, [t]);

  const invokeRefreshChannel = useCallback(
    async (
      serviceId: string
    ): Promise<{ success: boolean; error?: string }> => {
      if (serviceId === 'gmail') {
        logger.debug('Forcing Gmail credential reload');

        return globalThis.kg.invoke('gmail:forceReloadCredentials', {});
      }
      if (serviceId === 'macContacts') {
        logger.debug('Refreshing Mac Contacts status');

        return globalThis.kg.invoke('macContacts:getStatus', {});
      }
      if (serviceId === 'imessage') {
        logger.debug('Refreshing iMessage status');

        return globalThis.kg.invoke('imessage:getStatus', {});
      }

      return globalThis.kg.invoke(`${serviceId}:refresh`);
    },
    []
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
    toast.success(t('companies.integrationConnected', { service: 'Gmail' }), {
      description: t('companies.integrationSetupSuccess'),
    });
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
        toast.success(
          t('companies.integrationConnected', { service: serviceId }),
          { description: t('companies.integrationSetupSuccess') }
        );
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
    [invokeConnectChannel, reloadStatusFor, toast, t]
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
    [invokeRefreshChannel, reloadStatusFor, handleGmailReauth, toast, t]
  );

  return {
    gmailStatus,
    linkedinStatus,
    macContactsStatus,
    imessageStatus,
    calendarStatus,
    connectIntegration,
    disconnectIntegration,
    refreshIntegration,
    loadAllStatuses,
  };
};
