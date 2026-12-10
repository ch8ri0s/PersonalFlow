/**
 * User IPC Handlers Unit Tests
 * Tests for user IPC handlers with factory pattern and Zod validation
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerUserHandlers } from '../../../src/electron/handlers/migrated/userHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

describe('User IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    ({ factory, registeredHandlers } = makeMockFactory());

    // Create mock services
    mockServices = {
      kgUserService: {
        getCurrentUser: vi.fn(),
        updateUser: vi.fn(),
        updateProfile: vi.fn(),
        getUserPreferences: vi.fn(),
        setUserPreference: vi.fn(),
        createUser: vi.fn(),
        getOnboardingStatus: vi.fn(),
        updateOnboardingStatus: vi.fn(),
      },
    } as any;

    // Register handlers
    registerUserHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      expectRegisteredChannels(factory, [
        'kg:user:getCurrent',
        'kg:user:update',
        'kg:user:getPreferences',
        'kg:user:setPreference',
        'kg:user:getOnboarding',
        'kg:user:updateOnboarding',
        'kg:user:getEmails',
        'kg:user:addEmail',
        'kg:user:updateEmail',
        'kg:user:removeEmail',
      ]);
    });
  });

  describe('kg:user:getCurrent Handler', () => {
    it('should get current user successfully', async () => {
      const mockResult = {
        success: true,
        data: {
          id: 'user-123',
          type: 'User',
          name: 'John Doe',
          properties: {
            email: 'john@example.com',
            created_at: new Date(),
          },
        },
      };

      mockServices.kgUserService!.getCurrentUser = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:user:getCurrent');
      const result = await handlerConfig.handler();

      expect(result.success).toBe(true);
      expect(result.data.id).toBe('user-123');
      expect(result.data.properties.email).toBe('john@example.com');
      expect(mockServices.kgUserService!.getCurrentUser).toHaveBeenCalled();
    });

    it('should handle no current user', async () => {
      mockServices.kgUserService!.getCurrentUser = vi.fn().mockResolvedValue({
        success: false,
        error: 'No user logged in',
      });

      const handlerConfig = registeredHandlers.get('kg:user:getCurrent');
      const result = await handlerConfig.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('No user logged in');
    });

    it('should return SERVICE_UNAVAILABLE when service is not available', async () => {
      mockServices.kgUserService = undefined;

      const handlerConfig = registeredHandlers.get('kg:user:getCurrent');

      const result = await handlerConfig.handler();
      expect(result).toMatchObject({
        success: false,
        error: 'User service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('kg:user:update Handler', () => {
    const mockCurrentUser = {
      success: true,
      data: {
        id: 'user-123',
        type: 'User',
        name: 'John Doe',
        properties: { email: 'john@example.com' },
      },
    };

    beforeEach(() => {
      mockServices.kgUserService!.getCurrentUser = vi
        .fn()
        .mockResolvedValue(mockCurrentUser);
    });

    it('should update user successfully', async () => {
      const mockResult = {
        success: true,
        data: {
          id: 'user-123',
          type: 'User',
          name: 'Jane Doe',
          properties: {
            email: 'jane@example.com',
            updated_at: new Date(),
          },
        },
      };

      mockServices.kgUserService!.updateProfile = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:user:update');
      const result = await handlerConfig.handler({
        data: { name: 'Jane Doe', email: 'jane@example.com' },
      });

      expect(result.success).toBe(true);
      expect(result.data.name).toBe('Jane Doe');
      expect(mockServices.kgUserService!.updateProfile).toHaveBeenCalledWith(
        'user-123',
        { name: 'Jane Doe', email: 'jane@example.com' }
      );
    });

    it('should update partial user data', async () => {
      const mockResult = {
        success: true,
        data: {
          id: 'user-123',
          type: 'User',
          properties: { avatar_url: 'https://example.com/avatar.jpg' },
        },
      };

      mockServices.kgUserService!.updateProfile = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:user:update');
      await handlerConfig.handler({
        data: { avatar_url: 'https://example.com/avatar.jpg' },
      });

      expect(mockServices.kgUserService!.updateProfile).toHaveBeenCalledWith(
        'user-123',
        expect.objectContaining({
          avatar_url: 'https://example.com/avatar.jpg',
        })
      );
    });

    it('should return SERVICE_UNAVAILABLE when service is not available', async () => {
      mockServices.kgUserService = undefined;

      const handlerConfig = registeredHandlers.get('kg:user:update');

      const result = await handlerConfig.handler({ data: {} });
      expect(result).toMatchObject({
        success: false,
        error: 'User service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should return NOT_FOUND when no current user exists', async () => {
      mockServices.kgUserService!.getCurrentUser = vi.fn().mockResolvedValue({
        success: true,
        data: null,
      });

      const handlerConfig = registeredHandlers.get('kg:user:update');
      const result = await handlerConfig.handler({ data: { name: 'Test' } });

      expect(result).toMatchObject({
        success: false,
        error: 'No current user found',
        code: 'NOT_FOUND',
      });
    });

    it('should handle update failures', async () => {
      mockServices.kgUserService!.updateProfile = vi.fn().mockResolvedValue({
        success: false,
        error: 'Update failed',
      });

      const handlerConfig = registeredHandlers.get('kg:user:update');
      const result = await handlerConfig.handler({ data: { name: 'Test' } });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Update failed');
    });
  });

  describe('kg:user:getPreferences Handler', () => {
    it('should get user preferences successfully', async () => {
      const mockResult = {
        success: true,
        data: {
          theme: 'dark',
          language: 'en',
          notifications: {
            email: true,
            push: false,
          },
        },
      };

      mockServices.kgUserService!.getUserPreferences = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:user:getPreferences');
      const result = await handlerConfig.handler();

      expect(result.success).toBe(true);
      expect(result.data.theme).toBe('dark');
      expect(result.data.language).toBe('en');
      expect(result.data.notifications.email).toBe(true);
      expect(mockServices.kgUserService!.getUserPreferences).toHaveBeenCalled();
    });

    it('should handle empty preferences', async () => {
      mockServices.kgUserService!.getUserPreferences = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: {},
        });

      const handlerConfig = registeredHandlers.get('kg:user:getPreferences');
      const result = await handlerConfig.handler();

      expect(result.success).toBe(true);
      expect(result.data).toEqual({});
    });

    it('should return SERVICE_UNAVAILABLE when service is not available', async () => {
      mockServices.kgUserService = undefined;

      const handlerConfig = registeredHandlers.get('kg:user:getPreferences');

      const result = await handlerConfig.handler();
      expect(result).toMatchObject({
        success: false,
        error: 'User service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('kg:user:setPreference Handler', () => {
    it('should set single preference successfully', async () => {
      const mockResult = {
        success: true,
        data: {
          key: 'theme',
          value: 'light',
        },
      };

      mockServices.kgUserService!.setUserPreference = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:user:setPreference');
      const result = await handlerConfig.handler({
        key: 'theme',
        value: 'light',
      });

      expect(result.success).toBe(true);
      expect(result.data.key).toBe('theme');
      expect(result.data.value).toBe('light');
      expect(
        mockServices.kgUserService!.setUserPreference
      ).toHaveBeenCalledWith('theme', 'light');
    });

    it('should set preference with complex value', async () => {
      const complexValue = {
        email: true,
        push: false,
        frequency: 'daily',
      };

      const mockResult = {
        success: true,
        data: { key: 'notifications', value: complexValue },
      };

      mockServices.kgUserService!.setUserPreference = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:user:setPreference');
      const result = await handlerConfig.handler({
        key: 'notifications',
        value: complexValue,
      });

      expect(result.success).toBe(true);
      expect(result.data.value).toEqual(complexValue);
    });

    it('should set boolean preference', async () => {
      const mockResult = {
        success: true,
        data: { key: 'enable_analytics', value: false },
      };

      mockServices.kgUserService!.setUserPreference = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:user:setPreference');
      await handlerConfig.handler({
        key: 'enable_analytics',
        value: false,
      });

      expect(
        mockServices.kgUserService!.setUserPreference
      ).toHaveBeenCalledWith('enable_analytics', false);
    });

    it('should set numeric preference', async () => {
      const mockResult = {
        success: true,
        data: { key: 'font_size', value: 14 },
      };

      mockServices.kgUserService!.setUserPreference = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:user:setPreference');
      await handlerConfig.handler({
        key: 'font_size',
        value: 14,
      });

      expect(
        mockServices.kgUserService!.setUserPreference
      ).toHaveBeenCalledWith('font_size', 14);
    });

    it('should throw error when service is not available', async () => {
      mockServices.kgUserService = undefined;

      const handlerConfig = registeredHandlers.get('kg:user:setPreference');

      const result = await handlerConfig.handler({
        key: 'theme',
        value: 'dark',
      });
      expect(result).toMatchObject({
        success: false,
        error: 'User service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('should handle preference update failures', async () => {
      mockServices.kgUserService!.setUserPreference = vi
        .fn()
        .mockResolvedValue({
          success: false,
          error: 'Invalid preference key',
        });

      const handlerConfig = registeredHandlers.get('kg:user:setPreference');
      const result = await handlerConfig.handler({
        key: 'invalid_key',
        value: 'test',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid preference key');
    });
  });

  describe('Error Handling', () => {
    it('should handle service throwing exceptions', async () => {
      mockServices.kgUserService!.getCurrentUser = vi
        .fn()
        .mockRejectedValue(new Error('Database connection failed'));

      const handlerConfig = registeredHandlers.get('kg:user:getCurrent');

      await expect(handlerConfig.handler()).rejects.toThrow(
        'Database connection failed'
      );
    });

    it('should handle service returning null/undefined', async () => {
      mockServices.kgUserService!.getCurrentUser = vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'user-123', type: 'User', name: 'Test' },
      });
      mockServices.kgUserService!.updateProfile = vi
        .fn()
        .mockResolvedValue(null);

      const handlerConfig = registeredHandlers.get('kg:user:update');

      // Should still propagate the null result
      const result = await handlerConfig.handler({ data: {} });
      expect(result).toBeNull();
    });

    it('should handle timeout scenarios gracefully', async () => {
      mockServices.kgUserService!.getUserPreferences = vi
        .fn()
        .mockImplementation(() => {
          return new Promise((resolve) => {
            setTimeout(() => resolve({ success: true, data: {} }), 5000);
          });
        });

      const handlerConfig = registeredHandlers.get('kg:user:getPreferences');

      // This should eventually timeout based on Electron's default timeout
      const promise = handlerConfig.handler();
      expect(promise).toBeInstanceOf(Promise);
    });

    it('should handle malformed response from service', async () => {
      mockServices.kgUserService!.getCurrentUser = vi.fn().mockResolvedValue({
        // Missing 'success' field
        data: { id: 'user-123' },
      });

      const handlerConfig = registeredHandlers.get('kg:user:getCurrent');
      const result = await handlerConfig.handler();

      // Should pass through malformed response
      expect(result).not.toHaveProperty('success');
      expect(result.data.id).toBe('user-123');
    });
  });

  describe('User Preferences Edge Cases', () => {
    it('should handle nested preference objects', async () => {
      const nestedPrefs = {
        ui: {
          theme: 'dark',
          sidebar: {
            collapsed: true,
            width: 250,
          },
        },
      };

      const mockResult = {
        success: true,
        data: { key: 'ui_settings', value: nestedPrefs },
      };

      mockServices.kgUserService!.setUserPreference = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:user:setPreference');
      const result = await handlerConfig.handler({
        key: 'ui_settings',
        value: nestedPrefs,
      });

      expect(result.success).toBe(true);
      expect(result.data.value.ui.sidebar.collapsed).toBe(true);
    });

    it('should handle array preference values', async () => {
      const arrayValue = ['contact', 'company', 'meeting'];

      const mockResult = {
        success: true,
        data: { key: 'visible_entities', value: arrayValue },
      };

      mockServices.kgUserService!.setUserPreference = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:user:setPreference');
      await handlerConfig.handler({
        key: 'visible_entities',
        value: arrayValue,
      });

      expect(
        mockServices.kgUserService!.setUserPreference
      ).toHaveBeenCalledWith('visible_entities', arrayValue);
    });

    it('should handle null preference value', async () => {
      const mockResult = {
        success: true,
        data: { key: 'custom_field', value: null },
      };

      mockServices.kgUserService!.setUserPreference = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:user:setPreference');
      await handlerConfig.handler({
        key: 'custom_field',
        value: null,
      });

      expect(
        mockServices.kgUserService!.setUserPreference
      ).toHaveBeenCalledWith('custom_field', null);
    });
  });

  describe('User Update Edge Cases', () => {
    const mockCurrentUser = {
      success: true,
      data: {
        id: 'user-123',
        type: 'User',
        name: 'John Doe',
        properties: { email: 'john@example.com' },
      },
    };

    beforeEach(() => {
      mockServices.kgUserService!.getCurrentUser = vi
        .fn()
        .mockResolvedValue(mockCurrentUser);
    });

    it('should handle empty data object', async () => {
      const mockResult = {
        success: true,
        data: { id: 'user-123', type: 'User' },
      };

      mockServices.kgUserService!.updateProfile = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:user:update');
      await handlerConfig.handler({ data: {} });

      expect(mockServices.kgUserService!.updateProfile).toHaveBeenCalledWith(
        'user-123',
        {}
      );
    });

    it('should handle update with many fields', async () => {
      const largeUpdate = {
        name: 'John Doe',
        email: 'john@example.com',
        avatar_url: 'https://example.com/avatar.jpg',
        bio: 'Software engineer',
        location: 'San Francisco',
        timezone: 'America/Los_Angeles',
        language: 'en',
      };

      const mockResult = {
        success: true,
        data: { id: 'user-123', type: 'User', properties: largeUpdate },
      };

      mockServices.kgUserService!.updateProfile = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:user:update');
      await handlerConfig.handler({ data: largeUpdate });

      expect(mockServices.kgUserService!.updateProfile).toHaveBeenCalledWith(
        'user-123',
        largeUpdate
      );
    });
  });

  describe('kg:user:getOnboarding Handler', () => {
    it('should get onboarding status for a new user', async () => {
      const mockResult = {
        success: true,
        data: { state: 'not_started', step: 1, completed: false },
      };

      mockServices.kgUserService!.getOnboardingStatus = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:user:getOnboarding');
      const result = await handlerConfig.handler();

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        state: 'not_started',
        step: 1,
        completed: false,
      });
      expect(
        mockServices.kgUserService!.getOnboardingStatus
      ).toHaveBeenCalled();
    });

    it('should get onboarding status for a returning user', async () => {
      const mockResult = {
        success: true,
        data: { state: 'completed', step: 3, completed: true },
      };

      mockServices.kgUserService!.getOnboardingStatus = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:user:getOnboarding');
      const result = await handlerConfig.handler();

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        state: 'completed',
        step: 3,
        completed: true,
      });
    });

    it('should return SERVICE_UNAVAILABLE when service is not available', async () => {
      mockServices.kgUserService = undefined;

      const handlerConfig = registeredHandlers.get('kg:user:getOnboarding');

      const result = await handlerConfig.handler();
      expect(result).toMatchObject({
        success: false,
        error: 'User service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('kg:user:updateOnboarding Handler', () => {
    it('should update onboarding step', async () => {
      const mockResult = {
        success: true,
        data: { state: 'in_progress', step: 1, completed: false },
      };

      mockServices.kgUserService!.updateOnboardingStatus = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:user:updateOnboarding');
      const result = await handlerConfig.handler({ step: 1, completed: false });

      expect(result.success).toBe(true);
      expect(result.data.step).toBe(1);
      expect(
        mockServices.kgUserService!.updateOnboardingStatus
      ).toHaveBeenCalledWith(1, false);
    });

    it('should mark onboarding as completed', async () => {
      const mockResult = {
        success: true,
        data: { state: 'completed', step: 3, completed: true },
      };

      mockServices.kgUserService!.updateOnboardingStatus = vi
        .fn()
        .mockResolvedValue(mockResult);

      const handlerConfig = registeredHandlers.get('kg:user:updateOnboarding');
      const result = await handlerConfig.handler({ step: 2, completed: true });

      expect(result.success).toBe(true);
      expect(result.data.completed).toBe(true);
      expect(
        mockServices.kgUserService!.updateOnboardingStatus
      ).toHaveBeenCalledWith(2, true);
    });

    it('should return SERVICE_UNAVAILABLE when service is not available', async () => {
      mockServices.kgUserService = undefined;

      const handlerConfig = registeredHandlers.get('kg:user:updateOnboarding');

      const result = await handlerConfig.handler({ step: 1, completed: false });
      expect(result).toMatchObject({
        success: false,
        error: 'User service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });
});
