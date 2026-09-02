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

vi.mock('../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: vi.fn(() => ({
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  })),
}));

// Mirror the real preload surface: `contextBridge.exposeInMainWorld('electron', ...)`
// exposes ONLY `platform`, so every IPC call has to go through `kg.invoke`.
// Mocking a non-existent `electron.invoke` here is what previously hid the fact
// that useConnectors was calling a method the preload never exposed.
global.window = {
  electron: {
    platform: 'darwin',
  },
  kg: {
    invoke: vi.fn(),
  },
} as any;

/**
 * The contract under test: every channel the hook uses lives in the unified
 * `connector:*` namespace -- no per-connector hardcoded channels.
 */
const expectOnlyUnifiedConnectorChannels = (): void => {
  const channels = (window.kg.invoke as any).mock.calls.map(
    (call: unknown[]) => call[0]
  );
  expect(channels.length).toBeGreaterThan(0);
  for (const channel of channels) {
    expect(channel).toMatch(/^connector:/);
  }
};

import { useConnectors } from '../../../src/renderer/src/hooks/app/useConnectors';

describe('useConnectors - Architecture: Hardcoded Logic Removal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('HIGH: Should NOT use hardcoded connector-specific logic', () => {
    it('should connect using unified API for all connectors', async () => {
      (window.kg.invoke as any).mockResolvedValue({
        success: true,
        data: { integration_id: 'int-test-123' },
      });

      const { result } = renderHook(() => useConnectors());

      // Connect to multiple connectors
      await act(async () => {
        await result.current.connect('gmail');
        await result.current.connect('linkedin');
        await result.current.connect('salesforce');
      });

      // CRITICAL TEST: Should use unified connector API, NOT hardcoded if/else
      // Current implementation FAILED because lines 237-241 used:
      //   if (connectorName === 'gmail') { window.kg.invoke('gmail:startOAuth') }
      //   else if (connectorName === 'linkedin') { window.kg.invoke('linkedin:startOAuth') }

      // After fix, ALL connectors should use unified API:
      expect(window.kg.invoke).toHaveBeenCalledWith('connector:authenticate', {
        name: 'gmail',
        credentials: undefined,
      });

      expect(window.kg.invoke).toHaveBeenCalledWith('connector:authenticate', {
        name: 'linkedin',
        credentials: undefined,
      });

      expect(window.kg.invoke).toHaveBeenCalledWith('connector:authenticate', {
        name: 'salesforce',
        credentials: undefined,
      });

      // Should NOT call legacy hardcoded handlers
      expect(window.kg.invoke).not.toHaveBeenCalledWith(
        'gmail:startOAuth',
        expect.anything()
      );
      expect(window.kg.invoke).not.toHaveBeenCalledWith(
        'linkedin:startOAuth',
        expect.anything()
      );
    });

    it('should connect using unified API, not hardcoded OAuth flows', async () => {
      (window.kg.invoke as any).mockResolvedValue({
        success: true,
        data: { integration_id: 'int-test-123' },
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
      expect(window.kg.invoke).toHaveBeenCalledWith('connector:authenticate', {
        name: 'gmail',
        credentials: undefined,
      });

      expect(window.kg.invoke).toHaveBeenCalledWith('connector:authenticate', {
        name: 'linkedin',
        credentials: undefined,
      });

      // Should NOT call legacy OAuth handlers
      expect(window.kg.invoke).not.toHaveBeenCalledWith(
        'gmail:startOAuth',
        expect.anything()
      );
      expect(window.kg.invoke).not.toHaveBeenCalledWith(
        'linkedin:startOAuth',
        expect.anything()
      );
    });

    it('should handle new connector without code changes', async () => {
      (window.kg.invoke as any).mockResolvedValue({
        success: true,
        data: { integration_id: 'int-hubspot-999' },
      });

      const { result } = renderHook(() => useConnectors());

      // Connect to NEW connector that was never hardcoded
      await act(async () => {
        await result.current.connect('hubspot', { api_key: 'test-key' });
      });

      // Should work with unified API (no code changes needed)
      expect(window.kg.invoke).toHaveBeenCalledWith('connector:authenticate', {
        name: 'hubspot',
        credentials: { api_key: 'test-key' },
      });

      // Should NOT require any legacy handlers
      expectOnlyUnifiedConnectorChannels();
    });

    it('should NOT have if/else chains checking connector names', async () => {
      (window.kg.invoke as any).mockResolvedValue({
        success: true,
        data: { integration_id: 'int-test' },
      });

      const { result } = renderHook(() => useConnectors());

      // Test multiple connectors - ALL should use same code path
      const connectors = ['connector-a', 'connector-b', 'connector-c'];

      for (const name of connectors) {
        await act(async () => {
          await result.current.connect(name);
        });
      }

      // Verify ALL went through unified API (same pattern for all)
      for (const name of connectors) {
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'connector:authenticate',
          {
            name,
            credentials: undefined,
          }
        );
      }

      // No legacy handlers should be called
      expectOnlyUnifiedConnectorChannels();
    });
  });

  describe('Open/Closed Principle Compliance', () => {
    it('should handle all OAuth connectors uniformly', async () => {
      (window.kg.invoke as any).mockResolvedValue({
        success: true,
        data: { integration_id: 'int-test' },
      });

      const { result } = renderHook(() => useConnectors());

      const oauthConnectors = [
        'gmail',
        'linkedin',
        'github',
        'google-calendar',
      ];

      // ALL OAuth connectors should use the same code path
      for (const name of oauthConnectors) {
        await act(async () => {
          await result.current.connect(name);
        });
      }

      // Verify uniform handling
      for (const name of oauthConnectors) {
        expect(window.kg.invoke).toHaveBeenCalledWith(
          'connector:authenticate',
          {
            name,
            credentials: undefined,
          }
        );
      }

      // NO legacy OAuth calls should exist
      expectOnlyUnifiedConnectorChannels();
    });
  });

  describe('Code Duplication Elimination', () => {
    it('should NOT duplicate connection logic for different connectors', async () => {
      const invokeCallCounts: Record<string, number> = {};

      (window.kg.invoke as any).mockImplementation(async (channel: string) => {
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

      // Should NOT use different channels per connector
      expect(invokeCallCounts['gmail:startOAuth']).toBeUndefined();
      expect(invokeCallCounts['linkedin:startOAuth']).toBeUndefined();
    });

    it('should NOT duplicate OAuth flow logic for different connectors', async () => {
      const invokeCallCounts: Record<string, number> = {};

      (window.kg.invoke as any).mockImplementation(async (channel: string) => {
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
      const manyConnectors = Array.from(
        { length: 15 },
        (_, i) => `connector-${i}`
      );

      (window.kg.invoke as any).mockResolvedValue({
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

      // All should use unified API (at least one call per connector)
      const authenticateCalls = (window.kg.invoke as any).mock.calls.filter(
        (call: any[]) => call[0] === 'connector:authenticate'
      );
      expect(authenticateCalls.length).toBe(15);

      // No legacy handlers
      expectOnlyUnifiedConnectorChannels();
    });
  });
});
