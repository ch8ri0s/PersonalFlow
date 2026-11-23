// SPDX-License-Identifier: EUPL-1.2
/**
 * Connect-side helpers for `useConsentGatedConnect` (Story 62.2).
 *
 * Extracted so the hook body stays under the component-size gate. Nothing
 * here writes consent: grant and decline stay in the hook, which the
 * single-writer architecture test pins as the only renderer caller.
 */
import { logger } from '../../utils/logger';
import { markPendingConsentGrant } from './pendingConsentGrant';
import { isAsyncOAuthIntegration } from '../../utils/integrationServiceMapping';
import {
  saveConnectSetup,
  type ConnectSetup,
  type ConnectSetupValues,
} from './connectSetup';

/** The caller's own connect path — it keeps ownership of connect failures. */
export interface ConsentGatedConnectResult {
  /** The async-OAuth `state` (Gmail, Outlook), correlating the completion. */
  oauthAttemptId?: string;
}

export type ConsentGatedConnectAction = (
  serviceId: string
) => Promise<void | ConsentGatedConnectResult>;

export interface PendingConnect {
  serviceId: string;
  integrationType: string;
  action: ConsentGatedConnectAction;
  /** A value the dialog must collect before connecting (Outlook's app id). */
  setup?: ConnectSetup | null;
  /**
   * Consent was already granted at click time: the dialog is open only for
   * `setup`, so Allow writes no grant and Cancel records no decline.
   */
  hasConsent?: boolean;
}

/**
 * Bookkeeping one gate instance shares across its callbacks. A plain mutable
 * object rather than React state: `requestConnect` and a resolving grant must
 * see each other's writes synchronously, not on the next render.
 */
export interface ConnectGateState {
  /** Per-service re-entrancy guard: held from the click to the connect's end. */
  connectInFlight: Set<string>;
  /**
   * Bumped by every dialog opened, every decision and unmount. An Allow whose
   * claimed id is no longer current lost its dialog and must not act.
   */
  decisionId: number;
  /** The decision id whose grant is being written, if any. */
  allowInFlight: number | null;
  /** The dialog on screen, mirrored synchronously for `requestConnect`. */
  pending: PendingConnect | null;
}

export function createConnectGateState(): ConnectGateState {
  return {
    connectInFlight: new Set(),
    decisionId: 0,
    allowInFlight: null,
    pending: null,
  };
}

/** True while the dialog on screen has a grant being written for it. */
export function isAllowInFlight(gate: ConnectGateState): boolean {
  return gate.allowInFlight === gate.decisionId;
}

/** Claim the dialog on screen for an Allow; returns the decision id. */
export function claimAllowDecision(gate: ConnectGateState): number {
  gate.decisionId += 1;
  gate.allowInFlight = gate.decisionId;
  return gate.decisionId;
}

/**
 * Put `next` on screen as a new decision. A dialog it displaces was never
 * answered, so no decline is recorded for it; its service is released for a
 * fresh Connect, and its decision is invalidated so an Allow already in
 * flight for it can neither close `next` nor connect when its grant lands.
 */
export function replacePendingConnect(
  gate: ConnectGateState,
  next: PendingConnect
): PendingConnect {
  if (gate.pending) gate.connectInFlight.delete(gate.pending.serviceId);
  gate.decisionId += 1;
  gate.pending = next;
  return next;
}

/** The user dismissed the dialog: close the decision and free its service. */
export function releasePendingConnect(
  gate: ConnectGateState,
  dismissed: PendingConnect
): void {
  gate.decisionId += 1;
  gate.connectInFlight.delete(dismissed.serviceId);
  if (gate.pending === dismissed) gate.pending = null;
}

export interface GrantedConnectDeps {
  confirmConsentRecorded: (
    integrationType: string,
    oauthAttemptId?: string
  ) => void;
  /** Shared per-service re-entrancy guard owned by the hook. */
  connectInFlight: Set<string>;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Consent was already granted at click time: run the caller's connect path
 * directly, logging (not rethrowing) its failure and releasing the guard.
 */
export async function runDirectConnect(
  serviceId: string,
  action: ConsentGatedConnectAction,
  connectInFlight: Set<string>
): Promise<void> {
  try {
    await action(serviceId);
  } catch (error) {
    logger.error(`Connect failed for ${serviceId}`, {
      error: describeError(error),
    });
  } finally {
    connectInFlight.delete(serviceId);
  }
}

/**
 * Consent was just granted through the dialog: connect, then confirm the
 * grant. Async-OAuth integrations (Gmail, Outlook) authorize later in the
 * browser, so their confirmation is deferred to OAuth completion via
 * `markPendingConsentGrant` — or replayed here when that completion already
 * arrived while the action was still resolving.
 */
export async function runGrantedConnect(
  target: PendingConnect,
  deps: GrantedConnectDeps
): Promise<void> {
  try {
    const result = await target.action(target.serviceId);
    if (isAsyncOAuthIntegration(target.integrationType)) {
      const attemptId = result?.oauthAttemptId;
      if (attemptId) {
        if (markPendingConsentGrant(target.integrationType, attemptId)) {
          deps.confirmConsentRecorded(target.integrationType, attemptId);
        }
      } else {
        logger.error(
          'Consent granted and OAuth started without an attempt id',
          {
            integrationType: target.integrationType,
          }
        );
      }
      return;
    }
    deps.confirmConsentRecorded(target.integrationType);
  } catch (error) {
    logger.error(`Consent granted but connect failed for ${target.serviceId}`, {
      error: describeError(error),
    });
  } finally {
    deps.connectInFlight.delete(target.serviceId);
  }
}

export interface AllowDecisionDeps {
  grantConsent: (integrationType: string) => Promise<unknown>;
  /** Runs once a grant is written; not when the grant was skipped or failed. */
  onGranted?: () => void;
  /** False once the dialog was displaced or the hook unmounted. */
  isCurrent: () => boolean;
  setupFailedMessage: string;
  grantFailedMessage: string;
}

/**
 * The writes an Allow click makes before any connect: the connect-time setup
 * first (a refused value records no consent), then the grant — skipped when
 * consent already existed and the dialog was open only for setup.
 *
 * Resolves to the message to show in the dialog, or null to proceed. A grant
 * failure never throws to the call site's "failed to connect" surface (AC6).
 */
export async function writeAllowDecision(
  target: PendingConnect,
  setupValues: ConnectSetupValues | undefined,
  deps: AllowDecisionDeps
): Promise<string | null> {
  if (target.setup) {
    const setupError = setupValues
      ? await saveConnectSetup(
          target.setup.kind,
          setupValues,
          deps.setupFailedMessage
        )
      : deps.setupFailedMessage;
    if (setupError) return setupError;
    // Displaced while saving: the caller drops the decision, grant nothing.
    if (!deps.isCurrent()) return null;
  }
  if (target.hasConsent) return null;
  try {
    await deps.grantConsent(target.integrationType);
  } catch (error) {
    logger.error('Consent grant failed; connect aborted', {
      integrationType: target.integrationType,
      error: describeError(error),
    });
    return deps.grantFailedMessage;
  }
  deps.onGranted?.();
  return null;
}

/** Connect after an Allow: confirm the grant only when one was written. */
export async function runAllowedConnect(
  target: PendingConnect,
  deps: GrantedConnectDeps
): Promise<void> {
  if (target.hasConsent) {
    await runDirectConnect(
      target.serviceId,
      target.action,
      deps.connectInFlight
    );
    return;
  }
  await runGrantedConnect(target, deps);
}
