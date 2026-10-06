// SPDX-License-Identifier: EUPL-1.2
/**
 * Renderer service id ↔ consent/manifest `integration_type` mapping.
 *
 * Connect actions are keyed by the renderer's service id (`macContacts`),
 * while consent records and privacy manifests are keyed by the backend's
 * `integration_type` (`mac_contacts`). The two vocabularies meet here so the
 * table has exactly one definition (Story 62.2 AC1 / Story 62.5 AC1).
 */
import type { IntegrationType } from '../hooks/useConsent';

/** Service id → `integration_type` used by consent records and manifests */
export const serviceIdToIntegrationType: Record<string, IntegrationType> = {
  gmail: 'gmail',
  linkedin: 'linkedin',
  macContacts: 'mac_contacts',
  outlook: 'outlook',
};

/**
 * Services whose activation must disclose data access first (Story 62.2;
 * `outlook` joined in Story 54.1). `linkedin` and `calendar` are deliberately
 * absent — they are gated by their own flows.
 */
export const CONSENT_GATED_SERVICE_IDS = [
  'gmail',
  'macContacts',
  'outlook',
] as const;

export type ConsentGatedServiceId = (typeof CONSENT_GATED_SERVICE_IDS)[number];

/**
 * Resolve a service id to its `integration_type` when mapped, else `undefined`.
 * Callers that need a string for manifest lookup can fall back to the id.
 */
export function lookupIntegrationType(
  serviceId: string
): IntegrationType | undefined {
  return serviceIdToIntegrationType[serviceId];
}

/**
 * Integration types that authorize ASYNCHRONOUSLY through the RFC 8252
 * loopback flow: connect only opens the system browser and the real
 * completion arrives later as `<type>:oauth:completed`. Their success and
 * consent-recorded confirmations are therefore deferred to that event,
 * correlated by the OAuth `state`. Service id and `integration_type` coincide
 * for both members.
 */
export const ASYNC_OAUTH_INTEGRATION_TYPES: ReadonlySet<string> = new Set([
  'gmail',
  'outlook',
]);

/** True when this service id / integration type authorizes asynchronously */
export function isAsyncOAuthIntegration(serviceIdOrType: string): boolean {
  return ASYNC_OAUTH_INTEGRATION_TYPES.has(toIntegrationType(serviceIdOrType));
}

/** Resolve a service id to its `integration_type`, falling back to the id */
export function toIntegrationType(serviceId: string): string {
  return serviceIdToIntegrationType[serviceId] || serviceId;
}

/** True when connecting this service requires the consent disclosure dialog */
export function isConsentGatedService(
  serviceId: string
): serviceId is ConsentGatedServiceId {
  return (CONSENT_GATED_SERVICE_IDS as readonly string[]).includes(serviceId);
}
