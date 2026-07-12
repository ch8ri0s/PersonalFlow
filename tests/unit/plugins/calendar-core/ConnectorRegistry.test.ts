// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for the calendar ConnectorRegistry.
 */
import { describe, it, expect, vi } from 'vitest';
import { ConnectorRegistry } from '../../../../src/plugins/calendar-core/ConnectorRegistry';
import type {
  CalendarProviderId,
  ICalendarConnector,
} from '../../../../src/plugins/calendar-core/types';

function fakeConnector(providerId: CalendarProviderId): ICalendarConnector {
  return {
    providerId,
    listCalendars: vi.fn().mockResolvedValue([]),
    pullEvents: vi.fn(),
    testConnection: vi.fn().mockResolvedValue({ ok: true }),
  };
}

describe('ConnectorRegistry', () => {
  it('registers a connector under its own providerId', () => {
    const registry = new ConnectorRegistry();
    const google = fakeConnector('google');
    registry.register(google);
    expect(registry.get('google')).toBe(google);
    expect(registry.has('google')).toBe(true);
  });

  it('returns null for an unregistered provider', () => {
    const registry = new ConnectorRegistry();
    expect(registry.get('microsoft')).toBeNull();
    expect(registry.has('microsoft')).toBe(false);
  });

  it('lists exactly the registered providers', () => {
    const registry = new ConnectorRegistry();
    registry.register(fakeConnector('google'));
    registry.register(fakeConnector('microsoft'));
    expect([...registry.providers()].sort()).toEqual(['google', 'microsoft']);
  });

  it('overwrites on re-register of the same provider', () => {
    const registry = new ConnectorRegistry();
    const first = fakeConnector('google');
    const second = fakeConnector('google');
    registry.register(first);
    registry.register(second);
    expect(registry.get('google')).toBe(second);
    expect(registry.providers()).toHaveLength(1);
  });

  it('clear() empties the registry', () => {
    const registry = new ConnectorRegistry();
    registry.register(fakeConnector('google'));
    registry.clear();
    expect(registry.providers()).toHaveLength(0);
  });
});
