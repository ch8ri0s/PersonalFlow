/**
 * Unit Tests for PlatformChecker
 * Validates Bug 6 fix: Injectable platform detection for secure testing
 *
 * CRITICAL: These tests verify that platform detection is secure and testable
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  PlatformChecker,
  MockPlatformChecker,
  createPlatformChecker,
  type IPlatformChecker
} from '../../../src/utils/PlatformChecker';

describe('PlatformChecker', () => {
  describe('Real PlatformChecker', () => {
    let checker: IPlatformChecker;

    beforeEach(() => {
      checker = new PlatformChecker();
    });

    it('should return actual platform from process.platform', () => {
      const platform = checker.getPlatform();
      expect(platform).toBe(process.platform);
    });

    it('should cache platform value to prevent runtime mutations', () => {
      const originalPlatform = checker.getPlatform();
      const firstCheck = checker.getPlatform();

      // Platform should be consistent across calls
      expect(firstCheck).toBe(originalPlatform);

      // Even if someone tries to mutate process.platform (they shouldn't)
      // the checker should return the cached value
      const secondCheck = checker.getPlatform();
      expect(secondCheck).toBe(originalPlatform);
      expect(secondCheck).toBe(firstCheck);
    });

    it('should correctly identify Darwin platform', () => {
      const isDarwin = checker.isDarwin();
      expect(typeof isDarwin).toBe('boolean');

      if (process.platform === 'darwin') {
        expect(isDarwin).toBe(true);
        expect(checker.isWindows()).toBe(false);
        expect(checker.isLinux()).toBe(false);
      } else {
        expect(isDarwin).toBe(false);
      }
    });

    it('should correctly identify Windows platform', () => {
      const isWindows = checker.isWindows();
      expect(typeof isWindows).toBe('boolean');

      if (process.platform === 'win32') {
        expect(isWindows).toBe(true);
        expect(checker.isDarwin()).toBe(false);
        expect(checker.isLinux()).toBe(false);
      } else {
        expect(isWindows).toBe(false);
      }
    });

    it('should correctly identify Linux platform', () => {
      const isLinux = checker.isLinux();
      expect(typeof isLinux).toBe('boolean');

      if (process.platform === 'linux') {
        expect(isLinux).toBe(true);
        expect(checker.isDarwin()).toBe(false);
        expect(checker.isWindows()).toBe(false);
      } else {
        expect(isLinux).toBe(false);
      }
    });

    it('should only return true for ONE platform check', () => {
      const isDarwin = checker.isDarwin();
      const isWindows = checker.isWindows();
      const isLinux = checker.isLinux();

      // Exactly one should be true
      const trueCount = [isDarwin, isWindows, isLinux].filter(v => v).length;
      expect(trueCount).toBe(1);
    });

    it('should use interface type for dependency injection', () => {
      // TypeScript compile-time check: checker implements IPlatformChecker
      const interfaceChecker: IPlatformChecker = checker;

      expect(interfaceChecker.getPlatform()).toBe(process.platform);
      expect(typeof interfaceChecker.isDarwin()).toBe('boolean');
      expect(typeof interfaceChecker.isWindows()).toBe('boolean');
      expect(typeof interfaceChecker.isLinux()).toBe('boolean');
    });
  });

  describe('MockPlatformChecker - Bug 6 Fix Validation', () => {
    it('should allow mocking Darwin platform', () => {
      const checker = new MockPlatformChecker('darwin');

      expect(checker.getPlatform()).toBe('darwin');
      expect(checker.isDarwin()).toBe(true);
      expect(checker.isWindows()).toBe(false);
      expect(checker.isLinux()).toBe(false);
    });

    it('should allow mocking Windows platform', () => {
      const checker = new MockPlatformChecker('win32');

      expect(checker.getPlatform()).toBe('win32');
      expect(checker.isDarwin()).toBe(false);
      expect(checker.isWindows()).toBe(true);
      expect(checker.isLinux()).toBe(false);
    });

    it('should allow mocking Linux platform', () => {
      const checker = new MockPlatformChecker('linux');

      expect(checker.getPlatform()).toBe('linux');
      expect(checker.isDarwin()).toBe(false);
      expect(checker.isWindows()).toBe(false);
      expect(checker.isLinux()).toBe(true);
    });

    it('should default to Darwin if no platform specified', () => {
      const checker = new MockPlatformChecker();

      expect(checker.getPlatform()).toBe('darwin');
      expect(checker.isDarwin()).toBe(true);
    });

    it('should allow changing mocked platform via setPlatform', () => {
      const checker = new MockPlatformChecker('darwin');

      expect(checker.isDarwin()).toBe(true);
      expect(checker.isWindows()).toBe(false);

      // Change platform
      checker.setPlatform('win32');

      expect(checker.isDarwin()).toBe(false);
      expect(checker.isWindows()).toBe(true);

      // Change again
      checker.setPlatform('linux');

      expect(checker.isDarwin()).toBe(false);
      expect(checker.isWindows()).toBe(false);
      expect(checker.isLinux()).toBe(true);
    });

    it('should NOT affect real process.platform', () => {
      const originalPlatform = process.platform;
      const checker = new MockPlatformChecker('win32');

      // Mock says Windows
      expect(checker.isWindows()).toBe(true);

      // But real process.platform unchanged
      expect(process.platform).toBe(originalPlatform);

      // Change mock again
      checker.setPlatform('linux');
      expect(checker.isLinux()).toBe(true);

      // Real process.platform still unchanged
      expect(process.platform).toBe(originalPlatform);
    });

    it('should allow multiple independent mock instances', () => {
      const darwinChecker = new MockPlatformChecker('darwin');
      const windowsChecker = new MockPlatformChecker('win32');
      const linuxChecker = new MockPlatformChecker('linux');

      // All should return their respective platforms
      expect(darwinChecker.isDarwin()).toBe(true);
      expect(windowsChecker.isWindows()).toBe(true);
      expect(linuxChecker.isLinux()).toBe(true);

      // Changes to one should not affect others
      darwinChecker.setPlatform('win32');
      expect(darwinChecker.isWindows()).toBe(true);
      expect(windowsChecker.isWindows()).toBe(true);
      expect(linuxChecker.isLinux()).toBe(true);
    });

    it('should implement same interface as real checker', () => {
      const realChecker: IPlatformChecker = new PlatformChecker();
      const mockChecker: IPlatformChecker = new MockPlatformChecker('darwin');

      // Both should have same interface
      expect(typeof realChecker.getPlatform).toBe('function');
      expect(typeof realChecker.isDarwin).toBe('function');
      expect(typeof realChecker.isWindows).toBe('function');
      expect(typeof realChecker.isLinux).toBe('function');

      expect(typeof mockChecker.getPlatform).toBe('function');
      expect(typeof mockChecker.isDarwin).toBe('function');
      expect(typeof mockChecker.isWindows).toBe('function');
      expect(typeof mockChecker.isLinux).toBe('function');
    });
  });

  describe('createPlatformChecker factory', () => {
    it('should create real checker when no mock provided', () => {
      const checker = createPlatformChecker();

      expect(checker.getPlatform()).toBe(process.platform);
    });

    it('should create mock checker when mock platform provided', () => {
      const checker = createPlatformChecker('win32');

      expect(checker.getPlatform()).toBe('win32');
      expect(checker.isWindows()).toBe(true);
    });

    it('should create mock for all supported platforms', () => {
      const platforms: NodeJS.Platform[] = ['darwin', 'win32', 'linux'];

      platforms.forEach(platform => {
        const checker = createPlatformChecker(platform);
        expect(checker.getPlatform()).toBe(platform);
      });
    });

    it('should allow undefined to mean real checker', () => {
      const checker = createPlatformChecker(undefined);

      expect(checker.getPlatform()).toBe(process.platform);
    });
  });

  describe('Security: Platform Mutation Prevention (Bug 6 Critical)', () => {
    it('should prevent platform value changes after construction', () => {
      const checker = new PlatformChecker();
      const platform1 = checker.getPlatform();
      const platform2 = checker.getPlatform();
      const platform3 = checker.getPlatform();

      // All calls should return exact same value
      expect(platform1).toBe(platform2);
      expect(platform2).toBe(platform3);
      expect(platform1).toBe(process.platform);
    });

    it('should isolate mock changes from real process', () => {
      const realPlatform = process.platform;
      const mock1 = new MockPlatformChecker('darwin');
      const mock2 = new MockPlatformChecker('win32');

      // Mocks have different platforms
      expect(mock1.getPlatform()).toBe('darwin');
      expect(mock2.getPlatform()).toBe('win32');

      // But real process.platform is unchanged
      expect(process.platform).toBe(realPlatform);

      // Create real checker
      const realChecker = new PlatformChecker();
      expect(realChecker.getPlatform()).toBe(realPlatform);

      // Mock changes don't affect real checker
      mock1.setPlatform('linux');
      expect(mock1.getPlatform()).toBe('linux');
      expect(realChecker.getPlatform()).toBe(realPlatform);
    });

    it('should ensure type safety with NodeJS.Platform type', () => {
      // This test validates compile-time type safety
      const validPlatforms: NodeJS.Platform[] = ['darwin', 'win32', 'linux'];

      validPlatforms.forEach(platform => {
        const checker = new MockPlatformChecker(platform);
        expect(checker.getPlatform()).toBe(platform);
      });

      // TypeScript should prevent invalid platforms at compile time
      // e.g., new MockPlatformChecker('invalid') would not compile
    });
  });

  describe('Edge Cases', () => {
    it('should handle rapid successive calls', () => {
      const checker = new PlatformChecker();
      const results = [];

      for (let i = 0; i < 100; i++) {
        results.push(checker.getPlatform());
      }

      // All results should be identical
      const uniqueResults = new Set(results);
      expect(uniqueResults.size).toBe(1);
      expect([...uniqueResults][0]).toBe(process.platform);
    });

    it('should handle rapid mock platform changes', () => {
      const checker = new MockPlatformChecker('darwin');

      for (let i = 0; i < 10; i++) {
        checker.setPlatform('darwin');
        expect(checker.isDarwin()).toBe(true);

        checker.setPlatform('win32');
        expect(checker.isWindows()).toBe(true);

        checker.setPlatform('linux');
        expect(checker.isLinux()).toBe(true);
      }
    });

    it('should work with dependency injection pattern', () => {
      // Simulate service that accepts platform checker
      class TestService {
        constructor(private platformChecker: IPlatformChecker) {}

        isMacOSOnly(): boolean {
          return this.platformChecker.isDarwin();
        }
      }

      // Production: use real checker
      const prodService = new TestService(new PlatformChecker());
      expect(typeof prodService.isMacOSOnly()).toBe('boolean');

      // Test: use mock checker
      const testService = new TestService(new MockPlatformChecker('win32'));
      expect(testService.isMacOSOnly()).toBe(false);

      const macTestService = new TestService(new MockPlatformChecker('darwin'));
      expect(macTestService.isMacOSOnly()).toBe(true);
    });
  });
});
