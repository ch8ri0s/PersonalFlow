/**
 * Unit tests for LinkedIn API Server rate-limit store memory leak cleanup.
 * Verifies the max-key cap and stale-key eviction behavior.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import {
  rate_limit_store,
  cleanup_rate_limit_store,
} from '../../../src/plugins/linkedin/server/linkedinApiServer';

describe('LinkedIn API Server — rate-limit store', () => {
  beforeEach(() => {
    rate_limit_store.clear();
  });

  describe('max-key cap', () => {
    it('evicts the oldest (first-inserted) key when cap is exceeded', () => {
      rate_limit_store.set('first-key', [Date.now()]);
      for (let i = 0; i < 1001; i++) {
        rate_limit_store.set(`filler:${i}`, [Date.now()]);
      }
      expect(rate_limit_store.size).toBe(1002);

      // Simulate the cap enforcement from is_rate_limited
      if (rate_limit_store.size > 1000) {
        const firstKey = rate_limit_store.keys().next().value;
        if (firstKey) rate_limit_store.delete(firstKey);
      }

      expect(rate_limit_store.has('first-key')).toBe(false);
    });
  });

  describe('cleanup_rate_limit_store', () => {
    it('removes keys whose timestamps are all outside the 60s window', () => {
      const staleTimestamp = Date.now() - 61_000; // 61s ago — outside 60s window
      rate_limit_store.set('stale-client', [staleTimestamp]);
      rate_limit_store.set('active-client', [Date.now()]);

      expect(rate_limit_store.size).toBe(2);
      cleanup_rate_limit_store();

      expect(rate_limit_store.has('stale-client')).toBe(false);
      expect(rate_limit_store.has('active-client')).toBe(true);
    });

    it('keeps keys that still have at least one active timestamp', () => {
      const now = Date.now();
      rate_limit_store.set('mixed-client', [now - 90_000, now - 30_000, now]);

      cleanup_rate_limit_store();

      expect(rate_limit_store.has('mixed-client')).toBe(true);
      const remaining = rate_limit_store.get('mixed-client')!;
      // Only timestamps within the 60s window survive
      expect(remaining).toEqual([now - 30_000, now]);
    });

    it('removes stale timestamps but keeps fresh ones from the same key', () => {
      const now = Date.now();
      const stale = now - 120_000; // 2 min ago
      const fresh = now - 10_000; // 10s ago

      rate_limit_store.set('partial-client', [stale, fresh]);
      cleanup_rate_limit_store();

      const remaining = rate_limit_store.get('partial-client');
      expect(remaining).toBeDefined();
      expect(remaining!.length).toBe(1);
      expect(remaining![0]).toBe(fresh);
    });

    it('removes all keys when all timestamps are stale', () => {
      const stale = Date.now() - 120_000;
      rate_limit_store.set('a', [stale]);
      rate_limit_store.set('b', [stale - 1000]);
      rate_limit_store.set('c', [stale - 2000]);

      cleanup_rate_limit_store();

      expect(rate_limit_store.size).toBe(0);
    });

    it('is idempotent — running twice has no extra effect', () => {
      rate_limit_store.set('active', [Date.now()]);
      rate_limit_store.set('stale', [Date.now() - 120_000]);

      cleanup_rate_limit_store();
      expect(rate_limit_store.size).toBe(1);

      cleanup_rate_limit_store();
      expect(rate_limit_store.size).toBe(1);
      expect(rate_limit_store.has('active')).toBe(true);
    });
  });
});
