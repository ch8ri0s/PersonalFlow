// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure helpers for useConnectors — extracted so the hook stays under the
 * component-size ratchet (GATE-01).
 */
import { describe, it, expect } from 'vitest';
import {
  parseConnectorAuthPayload,
  setConnectorStatusFlags,
  isHealthyConnectionResult,
  type ConnectorStatus,
} from '../../../src/renderer/src/hooks/app/useConnectors.helpers';

describe('useConnectors.helpers', () => {
  describe('parseConnectorAuthPayload', () => {
    it('maps object payload to ConnectorStatus fields', () => {
      const status = parseConnectorAuthPayload('gmail', 'int-1', {
        connected: true,
        email: 'a@b.c',
        lastSync: '2026-01-01T00:00:00.000Z',
      });
      expect(status).toEqual({
        connectorName: 'gmail',
        connected: true,
        integrationId: 'int-1',
        userEmail: 'a@b.c',
        lastSync: new Date('2026-01-01T00:00:00.000Z'),
      });
    });

    it('treats boolean true payload as connected', () => {
      expect(parseConnectorAuthPayload('x', 'id', true).connected).toBe(true);
      expect(parseConnectorAuthPayload('x', 'id', false).connected).toBe(false);
    });

    it('defaults undefined payload to disconnected', () => {
      expect(parseConnectorAuthPayload('x', undefined, undefined)).toEqual({
        connectorName: 'x',
        connected: false,
        integrationId: undefined,
        userEmail: undefined,
        lastSync: undefined,
      });
    });
  });

  describe('setConnectorStatusFlags', () => {
    it('merges flags onto existing status or creates a stub', () => {
      const prev = new Map<string, ConnectorStatus>([
        [
          'gmail',
          { connectorName: 'gmail', connected: true, isLoading: false },
        ],
      ]);
      const next = setConnectorStatusFlags(prev, 'gmail', { isLoading: true });
      expect(next.get('gmail')).toMatchObject({
        connected: true,
        isLoading: true,
      });
      expect(prev.get('gmail')?.isLoading).toBe(false); // immutable
    });

    it('creates a disconnected stub when connector is unknown', () => {
      const next = setConnectorStatusFlags(new Map(), 'linkedin', {
        error: 'boom',
        isLoading: false,
      });
      expect(next.get('linkedin')).toEqual({
        connectorName: 'linkedin',
        connected: false,
        error: 'boom',
        isLoading: false,
      });
    });
  });

  describe('isHealthyConnectionResult', () => {
    it('requires success and healthy:true object payload', () => {
      expect(
        isHealthyConnectionResult({ success: true, data: { healthy: true } })
      ).toBe(true);
      expect(
        isHealthyConnectionResult({ success: true, data: { healthy: false } })
      ).toBe(false);
      expect(
        isHealthyConnectionResult({ success: false, data: { healthy: true } })
      ).toBe(false);
      expect(isHealthyConnectionResult({ success: true, data: true })).toBe(
        false
      );
    });
  });
});
