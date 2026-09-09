// SPDX-License-Identifier: EUPL-1.2
/**
 * useConsentGatedConnect — Story 62.2 (AC1, AC5, AC6, AC7, AC13)
 *
 * The single choke point between a Connect click and any connect channel for
 * `gmail` / `macContacts`. Consent is read FRESH at click time (never the
 * mount-time `useConsent()` snapshot, which a revoke elsewhere in the session
 * would leave stale), and anything other than an explicit `true` opens the
 * disclosure dialog. Allow writes the grant BEFORE the connect action runs;
 * Cancel records an audit-only decline and connects nothing.
 *
 * This is the only renderer writer of `granted: true` from a user action
 * (NFR4) — it delegates to `useConsent().grantConsent`.
 */
import { createElement, useCallback, useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { privacyClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';
import {
  isConsentGatedService,
  toIntegrationType,
} from '../../utils/integrationServiceMapping';
import { useConsent, type IntegrationType } from '../useConsent';
import { useTranslation } from '../app/useTranslation';
import IntegrationConsentDialog from '../../components/settings/privacy/IntegrationConsentDialog';
import {
  clearPendingConsentGrant,
  markPendingConsentGrant,
} from './pendingConsentGrant';

/** The caller's own connect path — it keeps ownership of connect failures. */
export type ConsentGatedConnectAction = (serviceId: string) => Promise<void>;

interface PendingConnect {
  serviceId: string;
  integrationType: string;
  action: ConsentGatedConnectAction;
}

export interface UseConsentGatedConnectReturn {
  /** Gate a Connect click. Runs `action` directly when consent is granted. */
  requestConnect: (
    serviceId: string,
    action: ConsentGatedConnectAction
  ) => Promise<void>;
  /** Render this wherever the Connect button lives (null when closed). */
  consentDialog: ReactElement | null;
  isDialogOpen: boolean;
}

/**
 * Fresh consent read. Fails closed: an absent record, `granted: false` and an
 * IPC error all resolve to `false`, which opens the dialog.
 */
async function readFreshConsent(integrationType: string): Promise<boolean> {
  try {
    const result = await privacyClient.hasConsent({ integrationType });
    return result?.success === true && result.data === true;
  } catch (error) {
    logger.error('Consent check failed; disclosing before connect', {
      integrationType,
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

/**
 * Audit-only decline (AC7). Best-effort: a failure here must not strand the
 * user in a dialog they just dismissed, so it is logged and swallowed.
 */
async function recordDecline(integrationType: string): Promise<void> {
  try {
    await privacyClient.declineConsent({ integrationType });
  } catch (error) {
    logger.warn('Failed to record consent decline', {
      integrationType,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export function useConsentGatedConnect(): UseConsentGatedConnectReturn {
  const { tSettings } = useTranslation();
  const { grantConsent } = useConsent();
  const [pending, setPending] = useState<PendingConnect | null>(null);
  const [isGranting, setIsGranting] = useState(false);
  const [grantError, setGrantError] = useState<string | null>(null);
  // Markers this instance set, so unmount drops them (AC9) without clearing
  // markers another gate is still waiting on.
  const ownedMarkersRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const owned = ownedMarkersRef.current;
    return () => {
      owned.forEach(clearPendingConsentGrant);
      owned.clear();
    };
  }, []);

  const requestConnect = useCallback(
    async (serviceId: string, action: ConsentGatedConnectAction) => {
      if (!isConsentGatedService(serviceId)) {
        await action(serviceId);
        return;
      }
      const integrationType = toIntegrationType(serviceId);
      if (await readFreshConsent(integrationType)) {
        await action(serviceId);
        return;
      }
      setGrantError(null);
      setPending({ serviceId, integrationType, action });
    },
    []
  );

  const runGrantedConnect = useCallback(async (target: PendingConnect) => {
    try {
      await target.action(target.serviceId);
    } catch (error) {
      // Connect failures belong to the call site, which surfaces them in its
      // own banner/toast. The marker must not outlive a connect that never
      // started, or a later reauth would claim this grant.
      clearPendingConsentGrant(target.integrationType);
      ownedMarkersRef.current.delete(target.integrationType);
      logger.error(
        `Consent granted but connect failed for ${target.serviceId}`,
        {
          error: error instanceof Error ? error.message : String(error),
        }
      );
    }
  }, []);

  const handleAllow = useCallback(async () => {
    if (!pending || isGranting) return;
    setIsGranting(true);
    setGrantError(null);
    try {
      await grantConsent(pending.integrationType as IntegrationType);
    } catch (error) {
      // AC6: stay open, never invoke connect, never bubble to the call site's
      // "failed to connect <service>" surface — this was a consent write.
      logger.error('Consent grant failed; connect aborted', {
        integrationType: pending.integrationType,
        error: error instanceof Error ? error.message : String(error),
      });
      setGrantError(tSettings('consentDialog.grantFailed'));
      setIsGranting(false);
      return;
    }
    markPendingConsentGrant(pending.integrationType);
    ownedMarkersRef.current.add(pending.integrationType);
    setIsGranting(false);
    setPending(null);
    await runGrantedConnect(pending);
  }, [pending, isGranting, grantConsent, tSettings, runGrantedConnect]);

  const handleCancel = useCallback(() => {
    if (!pending) return;
    const { integrationType } = pending;
    setPending(null);
    setGrantError(null);
    setIsGranting(false);
    void recordDecline(integrationType);
  }, [pending]);

  const consentDialog = pending
    ? createElement(IntegrationConsentDialog, {
        open: true,
        integrationType: pending.integrationType,
        isGranting,
        error: grantError,
        onAllow: () => void handleAllow(),
        onCancel: handleCancel,
      })
    : null;

  return { requestConnect, consentDialog, isDialogOpen: pending !== null };
}

export default useConsentGatedConnect;
