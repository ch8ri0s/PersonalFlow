// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure helpers for useConnectors (GATE-01 size ratchet).
 */

export interface ConnectorStatus {
  connectorName: string;
  connected: boolean;
  integrationId?: string;
  userEmail?: string;
  lastSync?: Date;
  error?: string;
  isLoading?: boolean;
}

type AuthPayload =
  | {
      connected?: boolean;
      email?: string;
      lastSync?: string;
    }
  | boolean
  | undefined;

export function parseConnectorAuthPayload(
  connectorName: string,
  integrationId: string | undefined,
  payload: AuthPayload
): ConnectorStatus {
  const connected =
    typeof payload === 'object' && payload !== null
      ? Boolean(payload.connected)
      : payload === true;

  return {
    connectorName,
    connected,
    integrationId,
    userEmail:
      typeof payload === 'object' && payload !== null
        ? payload.email
        : undefined,
    lastSync:
      typeof payload === 'object' && payload?.lastSync
        ? new Date(payload.lastSync)
        : undefined,
  };
}

export function setConnectorStatusFlags(
  prev: Map<string, ConnectorStatus>,
  connectorName: string,
  flags: Partial<ConnectorStatus>
): Map<string, ConnectorStatus> {
  const updated = new Map(prev);
  const current = updated.get(connectorName) || {
    connectorName,
    connected: false,
  };
  updated.set(connectorName, { ...current, ...flags });
  return updated;
}

export function isHealthyConnectionResult(result: {
  success?: boolean;
  data?: unknown;
}): boolean {
  const healthy =
    typeof result.data === 'object' &&
    result.data !== null &&
    'healthy' in result.data
      ? Boolean((result.data as { healthy?: boolean }).healthy)
      : false;
  return Boolean(result.success) && healthy;
}
