import { useState, useCallback } from 'react';
import { logger } from '../../utils/logger';
import { useToast } from '../useToast';

export interface IntegrationStatus {
  connected: boolean;
  email?: string;
  lastSync?: Date;
}

interface UseIntegrationStatusReturn {
  gmailStatus: IntegrationStatus | null;
  linkedinStatus: IntegrationStatus | null;
  macContactsStatus: IntegrationStatus | null;
  connectIntegration: (serviceId: string) => Promise<void>;
  disconnectIntegration: (serviceId: string) => Promise<void>;
  refreshIntegration: (serviceId: string) => Promise<void>;
  loadAllStatuses: () => Promise<void>;
}

/**
 * Hook for managing integration statuses
 * Handles OAuth connections, disconnections, and status management for integrations
 */
// eslint-disable-next-line max-lines-per-function -- Integration hook requires multiple service-specific handlers
export const useIntegrationStatus = (): UseIntegrationStatusReturn => {
  const [gmailStatus, setGmailStatus] = useState<IntegrationStatus | null>(
    null
  );
  const [linkedinStatus, setLinkedinStatus] =
    useState<IntegrationStatus | null>(null);
  const [macContactsStatus, setMacContactsStatus] =
    useState<IntegrationStatus | null>(null);

  const toast = useToast();

  const loadGmailStatus = useCallback(async () => {
    try {
      logger.info('Loading Gmail status...');
      const result = await window.kg.invoke('gmail:getStatus', {});
      logger.info('Gmail status result:', result);

      if (result.success) {
        const status = {
          connected: result.data.connected,
          email: result.data.email,
          lastSync: result.data.lastSync
            ? new Date(result.data.lastSync)
            : undefined,
        };
        logger.info('Setting Gmail status:', status);
        setGmailStatus(status);
      } else {
        logger.warn('Gmail status check failed:', result);
      }
    } catch (error) {
      logger.error('Gmail status not available:', error as any);
    }
  }, []);

  const loadLinkedinStatus = useCallback(async () => {
    try {
      logger.info('Loading LinkedIn status...');
      const result = await window.kg.invoke('linkedin:getStatus', {});
      logger.info('LinkedIn status result:', result);

      if (result.success) {
        const status = {
          connected: result.data.connected,
          email: result.data.email,
          lastSync: result.data.lastSync
            ? new Date(result.data.lastSync)
            : undefined,
        };
        logger.info('Setting LinkedIn status:', status);
        setLinkedinStatus(status);
      } else {
        logger.warn('LinkedIn status check failed:', result);
      }
    } catch (error) {
      logger.error('LinkedIn status not available:', error as any);
    }
  }, []);

  const loadMacContactsStatus = useCallback(async () => {
    try {
      const result = await window.kg.invoke('macContacts:getStatus', {});
      if (result.success) {
        setMacContactsStatus({
          connected: result.data.connected,
          lastSync: result.data.lastSync
            ? new Date(result.data.lastSync)
            : undefined,
        });
      }
    } catch (error) {
      logger.debug('Mac Contacts status not available:', error as any);
    }
  }, []);

  const loadAllStatuses = useCallback(async () => {
    await Promise.all([
      loadGmailStatus(),
      loadLinkedinStatus(),
      loadMacContactsStatus(),
    ]);
  }, [loadGmailStatus, loadLinkedinStatus, loadMacContactsStatus]);

  // Service-specific OAuth flows require conditionals
  /* eslint-disable complexity, sonarjs/cognitive-complexity */
  const connectIntegration = useCallback(
    async (serviceId: string) => {
      try {
        let result;

        if (serviceId === 'gmail') {
          logger.info('Starting Gmail OAuth connection flow...');
          result = await window.kg.invoke('gmail:startOAuth', {});
          logger.info('Gmail OAuth invoke result:', result);

          if (result.success) {
            logger.info('Gmail OAuth URL opened successfully');
          } else {
            logger.error('Gmail OAuth failed:', result);
          }
        } else if (serviceId === 'linkedin') {
          logger.info('Starting LinkedIn OAuth connection flow...');
          result = await window.kg.invoke('linkedin:startOAuth', {});
          logger.info('LinkedIn OAuth invoke result:', result);

          if (result.success) {
            logger.info('LinkedIn OAuth URL opened successfully');
          } else {
            logger.error('LinkedIn OAuth failed:', result);
          }
        } else if (serviceId === 'macContacts') {
          // Apple Contacts uses permission-based access, not OAuth
          logger.info('[Frontend] Requesting Apple Contacts permission...');
          result = await window.kg.invoke('macContacts:requestPermission', {});
          logger.info('[Frontend] Apple Contacts permission result received:', {
            hasResult: !!result,
            success: result?.success,
            hasData: !!(result?.data),
            data: result?.data,
            error: result?.error,
            fullResult: JSON.stringify(result)
          });
        } else {
          result = await window.kg.invoke(`${serviceId}:connect`, {});
        }

        if (result && result.success) {
          if (serviceId === 'gmail') {
            await loadGmailStatus();
          } else if (serviceId === 'linkedin') {
            await loadLinkedinStatus();
          } else if (serviceId === 'macContacts') {
            await loadMacContactsStatus();
          }

          toast.success(`${serviceId} connected`, {
            description: 'Your integration has been set up successfully',
          });
        } else {
          throw new Error(result.error || 'Connection failed');
        }
      } catch (error) {
        logger.error(`Failed to connect ${serviceId}:`, error as any);
        toast.error(`Failed to connect ${serviceId}`, {
          description:
            error instanceof Error
              ? error.message
              : 'Please check your credentials and try again',
        });
        throw error;
      }
    },
    [loadGmailStatus, loadLinkedinStatus, loadMacContactsStatus, toast]
  );
  /* eslint-enable complexity, sonarjs/cognitive-complexity */

  const disconnectIntegration = useCallback(
    async (serviceId: string) => {
      try {
        const result = await window.kg.invoke(`${serviceId}:disconnect`);
        if (result.success) {
          if (serviceId === 'gmail') {
            setGmailStatus({ connected: false });
          } else if (serviceId === 'linkedin') {
            setLinkedinStatus({ connected: false });
          } else if (serviceId === 'macContacts') {
            setMacContactsStatus({ connected: false });
          }

          toast.success(`${serviceId} disconnected`, {
            description: 'Your integration has been removed',
          });
        } else {
          throw new Error(result.error || 'Disconnection failed');
        }
      } catch (error) {
        logger.error(`Failed to disconnect ${serviceId}:`, error as any);
        toast.error(`Failed to disconnect ${serviceId}`, {
          description:
            error instanceof Error
              ? error.message
              : 'An unexpected error occurred',
        });
        throw error;
      }
    },
    [toast]
  );

  const refreshIntegration = useCallback(
    async (serviceId: string) => {
      try {
        let result;

        if (serviceId === 'gmail') {
          logger.info('Forcing Gmail credential reload...');
          result = await window.kg.invoke('gmail:forceReloadCredentials', {});
        } else {
          result = await window.kg.invoke(`${serviceId}:refresh`);
        }

        if (result.success) {
          if (serviceId === 'gmail') {
            await loadGmailStatus();
          } else if (serviceId === 'linkedin') {
            await loadLinkedinStatus();
          } else if (serviceId === 'macContacts') {
            await loadMacContactsStatus();
          }

          toast.success(`${serviceId} refreshed`, {
            description: 'Integration status has been updated',
          });
        } else {
          throw new Error(result.error || 'Refresh failed');
        }
      } catch (error) {
        logger.error(`Failed to refresh ${serviceId}:`, error as any);
        toast.error(`Failed to refresh ${serviceId}`, {
          description:
            error instanceof Error
              ? error.message
              : 'An unexpected error occurred',
        });
        throw error;
      }
    },
    [loadGmailStatus, loadLinkedinStatus, loadMacContactsStatus, toast]
  );

  return {
    gmailStatus,
    linkedinStatus,
    macContactsStatus,
    connectIntegration,
    disconnectIntegration,
    refreshIntegration,
    loadAllStatuses,
  };
};
