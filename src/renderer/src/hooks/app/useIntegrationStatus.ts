// SPDX-License-Identifier: EUPL-1.2
import {
  useState,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import { useTranslation } from 'react-i18next';
import { logger } from '../../utils/logger';
import { useToast } from './useToast';
import type { IntegrationStatus } from '../../components/settings/types';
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
import {
  useConsentStatusSnapshot,
  type ConsentStatusSnapshot,
} from './useConsentStatusSnapshot';
import {
  deriveConsentBlockReason,
  isExplicitConsentRevocation,
} from '../../utils/consentBlocked';
import { lookupIntegrationType } from '../../utils/integrationServiceMapping';
import { subscribeToGmailOAuthCompletion } from './gmailOAuthCompletionStore';
import { useHiddenSources } from './useHiddenSources';
import { visibleStatusLoaders } from './integrationServiceSources';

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
  /** Re-read only the consent snapshot the cards are stamped from (DW-252). */
  refreshConsentStatus: () => Promise<void>;
}

/**
 * Hook for managing integration statuses
 * Handles OAuth connections, disconnections, and status management for integrations
 */

/** The cards stamped from the consent snapshot (Story 62.6). */
const CONSENT_STAMPED_SERVICES: ReadonlySet<string> = new Set([
  'gmail',
  'macContacts',
  'outlook',
]);

/** Story 62.6 — stamp consentBlocked from the consent snapshot (module-level
 * to keep useIntegrationStatus under its function-size baseline).
 *
 * Before the first snapshot read commits (`loaded: false`) nothing is
 * stamped: the empty initial snapshot is not a clean read (DW-251).
 * `consentWithdrawn` tells a withdrawn consent from one never given, so the
 * card can word the block truthfully (DW-258). */
function applyConsentBlocked(
  status: IntegrationStatus | null,
  serviceId: string,
  { consents, sealPresent, readFailed, loaded }: ConsentStatusSnapshot
): IntegrationStatus | null {
  if (!status || !loaded) return status;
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
    consentWithdrawn: isExplicitConsentRevocation(record),
  };
}

/**
 * A Gmail OAuth completion re-reads the consent snapshot, THEN reloads the
 * card, so a grant made during the connect flow re-stamps it from a fresh
 * read, not a stale one (DW-252). The Outlook completion does the same inside
 * useOutlookIntegrationStatus. Module-level to keep useIntegrationStatus
 * under its function-size baseline.
 */
function useGmailOAuthCompletionReload(
  loadGmailStatus: () => Promise<boolean>,
  refreshConsentSnapshot: () => Promise<void>
): void {
  useEffect(
    () =>
      subscribeToGmailOAuthCompletion(() => {
        void refreshConsentSnapshot()
          .then(loadGmailStatus)
          .then((success) => {
            if (!success) {
              logger.error('Failed to refresh Gmail status after OAuth');
            }
          });
      }),
    [loadGmailStatus, refreshConsentSnapshot]
  );
}

interface StatusLoaders {
  gmail: () => Promise<unknown>;
  linkedin: () => Promise<unknown>;
  macContacts: () => Promise<unknown>;
  calendar: () => Promise<unknown>;
  outlook: () => Promise<unknown>;
}

/** Run one service's status loader; an unknown service loads nothing. */
async function runStatusLoader(
  serviceId: string,
  loaders: StatusLoaders
): Promise<void> {
  switch (serviceId) {
    case 'gmail':
      await loaders.gmail();
      return;
    case 'linkedin':
      await loaders.linkedin();
      return;
    case 'macContacts':
      await loaders.macContacts();
      return;
    case 'calendar':
      await loaders.calendar();
      return;
    case 'outlook':
      await loaders.outlook();
      return;
    default:
      return;
  }
}

/**
 * Load every visible card's status plus the consent snapshot. A hidden card's
 * status is never asked for (Story 89.2, AD-31): its channel is not
 * registered. Module-level to keep useIntegrationStatus under its
 * function-size baseline.
 */
function useLoadVisibleStatuses(
  loaders: StatusLoaders,
  refreshConsentSnapshot: () => Promise<void>
): () => Promise<void> {
  const { isHidden } = useHiddenSources();
  const { gmail, linkedin, macContacts, calendar, outlook } = loaders;
  return useCallback(async () => {
    const visible = visibleStatusLoaders(
      { gmail, linkedin, macContacts, calendar, outlook },
      isHidden
    );
    await Promise.all([
      ...visible.map((load) => load()),
      refreshConsentSnapshot(),
    ]);
  }, [
    gmail,
    linkedin,
    macContacts,
    calendar,
    outlook,
    refreshConsentSnapshot,
    isHidden,
  ]);
}

