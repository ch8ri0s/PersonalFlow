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
 *
 * `onConsentGranted` runs once a grant is written, before the connect action,
 * so a caller can re-read consent state that a stale snapshot would otherwise
 * misreport (DW-252). It is fire-and-forget: a failure is logged and never
 * blocks the connect.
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
  claimAllowDecision,
  createConnectGateState,
  isAllowInFlight,
  releasePendingConnect,
  replacePendingConnect,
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

export interface UseConsentGatedConnectOptions {
  /** Called after a grant from the disclosure dialog is written. */
  onConsentGranted?: () => void | Promise<void>;
}

/** Run the post-grant callback without letting it block or break connect. */
function notifyConsentGranted(
  onConsentGranted: UseConsentGatedConnectOptions['onConsentGranted'],
  integrationType: string
): void {
  if (!onConsentGranted) return;
  void Promise.resolve()
    .then(onConsentGranted)
    .catch((error: unknown) => {
      logger.warn('Consent refresh after grant failed', {
        integrationType,
        error: error instanceof Error ? error.message : String(error),
      });
    });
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

export function useConsentGatedConnect({
  onConsentGranted,
}: UseConsentGatedConnectOptions = {}): UseConsentGatedConnectReturn {
  const { tSettings } = useTranslation();
  const { grantConsent } = useConsent();
  const confirmConsentRecorded = useConsentRecordedToast();
  const [pending, setPending] = useState<PendingConnect | null>(null);
  const [isGranting, setIsGranting] = useState(false);
  const [grantError, setGrantError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);
  const [gate] = useState(createConnectGateState);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
      gate.decisionId += 1;
      gate.connectInFlight.clear();
    };
  }, [gate]);

  const requestConnect = useCallback(
    async (serviceId: string, action: ConsentGatedConnectAction) => {
      if (!isConsentGatedService(serviceId)) {
        await action(serviceId);
        return;
      }
      if (gate.connectInFlight.has(serviceId)) return;
      gate.connectInFlight.add(serviceId);
      const requestId = ++requestIdRef.current;
      const integrationType = toIntegrationType(serviceId);
      const hasConsent = await readFreshConsent(integrationType);
      if (!mountedRef.current || requestId !== requestIdRef.current) {
        gate.connectInFlight.delete(serviceId);
        return;
      }
      if (hasConsent) {
        await runDirectConnect(serviceId, action, gate.connectInFlight);
        return;
      }
      const next = { serviceId, integrationType, action };
      // A displaced dialog's in-flight Allow no longer owns the one on screen.
      setIsGranting(false);
      setGrantError(null);
      setPending(replacePendingConnect(gate, next));
    },
    [gate]
  );

  const handleAllow = useCallback(async () => {
    if (!pending || isAllowInFlight(gate)) return;
    const target = pending;
    const decisionId = claimAllowDecision(gate);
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
      if (mountedRef.current && decisionId === gate.decisionId) {
        gate.allowInFlight = null;
        setGrantError(tSettings('consentDialog.grantFailed'));
        setIsGranting(false);
      }
      return;
    }
    // The grant is written whatever happens to this dialog next.
    notifyConsentGranted(onConsentGranted, target.integrationType);
    if (!mountedRef.current || decisionId !== gate.decisionId) return;
    gate.pending = null;
    setIsGranting(false);
    setPending(null);
    await runGrantedConnect(target, {
      confirmConsentRecorded,
      connectInFlight: gate.connectInFlight,
    });
  }, [
    pending,
    gate,
    grantConsent,
    tSettings,
    confirmConsentRecorded,
    onConsentGranted,
  ]);

  const handleCancel = useCallback(() => {
    if (!pending || isAllowInFlight(gate)) return;
    releasePendingConnect(gate, pending);
    setPending(null);
    setGrantError(null);
    void recordDecline(pending.integrationType);
  }, [pending, gate]);

  const consentDialog = renderConsentDialog(pending, {
    isGranting,
    error: grantError,
    onAllow: () => void handleAllow(),
    onCancel: handleCancel,
  });

  return { requestConnect, consentDialog, isDialogOpen: pending !== null };
}

export default useConsentGatedConnect;
