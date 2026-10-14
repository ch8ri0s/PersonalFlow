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
