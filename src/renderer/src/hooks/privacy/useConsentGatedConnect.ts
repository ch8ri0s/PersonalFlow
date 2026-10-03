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
  runDirectConnect,
  runGrantedConnect,
  type ConsentGatedConnectAction,
  type PendingConnect,
} from './consentGatedConnectRunner';
import { useConsentRecordedToast } from './useConsentRecordedToast';

export type {
  ConsentGatedConnectAction,
  ConsentGatedConnectResult,
} from './consentGatedConnectRunner';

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
    const result = await privacyClient.declineConsent({ integrationType });
    if (result?.success !== true) {
      throw new Error(result?.error || 'Failed to record consent decline');
    }
  } catch (error) {
    logger.warn('Failed to record consent decline', {
      integrationType,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

function renderConsentDialog(
  pending: PendingConnect | null,
  props: {
    isGranting: boolean;
    error: string | null;
    onAllow: () => void;
    onCancel: () => void;
  }
): ReactElement | null {
  if (!pending) return null;
  return createElement(IntegrationConsentDialog, {
    open: true,
    integrationType: pending.integrationType,
    ...props,
  });
}

export function useConsentGatedConnect(): UseConsentGatedConnectReturn {
  const { tSettings } = useTranslation();
  const { grantConsent } = useConsent();
  const confirmConsentRecorded = useConsentRecordedToast();
  const [pending, setPending] = useState<PendingConnect | null>(null);
  const [isGranting, setIsGranting] = useState(false);
  const [grantError, setGrantError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const decisionIdRef = useRef(0);
  const allowInFlightRef = useRef(false);
  const connectInFlightRef = useRef(new Set<string>());

  useEffect(() => {
    const connectInFlight = connectInFlightRef.current;
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      decisionIdRef.current += 1;
      connectInFlight.clear();
    };
  }, []);

  const requestConnect = useCallback(
    async (serviceId: string, action: ConsentGatedConnectAction) => {
      if (!isConsentGatedService(serviceId)) {
        await action(serviceId);
        return;
      }
      if (connectInFlightRef.current.has(serviceId)) return;
      connectInFlightRef.current.add(serviceId);
      const requestId = ++requestIdRef.current;
      const integrationType = toIntegrationType(serviceId);
      const hasConsent = await readFreshConsent(integrationType);
      if (!mountedRef.current || requestId !== requestIdRef.current) {
        connectInFlightRef.current.delete(serviceId);
        return;
      }
      if (hasConsent) {
        await runDirectConnect(serviceId, action, connectInFlightRef.current);
        return;
      }
      setGrantError(null);
      setPending({ serviceId, integrationType, action });
    },
    []
  );

  const handleAllow = useCallback(async () => {
    if (!pending || allowInFlightRef.current) return;
    const target = pending;
    const decisionId = ++decisionIdRef.current;
    allowInFlightRef.current = true;
    setIsGranting(true);
    setGrantError(null);
    try {
      await grantConsent(target.integrationType as IntegrationType);
    } catch (error) {
      // AC6: stay open, never invoke connect, never bubble to the call site's
      // "failed to connect <service>" surface — this was a consent write.
      logger.error('Consent grant failed; connect aborted', {
        integrationType: target.integrationType,
        error: error instanceof Error ? error.message : String(error),
      });
      if (mountedRef.current && decisionId === decisionIdRef.current) {
        setGrantError(tSettings('consentDialog.grantFailed'));
        setIsGranting(false);
      }
      allowInFlightRef.current = false;
      return;
    }
    allowInFlightRef.current = false;
    if (!mountedRef.current || decisionId !== decisionIdRef.current) return;
    setIsGranting(false);
    setPending(null);
    await runGrantedConnect(target, {
      confirmConsentRecorded,
      connectInFlight: connectInFlightRef.current,
    });
  }, [pending, grantConsent, tSettings, confirmConsentRecorded]);

  const handleCancel = useCallback(() => {
    if (!pending || allowInFlightRef.current) return;
    const { integrationType } = pending;
    decisionIdRef.current += 1;
    connectInFlightRef.current.delete(pending.serviceId);
    setPending(null);
    setGrantError(null);
    void recordDecline(integrationType);
  }, [pending]);

  const consentDialog = renderConsentDialog(pending, {
    isGranting,
    error: grantError,
    onAllow: () => void handleAllow(),
    onCancel: handleCancel,
  });

  return { requestConnect, consentDialog, isDialogOpen: pending !== null };
}

export default useConsentGatedConnect;