/**
 * Memoised {@link applyConsentBlocked} for one service's status. Keyed on the
 * whole snapshot, which changes identity only when a refresh commits.
 */
function useConsentBlockedStatus(
  status: IntegrationStatus | null,
  serviceId: string,
  snapshot: ConsentStatusSnapshot
): IntegrationStatus | null {
  return useMemo(
    () => applyConsentBlocked(status, serviceId, snapshot),
    [status, serviceId, snapshot]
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
  // Story 62.6 AC4/AC5 — consentBlocked comes from the consent record, never
  // from OAUTH_REAUTH_REQUIRED or IntegrationStatus.error.
  const { snapshot: consentSnapshot, refresh: refreshConsentSnapshot } =
    useConsentStatusSnapshot();
  const { outlookStatus, loadOutlookStatus, clearOutlookStatus } =
    useOutlookIntegrationStatus(refreshConsentSnapshot);

  const toast = useToast();
  const { t } = useTranslation();
  // `t` changes identity on every `languageChanged`. `loadGmailStatus` reads
  // it through this ref so a language switch never re-keys `loadAllStatuses`.
  // Synced in a layout effect so a response landing between the language-change
  // commit and the passive-effect flush already reads the new `t`. That window
  // is too narrow to pin in a unit test; the suite pins only the final value.
  const tRef = useRef(t);
  useLayoutEffect(() => {
    tRef.current = t;
  }, [t]);
  const gmailLoadIdRef = useRef(0);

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
          toast.error(tRef.current('companies.gmailSessionExpired'), {
            description: tRef.current(
              'companies.gmailSessionExpiredDescription'
            ),
          });
        }
        return true;
      } else {
        logger.warn('Gmail status check failed:', result);
        return false;
      }
    } catch (error) {
      // AD-31 (Story 89.1): a hidden source registers no IPC channel, so this
      // is an expected miss, not an error (89.2 skips it while hidden).
      logger.debug('Gmail status not available:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }, [toast]);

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

  const loadAllStatuses = useLoadVisibleStatuses(
    {
      gmail: loadGmailStatus,
      linkedin: loadLinkedinStatus,
      macContacts: loadMacContactsStatus,
      calendar: loadCalendarStatus,
      outlook: loadOutlookStatus,
    },
    refreshConsentSnapshot
  );

  // ---- Per-service dispatch helpers (extracted to keep cognitive complexity
  //      of the three main useCallbacks ≤ 15, Sonar S3776). Channel calls live
  //      in integrationStatusChannels.ts; the helpers here close over state:
  //      reload a status, clear a status, or handle a service-specific edge
  //      case (Apple TCC, Gmail reauth). ----

  // A consent-stamped card re-reads the consent snapshot first, then its
  // status, so the re-stamp never comes from a stale snapshot (DW-252).
  const reloadStatusFor = useCallback(
    async (serviceId: string): Promise<void> => {
      if (CONSENT_STAMPED_SERVICES.has(serviceId)) {
        await refreshConsentSnapshot();
      }
      await runStatusLoader(serviceId, {
        gmail: loadGmailStatus,
        linkedin: loadLinkedinStatus,
        macContacts: loadMacContactsStatus,
        calendar: loadCalendarStatus,
        outlook: loadOutlookStatus,
      });
    },
    [
      loadGmailStatus,
      loadLinkedinStatus,
      loadMacContactsStatus,
      loadCalendarStatus,
      loadOutlookStatus,
      refreshConsentSnapshot,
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
    await refreshConsentSnapshot();
    await loadGmailStatus();
  }, [toast, t, loadGmailStatus, refreshConsentSnapshot]);

  // ---- Main callbacks — kept thin via the helpers above. ----

  const connectIntegration = useCallback(
    async (serviceId: string) => {
      try {
        const result = await invokeConnectChannel(serviceId, t);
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

  useGmailOAuthCompletionReload(loadGmailStatus, refreshConsentSnapshot);

  return {
    gmailStatus: useConsentBlockedStatus(gmailStatus, 'gmail', consentSnapshot),
    linkedinStatus,
    macContactsStatus: useConsentBlockedStatus(
      macContactsStatus,
      'macContacts',
      consentSnapshot
    ),
    calendarStatus,
    outlookStatus: useConsentBlockedStatus(
      outlookStatus,
      'outlook',
      consentSnapshot
    ),
    connectIntegration,
    disconnectIntegration,
    refreshIntegration,
    loadAllStatuses,
    refreshConsentStatus: refreshConsentSnapshot,
  };
};
