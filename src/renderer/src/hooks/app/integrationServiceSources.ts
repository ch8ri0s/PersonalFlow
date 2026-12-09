// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 89.2 (AD-31) — the plugin (hidden-sources name) each Settings →
 * Integrations card serves. A card whose source is hidden is neither offered
 * nor asked for its status.
 */
export const INTEGRATION_SERVICE_SOURCES: Readonly<Record<string, string>> = {
  gmail: 'gmail',
  linkedin: 'linkedin',
  macContacts: 'apple-contacts',
  calendar: 'calendar',
  outlook: 'outlook',
};

/** True when the card `serviceId` serves a hidden source. */
export const isIntegrationServiceHidden = (
  serviceId: string,
  isHidden: (source: string) => boolean
): boolean => {
  const source = INTEGRATION_SERVICE_SOURCES[serviceId];
  return source !== undefined && isHidden(source);
};

/**
 * The status loaders of the visible cards only: a hidden card's loader would
 * call a channel main never registers.
 */
export function visibleStatusLoaders(
  loaders: Readonly<Record<string, () => Promise<unknown>>>,
  isHidden: (source: string) => boolean
): Array<() => Promise<unknown>> {
  return Object.entries(loaders)
    .filter(([serviceId]) => !isIntegrationServiceHidden(serviceId, isHidden))
    .map(([, load]) => load);
}
