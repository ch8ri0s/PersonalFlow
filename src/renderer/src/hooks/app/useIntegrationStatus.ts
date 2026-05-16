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
  const [calendarStatus, setCalendarStatus] =
    useState<IntegrationStatus | null>(null);

  const toast = useToast();
  const { t } = useTranslation();

  const loadGmailStatus = useCallback(async () => {
    try {
      logger.debug('Loading Gmail status');
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke('gmail:getStatus', {});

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
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke('linkedin:getStatus', {});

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
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke('macContacts:getStatus', {});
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

  const loadCalendarStatus = useCallback(async () => {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
      const result = await window.kg.invoke('calendar:getStatus', {});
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
      loadCalendarStatus(),
    ]);
  }, [
    loadGmailStatus,
    loadLinkedinStatus,
    loadMacContactsStatus,
    loadCalendarStatus,
  ]);

  // Service-specific OAuth flows require conditionals

  const connectIntegration = useCallback(
    async (serviceId: string) => {
      try {
        let result;

        if (serviceId === 'gmail') {
          logger.debug('Starting Gmail OAuth flow');
          // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
          result = await window.kg.invoke('gmail:startOAuth', {});
          if (!result.success) {
            logger.error('Gmail OAuth failed:', result);
          }
        } else if (serviceId === 'linkedin') {
          logger.debug('Starting LinkedIn OAuth flow');
          // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
          result = await window.kg.invoke('linkedin:startOAuth', {});
          if (!result.success) {
            logger.error('LinkedIn OAuth failed:', result);
          }
        } else if (serviceId === 'macContacts') {
          logger.debug('Requesting Apple Contacts permission');
          // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
          result = await window.kg.invoke('macContacts:requestPermission', {});
        } else if (serviceId === 'calendar') {
          logger.debug('Connecting Google Calendar');
          // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
          result = await window.kg.invoke('calendar:connect', {});
        } else {
          // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
          result = await window.kg.invoke(`${serviceId}:connect`, {});
        }

        if (result && result.success) {
          if (serviceId === 'gmail') {
            await loadGmailStatus();
          } else if (serviceId === 'linkedin') {
            await loadLinkedinStatus();
          } else if (serviceId === 'macContacts') {
            await loadMacContactsStatus();
          } else if (serviceId === 'calendar') {
            await loadCalendarStatus();
          }

          toast.success(
            t('companies.integrationConnected', { service: serviceId }),
            {
              description: t('companies.integrationSetupSuccess'),
            }
          );
        } else {
          throw new Error(
            result.error || t('companies.integrationConnectionFailed')
          );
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
    [
      loadGmailStatus,
      loadLinkedinStatus,
      loadMacContactsStatus,
      loadCalendarStatus,
      toast,
      t,
    ]
  );

  const disconnectIntegration = useCallback(
    async (serviceId: string) => {
      try {
        let result;

        if (serviceId === 'macContacts') {
          // Mac Contacts uses TCC permissions — macOS doesn't let us revoke
          // those programmatically, so we disconnect at the app level:
          // clear the connection flag + sync states + import settings.
          // The user can fully revoke via System Settings → Privacy & Security.
          const disconnectResult = await appleSyncClient.disconnect();
          if (!disconnectResult.success) {
            throw new Error(
              disconnectResult.error ||
                t('companies.integrationDisconnectionFailed')
            );
          }

          const syncStates = await appleSyncClient.getSyncStates();
          if (syncStates.success && syncStates.data?.length) {
            for (const state of syncStates.data) {
              await appleSyncClient.deleteSyncState({
                syncStateId: state.id,
              });
            }
          }
          await Promise.all([
            settingsClient.update({
              key: 'macContacts.lastImportAt',
              value: null,
            }),
            settingsClient.update({
              key: 'macContacts.lastImportStats',
              value: null,
            }),
            settingsClient.update({
              key: 'macContacts.importDismissed',
              value: false,
            }),
          ]);
          result = { success: true };
        } else {
          // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
          result = await window.kg.invoke(`${serviceId}:disconnect`, {});
        }

        if (result.success) {
          if (serviceId === 'gmail') {
            setGmailStatus({ connected: false });
          } else if (serviceId === 'linkedin') {
            setLinkedinStatus({ connected: false });
          } else if (serviceId === 'macContacts') {
            setMacContactsStatus({ connected: false });
          } else if (serviceId === 'calendar') {
            setCalendarStatus({ connected: false });
          }

          toast.success(
            t('companies.integrationDisconnected', { service: serviceId }),
            {
              description: t('companies.integrationRemoved'),
            }
          );
        } else {
          throw new Error(
            result.error || t('companies.integrationDisconnectionFailed')
          );
        }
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
    [toast, t]
  );

  const refreshIntegration = useCallback(
    async (serviceId: string) => {
      try {
        let result;

        if (serviceId === 'gmail') {
          logger.debug('Forcing Gmail credential reload');
          // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
          result = await window.kg.invoke('gmail:forceReloadCredentials', {});
        } else if (serviceId === 'macContacts') {
          logger.debug('Refreshing Mac Contacts status');
          // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
          result = await window.kg.invoke('macContacts:getStatus', {});
        } else {
          // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
          result = await window.kg.invoke(`${serviceId}:refresh`);
        }

        if (result.success) {
          if (serviceId === 'gmail') {
            await loadGmailStatus();
          } else if (serviceId === 'linkedin') {
            await loadLinkedinStatus();
          } else if (serviceId === 'macContacts') {
            await loadMacContactsStatus();
          } else if (serviceId === 'calendar') {
            await loadCalendarStatus();
          }

          toast.success(
            t('companies.integrationRefreshed', { service: serviceId }),
            {
              description: t('companies.integrationStatusUpdated'),
            }
          );
        } else if (
          serviceId === 'gmail' &&
          result.error?.includes('OAUTH_REAUTH_REQUIRED')
        ) {
          // Token revoked or expired — auto-trigger re-authentication
          logger.info('Gmail token revoked, starting re-authentication');
          toast.info(t('companies.gmailReauthRequired'), {
            description: t('companies.gmailReauthDescription'),
          });
          // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
          const oauthResult = await window.kg.invoke('gmail:startOAuth', {});
          if (oauthResult.success) {
            await loadGmailStatus();
            toast.success(
              t('companies.integrationConnected', { service: 'Gmail' }),
              {
                description: t('companies.integrationSetupSuccess'),
              }
            );
          } else {
            throw new Error(
              oauthResult.error || t('companies.integrationConnectionFailed')
            );
          }
        } else {
          throw new Error(
            result.error || t('companies.integrationRefreshFailed')
          );
        }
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
    [
      loadGmailStatus,
      loadLinkedinStatus,
      loadMacContactsStatus,
      loadCalendarStatus,
      toast,
      t,
    ]
  );

  return {
    gmailStatus,
    linkedinStatus,
    macContactsStatus,
    calendarStatus,
    connectIntegration,
    disconnectIntegration,
    refreshIntegration,
    loadAllStatuses,
  };
};
