// SPDX-License-Identifier: EUPL-1.2
/**
 * Connect-time setup for `useConsentGatedConnect`.
 *
 * Some integrations need a value from the user before they can connect.
 * Outlook needs the Microsoft application (client) id: it is not fixed at
 * build time, the user enters it in the approval dialog. What to ask is read
 * FRESH at click time, like consent.
 *
 * Nothing here writes consent — that stays in the hook.
 */
import { outlookClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';

/** What the approval dialog must collect before Allow. */
export type ConnectSetupKind = 'outlookAppRegistration';

export interface ConnectSetupValues {
  clientId: string;
  tenant: string;
}

/** What to collect, and what to show in the fields to start with. */
export interface ConnectSetup {
  kind: ConnectSetupKind;
  initialValues: ConnectSetupValues;
}

export const EMPTY_CONNECT_SETUP_VALUES: ConnectSetupValues = {
  clientId: '',
  tenant: '',
};

/** A Microsoft application (client) id is a GUID. */
const CLIENT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidOutlookClientId(value: string): boolean {
  return CLIENT_ID_PATTERN.test(value.trim());
}

/** True when `values` can be submitted for `kind`. */
export function isConnectSetupComplete(
  kind: ConnectSetupKind | null | undefined,
  values: ConnectSetupValues
): boolean {
  if (!kind) return true;
  return isValidOutlookClientId(values.clientId);
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * The setup to collect for `serviceId`, or null.
 *
 * Outlook asks for its app registration on every connect: empty the first
 * time, then pre-filled with what the user entered so a wrong id can be
 * corrected. A build-time id (development) is not the user's to edit, so it
 * asks for nothing. A failed read resolves to null: the connect call then
 * reports the real error instead of a form that cannot help.
 */
export async function readConnectSetup(
  serviceId: string
): Promise<ConnectSetup | null> {
  if (serviceId !== 'outlook') return null;
  try {
    const result = await outlookClient.getAppRegistration();
    if (!result?.success || !result.data) return null;
    const { clientIdSource, clientId, tenant } = result.data;
    if (clientIdSource === 'build') return null;
    return {
      kind: 'outlookAppRegistration',
      initialValues: { clientId: clientId ?? '', tenant: tenant ?? '' },
    };
  } catch (error) {
    logger.debug('Outlook setup check failed', { error: describeError(error) });
    return null;
  }
}

/**
 * Save the collected setup. Resolves to null on success, or to the failure
 * message (the backend's when it gave one, else `fallback`).
 */
export async function saveConnectSetup(
  kind: ConnectSetupKind,
  values: ConnectSetupValues,
  fallback: string
): Promise<string | null> {
  if (kind !== 'outlookAppRegistration') return fallback;
  try {
    const tenant = values.tenant.trim();
    const result = await outlookClient.setAppRegistration({
      clientId: values.clientId.trim(),
      ...(tenant ? { tenant } : {}),
    });
    return result?.success === true ? null : result?.error || fallback;
  } catch (error) {
    logger.error('Saving the Outlook app registration failed', {
      error: describeError(error),
    });
    return fallback;
  }
}
