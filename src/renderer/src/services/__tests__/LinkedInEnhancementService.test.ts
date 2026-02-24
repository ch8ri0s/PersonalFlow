// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for Issue #4: LinkedIn API Method Doesn't Exist
 *
 * Problem: Service uses bracket notation for non-existent method:
 * - Line 48: await window.kg['linkedin:saveCredentials'](credentials)
 *
 * Correct API:
 * - await window.kg.invoke('linkedin:saveCredentials', credentials)
 *
 * These tests document the expected behavior with the CORRECT API.
 * They will FAIL until the implementation is fixed.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { LinkedInEnhancementService } from '../LinkedInEnhancementService';

// Mock logger
vi.mock('../../utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('LinkedInEnhancementService - Issue #4: API Pattern', () => {
  let mockInvoke: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    // Mock the CORRECT API structure
    mockInvoke = vi.fn();

    (window as any).kg = {
      invoke: mockInvoke,
    };
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('saveCredentials', () => {
    it('should call window.kg.invoke with correct channel name', async () => {
      const credentials = {
        email: 'test@example.com',
        password: 'test123',
      };

      mockInvoke.mockResolvedValue({
        success: true,
      });

      await LinkedInEnhancementService.saveCredentials(credentials);

      // Should use invoke pattern, not bracket notation
      expect(mockInvoke).toHaveBeenCalledWith(
        'linkedin:saveCredentials',
        credentials
      );
    });

    it('should return true when credentials are saved successfully', async () => {
      const credentials = {
        email: 'test@example.com',
        password: 'test123',
      };

      mockInvoke.mockResolvedValue({
        success: true,
      });

      const result =
        await LinkedInEnhancementService.saveCredentials(credentials);

      expect(result).toBe(true);
    });

    it('should throw error when invoke fails', async () => {
      const credentials = {
        email: 'test@example.com',
        password: 'test123',
      };

      mockInvoke.mockRejectedValue(new Error('LinkedIn service unavailable'));

      await expect(
        LinkedInEnhancementService.saveCredentials(credentials)
      ).rejects.toThrow('LinkedIn service unavailable');
    });
  });

  describe('API Pattern Validation', () => {
    it('should use window.kg.invoke (not bracket notation)', () => {
      // This test documents that the correct API is:
      // window.kg.invoke(channel, data)
      // NOT: window.kg['channel'](data)

      expect(window.kg).toHaveProperty('invoke');
      expect(typeof window.kg.invoke).toBe('function');

      // Bracket notation for methods doesn't work with window.kg
      expect(window.kg['linkedin:saveCredentials']).toBeUndefined();
    });

    it('should pass data as second parameter to invoke', async () => {
      const testData = { test: 'data' };
      mockInvoke.mockResolvedValue({ success: true });

      // Correct pattern: invoke(channel, data)
      await window.kg.invoke('test:channel', testData);

      expect(mockInvoke).toHaveBeenCalledWith('test:channel', testData);
    });
  });

  describe('areCredentialsSet', () => {
    it('should call window.kg.invoke for credential status check', async () => {
      mockInvoke.mockResolvedValue({
        hasCredentials: true,
      });

      const result = await LinkedInEnhancementService.areCredentialsSet();

      expect(mockInvoke).toHaveBeenCalledWith('linkedin:getCredentialStatus');
      expect(result).toBe(true);
    });

    it('should return false when credentials are not set', async () => {
      mockInvoke.mockResolvedValue({
        hasCredentials: false,
      });

      const result = await LinkedInEnhancementService.areCredentialsSet();

      expect(result).toBe(false);
    });

    it('should handle errors and return false', async () => {
      mockInvoke.mockRejectedValue(new Error('Service error'));

      const result = await LinkedInEnhancementService.areCredentialsSet();

      expect(result).toBe(false);
    });
  });
});
