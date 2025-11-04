/**
 * Code Quality Tests - useConnectors Hardcoded Logic Anti-Pattern
 *
 * Tests for HIGH Issue #6: Hardcoded Logic Anti-Pattern
 * From: CODE_QUALITY_REVIEW_2025-11-04.md
 *
 * These tests verify that useConnectors does NOT use hardcoded if/else chains
 * for connector-specific logic which causes:
 * - Violation of Open/Closed Principle
 * - Requires code changes to add new connectors
 * - Logic duplicated in multiple locations
 * - Doesn't scale as connector count grows
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

// Mock dependencies BEFORE importing the hook
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../../../src/renderer/src/hooks/useToast', () => ({
  useToast: vi.fn(() => ({
    toast: {
      success: vi.fn(),
      error: vi.fn(),
    },
  })),
}));

// Mock window.electron and window.kg
global.window = {
  electron: {
    invoke: vi.fn(),
  },
  kg: {
    invoke: vi.fn(),
  },
} as any;

import { useConnectors } from '../../../src/renderer/src/hooks/app/useConnectors';

describe('useConnectors - Architecture: Hardcoded Logic Removal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('HIGH: Should NOT use hardcoded connector-specific logic', () => {
    it('should load status using unified connector API, not hardcoded if/else', async () => {
      (window.electron.invoke as any).mockResolvedValue({ success: true, data: true });
      (window.kg.invoke as any).mockResolvedValue({ success: true, data: { connected: true } });

      const { result } = renderHook(() => useConnectors());

      // Load status for connectors
      await act(async () => {
        await result.current.loadStatus('gmail', 'int-gmail-123');
        await result.current.loadStatus('linkedin', 'int-linkedin-456');
        await result.current.loadStatus('salesforce', 'int-salesforce-789');
      });

      // CRITICAL TEST: Should use unified connector API, NOT hardcoded if/else
      // Current implementation FAILS because lines 140-143 use:
      //   if (connectorName === 'gmail') { window.kg.invoke('gmail:getStatus') }
      //   else if (connectorName === 'linkedin') { window.kg.invoke('linkedin:getStatus') }

      // After fix, ALL connectors should use unified API:
      expect(window.electron.invoke).toHaveBeenCalledWith('connector:is-authenticated', {
        name: 'gmail',
        integrationId: 'int-gmail-123',
      });

      expect(window.electron.invoke).toHaveBeenCalledWith('connector:is-authenticated', {
        name: 'linkedin',
        integrationId: 'int-linkedin-456',
      });

      expect(window.electron.invoke).toHaveBeenCalledWith('connector:is-authenticated', {
        name: 'salesforce',
        integrationId: 'int-salesforce-789',
      });

      // Should NOT call legacy hardcoded handlers
      expect(window.kg.invoke).not.toHaveBeenCalledWith('gmail:getStatus', expect.anything());
      expect(window.kg.invoke).not.toHaveBeenCalledWith('linkedin:getStatus', expect.anything());
    });

    it('should connect using unified API, not hardcoded OAuth flows', async () => {
      (window.electron.invoke as any).mockResolvedValue({
        success: true,
        data: { integration_id: 'int-test-123' },
      });
      (window.kg.invoke as any).mockResolvedValue({
        success: true,
        data: { authUrl: 'https://oauth.test' },
      });

      const { result } = renderHook(() => useConnectors());

      // Connect without credentials (OAuth flow)
      await act(async () => {
        await result.current.connect('gmail');
        await result.current.connect('linkedin');
      });

      // CRITICAL TEST: Should use unified API, NOT hardcoded if/else
      // Current implementation FAILS because lines 237-241 use:
      //   if (connectorName === 'gmail') { window.kg.invoke('gmail:startOAuth') }
      //   else if (connectorName === 'linkedin') { window.kg.invoke('linkedin:startOAuth') }

      // After fix, should use unified connector API:
      expect(window.electron.invoke).toHaveBeenCalledWith('connector:authenticate', {
        name: 'gmail',
        credentials: undefined,
      });

      expect(window.electron.invoke).toHaveBeenCalledWith('connector:authenticate', {
        name: 'linkedin',
        credentials: undefined,
      });

      // Should NOT call legacy OAuth handlers
      expect(window.kg.invoke).not.toHaveBeenCalledWith('gmail:startOAuth', expect.anything());
      expect(window.kg.invoke).not.toHaveBeenCalledWith('linkedin:startOAuth', expect.anything());
    });

    it('should handle new connector without code changes', async () => {
      (window.electron.invoke as any).mockResolvedValue({
        success: true,
        data: { integration_id: 'int-hubspot-999' },
      });

      const { result } = renderHook(() => useConnectors());

      // Connect to NEW connector that was never hardcoded
      await act(async () => {
        await result.current.connect('hubspot', { api_key: 'test-key' });
      });

      // Should work with unified API (no code changes needed)
      expect(window.electron.invoke).toHaveBeenCalledWith('connector:authenticate', {
        name: 'hubspot',
        credentials: { api_key: 'test-key' },
      });

      // Load status for new connector
      await act(async () => {
        await result.current.loadStatus('hubspot', 'int-hubspot-999');
      });

      expect(window.electron.invoke).toHaveBeenCalledWith('connector:is-authenticated', {
        name: 'hubspot',
        integrationId: 'int-hubspot-999',
      });

      // Should NOT require any legacy handlers
      expect(window.kg.invoke).not.toHaveBeenCalled();
    });

    it('should NOT have if/else chains checking connector names', async () => {
      (window.electron.invoke as any).mockResolvedValue({
        success: true,
        data: { integration_id: 'int-test' },
      });

      const { result } = renderHook(() => useConnectors());

      // Test multiple connectors - ALL should use same code path
      const connectors = ['connector-a', 'connector-b', 'connector-c'];

      for (const name of connectors) {
        await act(async () => {
          await result.current.connect(name);
          await result.current.loadStatus(name, `int-${name}`);
        });
      }

      // Verify ALL went through unified API (same pattern for all)
      for (const name of connectors) {
        expect(window.electron.invoke).toHaveBeenCalledWith('connector:authenticate', {
          name,
          credentials: undefined,
        });

        expect(window.electron.invoke).toHaveBeenCalledWith('connector:is-authenticated', {
          name,
          integrationId: `int-${name}`,
        });
      }

      // No legacy handlers should be called
      expect(window.kg.invoke).not.toHaveBeenCalled();
    });
  });

  describe('Open/Closed Principle Compliance', () => {
    it('should handle all OAuth connectors uniformly', async () => {
      (window.electron.invoke as any).mockResolvedValue({
        success: true,
        data: { integration_id: 'int-test' },
      });

      const { result } = renderHook(() => useConnectors());

      const oauthConnectors = ['gmail', 'linkedin', 'github', 'google-calendar'];

      // ALL OAuth connectors should use the same code path
      for (const name of oauthConnectors) {
        await act(async () => {
          await result.current.connect(name);
        });
      }

      // Verify uniform handling
      for (const name of oauthConnectors) {
        expect(window.electron.invoke).toHaveBeenCalledWith('connector:authenticate', {
          name,
          credentials: undefined,
        });
      }

      // NO legacy OAuth calls should exist
      expect(window.kg.invoke).not.toHaveBeenCalled();
    });
  });

  describe('Code Duplication Elimination', () => {
    it('should NOT duplicate status loading logic for different connectors', async () => {
      const invokeCallCounts: Record<string, number> = {};

      (window.electron.invoke as any).mockImplementation(async (channel: string) => {
        invokeCallCounts[channel] = (invokeCallCounts[channel] || 0) + 1;
        return { success: true, data: true };
      });

      const { result } = renderHook(() => useConnectors());

      await act(async () => {
        await result.current.loadStatus('gmail', 'int-1');
        await result.current.loadStatus('linkedin', 'int-2');
      });

      // Both should use the SAME unified channel
      expect(invokeCallCounts['connector:is-authenticated']).toBe(2);

      // Should NOT use different channels per connector
      expect(invokeCallCounts['gmail:getStatus']).toBeUndefined();
      expect(invokeCallCounts['linkedin:getStatus']).toBeUndefined();
    });

    it('should NOT duplicate OAuth flow logic for different connectors', async () => {
      const invokeCallCounts: Record<string, number> = {};

      (window.electron.invoke as any).mockImplementation(async (channel: string) => {
        invokeCallCounts[channel] = (invokeCallCounts[channel] || 0) + 1;
        return { success: true, data: { integration_id: 'int-test' } };
      });

      const { result } = renderHook(() => useConnectors());

      await act(async () => {
        await result.current.connect('gmail');
        await result.current.connect('linkedin');
      });

      // Both should use the SAME unified channel
      expect(invokeCallCounts['connector:authenticate']).toBe(2);

      // Should NOT use legacy OAuth channels
      expect(invokeCallCounts['gmail:startOAuth']).toBeUndefined();
      expect(invokeCallCounts['linkedin:startOAuth']).toBeUndefined();
    });
  });

  describe('Scalability', () => {
    it('should handle 10+ connectors without performance degradation', async () => {
      const manyConnectors = Array.from({ length: 15 }, (_, i) => `connector-${i}`);

      (window.electron.invoke as any).mockResolvedValue({
        success: true,
        data: { integration_id: 'int-test' },
      });

      const { result } = renderHook(() => useConnectors());

      // Connect all connectors
      const startTime = Date.now();
      for (const name of manyConnectors) {
        await act(async () => {
          await result.current.connect(name);
        });
      }
      const duration = Date.now() - startTime;

      // Should scale linearly (not have O(n²) complexity from if/else chains)
      expect(duration).toBeLessThan(5000); // 5 seconds max for 15 connectors

      // All should use unified API
      expect((window.electron.invoke as any).mock.calls.length).toBe(15);

      // No legacy handlers
      expect(window.kg.invoke).not.toHaveBeenCalled();
    });
  });
});
