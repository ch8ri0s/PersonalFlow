import { describe, it, expect, beforeEach } from 'vitest';
import {
  HlcService,
  parseHlc,
  formatHlc,
  compareHlc,
} from '../../../../../src/services/kg/crdt/HlcService';

describe('HlcService', () => {
  let hlc: HlcService;

  beforeEach(() => {
    hlc = new HlcService('test_source');
  });

  describe('formatHlc / parseHlc', () => {
    it('should round-trip through format and parse', () => {
      const ts = { wall_ms: 1715500800000, logical: 42, source_id: 'gmail' };
      const formatted = formatHlc(ts);
      const parsed = parseHlc(formatted);
      expect(parsed).toEqual(ts);
    });

    it('should zero-pad wall_ms to 16 digits', () => {
      const formatted = formatHlc({
        wall_ms: 1,
        logical: 0,
        source_id: 'x',
      });
      expect(formatted).toBe('0000000000000001:0000:x');
    });

    it('should zero-pad logical counter to 4 digits', () => {
      const formatted = formatHlc({
        wall_ms: 0,
        logical: 7,
        source_id: 'x',
      });
      expect(formatted).toBe('0000000000000000:0007:x');
    });

    it('should handle source_id containing colons', () => {
      const ts = {
        wall_ms: 100,
        logical: 1,
        source_id: 'google:calendar',
      };
      const formatted = formatHlc(ts);
      const parsed = parseHlc(formatted);
      expect(parsed.source_id).toBe('google:calendar');
    });
  });

  describe('compareHlc', () => {
    it('should order by wall_ms first', () => {
      const a = formatHlc({ wall_ms: 100, logical: 99, source_id: 'a' });
      const b = formatHlc({ wall_ms: 200, logical: 0, source_id: 'b' });
      expect(compareHlc(a, b)).toBe(-1);
      expect(compareHlc(b, a)).toBe(1);
    });

    it('should order by logical counter when wall_ms is equal', () => {
      const a = formatHlc({ wall_ms: 100, logical: 1, source_id: 'a' });
      const b = formatHlc({ wall_ms: 100, logical: 2, source_id: 'a' });
      expect(compareHlc(a, b)).toBe(-1);
    });

    it('should return 0 for identical timestamps', () => {
      const a = formatHlc({ wall_ms: 100, logical: 1, source_id: 'a' });
      expect(compareHlc(a, a)).toBe(0);
    });

    it('should sort correctly via Array.sort', () => {
      const timestamps = [
        formatHlc({ wall_ms: 300, logical: 0, source_id: 'c' }),
        formatHlc({ wall_ms: 100, logical: 0, source_id: 'a' }),
        formatHlc({ wall_ms: 200, logical: 0, source_id: 'b' }),
      ];
      timestamps.sort(compareHlc);
      expect(parseHlc(timestamps[0]).wall_ms).toBe(100);
      expect(parseHlc(timestamps[1]).wall_ms).toBe(200);
      expect(parseHlc(timestamps[2]).wall_ms).toBe(300);
    });
  });

  describe('now()', () => {
    it('should return a valid HLC string', () => {
      const result = hlc.now();
      const parsed = parseHlc(result);
      expect(parsed.wall_ms).toBeGreaterThan(0);
      expect(parsed.logical).toBe(0);
      expect(parsed.source_id).toBe('test_source');
    });

    it('should produce monotonically increasing timestamps', () => {
      const results: string[] = [];
      for (let i = 0; i < 100; i++) {
        results.push(hlc.now());
      }
      for (let i = 1; i < results.length; i++) {
        expect(compareHlc(results[i - 1], results[i])).toBe(-1);
      }
    });

    it('should increment logical counter for same wall_ms', () => {
      const a = hlc.now();
      const b = hlc.now();
      const parsedA = parseHlc(a);
      const parsedB = parseHlc(b);
      if (parsedA.wall_ms === parsedB.wall_ms) {
        expect(parsedB.logical).toBe(parsedA.logical + 1);
      }
    });
  });

  describe('receive()', () => {
    it('should return HLC greater than both local and remote', () => {
      const local = hlc.now();
      const remote = formatHlc({
        wall_ms: Date.now() + 10000,
        logical: 5,
        source_id: 'remote',
      });
      const received = hlc.receive(remote);
      expect(compareHlc(received, local)).toBe(1);
      expect(compareHlc(received, remote)).toBe(1);
    });

    it('should handle remote with older wall clock', () => {
      const local = hlc.now();
      const remote = formatHlc({
        wall_ms: 1000,
        logical: 0,
        source_id: 'old',
      });
      const received = hlc.receive(remote);
      expect(compareHlc(received, local)).toBe(1);
    });
  });

  describe('parseHlc validation', () => {
    it('should throw on invalid format', () => {
      expect(() => parseHlc('invalid')).toThrow('Invalid HLC format');
      expect(() => parseHlc('123:456')).toThrow('Invalid HLC format');
    });
  });
});
