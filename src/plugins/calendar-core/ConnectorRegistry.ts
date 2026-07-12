// SPDX-License-Identifier: EUPL-1.2
/**
 * ConnectorRegistry — maps each {@link CalendarProviderId} to its live
 * {@link ICalendarConnector}. This is the seam that makes the calendar plugin
 * multi-provider: the account resolver only surfaces providers that have a
 * registered connector, and the sync coordinator dispatches per account by
 * looking the connector up here.
 *
 * v1 registers only Google; Microsoft/CalDAV register the same way once their
 * connectors land — no change to the resolver, coordinator, or handlers.
 */
import type { CalendarProviderId, ICalendarConnector } from './types';

export class ConnectorRegistry {
  private readonly connectors = new Map<
    CalendarProviderId,
    ICalendarConnector
  >();

  /** Register a connector under its own `providerId`. Overwrites on re-register. */
  register(connector: ICalendarConnector): void {
    this.connectors.set(connector.providerId, connector);
  }

  get(provider: CalendarProviderId): ICalendarConnector | null {
    return this.connectors.get(provider) ?? null;
  }

  has(provider: CalendarProviderId): boolean {
    return this.connectors.has(provider);
  }

  /** Providers with a registered connector (the resolvable set). */
  providers(): readonly CalendarProviderId[] {
    return [...this.connectors.keys()];
  }

  clear(): void {
    this.connectors.clear();
  }
}
