import { vi } from 'vitest';
// Simple test to verify Jest configuration is working
describe('Jest Configuration Test', () => {
  it('should run tests successfully', () => {
    expect(true).toBe(true);
  });

  it('should have access to test utilities', () => {
    expect(vi).toBeDefined();
    expect(vi.fn).toBeDefined();
  });

  it('should handle async operations', async () => {
    const asyncFunction = vi.fn().mockResolvedValue('test-value');
    const result = await asyncFunction();
    expect(result).toBe('test-value');
    expect(asyncFunction).toHaveBeenCalled();
  });

  it('should mock modules correctly', () => {
    // Test that our mock setup is working
    expect(process.env.NODE_ENV).toBe('test');
    expect(process.env.TESTING).toBe('true');
  });
});
