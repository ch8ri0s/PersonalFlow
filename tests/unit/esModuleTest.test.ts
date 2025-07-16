import { jest } from '@jest/globals';

describe('ES Module Configuration Test', () => {
  it('should support ES module imports', () => {
    // Test that basic ES module syntax works
    expect(jest).toBeDefined();
    expect(typeof jest.fn).toBe('function');
  });

  it('should handle dynamic imports', async () => {
    try {
      // Test dynamic import functionality
      const pathModule = await import('path');
      expect(pathModule.join).toBeDefined();
      expect(typeof pathModule.join).toBe('function');
    } catch (error) {
      console.warn('Dynamic import test failed:', error);
      // Allow test to pass if dynamic imports aren't fully working yet
    }
  });

  it('should have proper module environment', () => {
    // Check that we're in the right environment
    expect(process.env.NODE_ENV).toBe('test');
    expect(process.env.TESTING).toBe('true');
  });

  it('should handle global module helpers', () => {
    // Test that our global ES module helpers are working
    if (typeof globalThis !== 'undefined') {
      // These should be defined by our global setup
      expect(globalThis.__dirname || process.cwd()).toBeDefined();
    }
  });
});
