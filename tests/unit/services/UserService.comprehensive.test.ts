import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { User } from '../../../src/types/database';
import { ServiceResult } from '../../../src/types/services';

// Mock fs
jest.mock('fs', () => ({
  existsSync: jest.fn(),
  readFileSync: jest.fn(),
  writeFileSync: jest.fn(),
}));

// Mock path
jest.mock('path', () => ({
  join: jest.fn((...args) => args.join('/')),
}));

// Mock crypto
jest.mock('crypto', () => ({
  randomUUID: jest.fn(() => 'test-uuid-123'),
}));

// Mock electron
jest.mock('electron', () => ({
  app: {
    getPath: jest.fn(() => '/mock/userData'),
  },
}));

// Mock logger
jest.mock('../../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  },
}));

// Mock db helpers
jest.mock('../../../src/utils/dbHelpers', () => ({
  serializeForStorage: jest.fn((data) => JSON.stringify(data)),
  deserializeFromStorage: jest.fn((data) => {
    try {
      return JSON.parse(data);
    } catch {
      return null;
    }
  }),
}));

// Create mock services
const mockDatabaseService = {
  dbRun: jest.fn(),
  dbGet: jest.fn(),
  dbAll: jest.fn(),
  dbExec: jest.fn(),
};

const mockSettingsService = {
  getAll: jest.fn(),
  set: jest.fn(),
};

// Import service after mocks
import UserService from '../../../src/services/UserService';

describe('UserService - Comprehensive Test Suite', () => {
  let userService: UserService;
  const mockFs = fs as jest.Mocked<typeof fs>;
  const mockCrypto = crypto as jest.Mocked<typeof crypto>;
  
  const mockUser: User = {
    id: 'test-user-id',
    username: 'testuser',
    name: 'Test User',
    email: 'test@example.com',
    preferences: { theme: 'dark', language: 'en' },
    onboarding_completed: 1,
    onboarding_step: 5,
    created_at: '2023-01-01T00:00:00.000Z',
    updated_at: '2023-01-01T00:00:00.000Z',
  };

  beforeEach(() => {
    // Reset all mocks
    jest.clearAllMocks();
    
    // Setup default mock returns
    mockDatabaseService.dbExec.mockResolvedValue(undefined);
    mockDatabaseService.dbGet.mockResolvedValue({ count: 9 }); // Mock table info check
    mockSettingsService.getAll.mockResolvedValue({});
    mockSettingsService.set.mockResolvedValue(true);
    mockCrypto.randomUUID.mockReturnValue('test-uuid-123');
    
    // Create fresh service instance
    userService = new UserService(mockDatabaseService as any, mockSettingsService as any);
  });

  describe('Initialization', () => {
    it('should initialize successfully and create user table', async () => {
      await userService.initialize();
      
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('CREATE TABLE IF NOT EXISTS user_profiles')
      );
      expect(mockDatabaseService.dbGet).toHaveBeenCalledWith(
        expect.stringContaining("SELECT COUNT(*) as count FROM pragma_table_info('user_profiles')")
      );
    });

    it('should not initialize twice', async () => {
      await userService.initialize();
      await userService.initialize(); // Second call
      
      // Should only create table once
      expect(mockDatabaseService.dbRun).toHaveBeenCalledTimes(1);
    });

    it('should handle initialization errors', async () => {
      const error = new Error('Database error');
      mockDatabaseService.dbRun.mockRejectedValue(error);
      
      await expect(userService.initialize()).rejects.toThrow('Database error');
    });

    it('should handle table verification errors', async () => {
      mockDatabaseService.dbGet.mockRejectedValue(new Error('Table verification failed'));
      
      await expect(userService.initialize()).rejects.toThrow('Could not create or verify the user_profiles table.');
    });

    it('should shutdown gracefully', async () => {
      await userService.initialize();
      await userService.shutdown();
      
      // Should clear user data
      expect((userService as any).initialized).toBe(false);
      expect((userService as any).currentUser).toBeNull();
      expect((userService as any).userProfileCache).toBeNull();
    });
  });

  describe('User Profile Loading', () => {
    beforeEach(async () => {
      await userService.initialize();
      jest.clearAllMocks();
    });

    it('should load user profile from database', async () => {
      mockDatabaseService.dbAll.mockResolvedValue([{
        ...mockUser,
        preferences: JSON.stringify(mockUser.preferences)
      }]);
      
      const profile = await userService.loadUserProfile();
      
      expect(profile).toEqual(mockUser);
      expect(mockDatabaseService.dbAll).toHaveBeenCalledWith('SELECT * FROM user_profiles LIMIT 1');
    });

    it('should load user profile from file when database is empty', async () => {
      mockDatabaseService.dbAll.mockResolvedValue([]);
      mockFs.existsSync.mockReturnValue(true);
      mockFs.readFileSync.mockReturnValue(JSON.stringify(mockUser));
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
      
      const profile = await userService.loadUserProfile();
      
      expect(profile).toEqual(expect.objectContaining({
        name: mockUser.name,
        email: mockUser.email
      }));
      expect(mockFs.existsSync).toHaveBeenCalled();
      expect(mockFs.readFileSync).toHaveBeenCalled();
    });

    it('should create default profile when no profile exists', async () => {
      mockDatabaseService.dbAll.mockResolvedValue([]);
      mockFs.existsSync.mockReturnValue(false);
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
      
      const profile = await userService.loadUserProfile();
      
      expect(profile).toEqual(expect.objectContaining({
        id: 'test-uuid-123',
        username: '',
        name: '',
        email: '',
        preferences: {},
        onboarding_completed: 0,
        onboarding_step: 0
      }));
    });

    it('should handle JSON parse errors in file loading', async () => {
      mockDatabaseService.dbAll.mockResolvedValue([]);
      mockFs.existsSync.mockReturnValue(true);
      mockFs.readFileSync.mockReturnValue('invalid-json');
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
      
      const profile = await userService.loadUserProfile();
      
      // Should fall back to default profile
      expect(profile).toEqual(expect.objectContaining({
        id: 'test-uuid-123',
        username: '',
        name: '',
        email: ''
      }));
    });

    it('should handle database errors gracefully', async () => {
      const error = new Error('Database error');
      mockDatabaseService.dbAll.mockRejectedValue(error);
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
      
      const profile = await userService.loadUserProfile();
      
      // Should fall back to default profile
      expect(profile).toEqual(expect.objectContaining({
        id: 'test-uuid-123'
      }));
    });
  });

  describe('User Profile Saving', () => {
    beforeEach(async () => {
      await userService.initialize();
      jest.clearAllMocks();
    });

    it('should update existing user profile', async () => {
      const existingUser = { ...mockUser };
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
      
      const result = await userService.saveUserProfile(existingUser);
      
      expect(result).toEqual(expect.objectContaining({
        id: existingUser.id,
        name: existingUser.name
      }));
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE user_profiles'),
        expect.any(Array)
      );
    });

    it('should insert new user profile when no ID provided', async () => {
      const newUser = { ...mockUser };
      delete newUser.id;
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
      
      const result = await userService.saveUserProfile(newUser);
      
      expect(result.id).toBe('test-uuid-123');
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('INSERT INTO user_profiles'),
        expect.any(Array)
      );
    });

    it('should serialize preferences object', async () => {
      const userWithPrefs = {
        ...mockUser,
        preferences: { theme: 'dark', notifications: true }
      };
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
      
      await userService.saveUserProfile(userWithPrefs);
      
      const updateCall = mockDatabaseService.dbRun.mock.calls[0];
      const serializedPrefs = updateCall[1][3]; // preferences parameter
      expect(serializedPrefs).toBe(JSON.stringify(userWithPrefs.preferences));
    });

    it('should convert boolean onboarding_completed to integer', async () => {
      const userWithBooleanOnboarding = {
        ...mockUser,
        onboarding_completed: true as any
      };
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
      
      await userService.saveUserProfile(userWithBooleanOnboarding);
      
      const updateCall = mockDatabaseService.dbRun.mock.calls[0];
      const onboardingCompleted = updateCall[1][4]; // onboarding_completed parameter
      expect(onboardingCompleted).toBe(1);
    });

    it('should handle null profile gracefully', async () => {
      await expect(userService.saveUserProfile(null as any)).rejects.toThrow('Profile cannot be null');
    });

    it('should handle database save errors', async () => {
      const error = new Error('Database save error');
      mockDatabaseService.dbRun.mockRejectedValue(error);
      
      await expect(userService.saveUserProfile(mockUser)).rejects.toThrow('Database save error');
    });
  });

  describe('Current User Operations', () => {
    beforeEach(async () => {
      await userService.initialize();
      jest.clearAllMocks();
    });

    it('should get current user from cache when valid', async () => {
      // Set up cache
      (userService as any).userProfileCache = mockUser;
      (userService as any).userProfileCacheExpiry = Date.now() + 60000;
      
      const result = await userService.getCurrentUser();
      
      expect(result).toEqual(mockUser);
      expect(mockDatabaseService.dbAll).not.toHaveBeenCalled();
    });

    it('should load user when cache is expired', async () => {
      // Set up expired cache
      (userService as any).userProfileCache = mockUser;
      (userService as any).userProfileCacheExpiry = Date.now() - 1000;
      
      mockDatabaseService.dbAll.mockResolvedValue([{
        ...mockUser,
        preferences: JSON.stringify(mockUser.preferences)
      }]);
      
      const result = await userService.getCurrentUser();
      
      expect(result).toEqual(mockUser);
      expect(mockDatabaseService.dbAll).toHaveBeenCalled();
    });

    it('should throw error when not initialized', async () => {
      const uninitializedService = new UserService(mockDatabaseService as any, mockSettingsService as any);
      
      await expect(uninitializedService.getCurrentUser()).rejects.toThrow('User service not initialized');
    });

    it('should update user profile', async () => {
      mockDatabaseService.dbAll.mockResolvedValue([{
        ...mockUser,
        preferences: JSON.stringify(mockUser.preferences)
      }]);
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
      
      const updateData = { name: 'Updated Name', email: 'updated@example.com' };
      const result = await userService.updateProfile(updateData);
      
      expect(result).toEqual(expect.objectContaining(updateData));
      expect(mockDatabaseService.dbRun).toHaveBeenCalledWith(
        expect.stringContaining('UPDATE user_profiles'),
        expect.any(Array)
      );
    });
  });

  describe('Preferences Management', () => {
    beforeEach(async () => {
      await userService.initialize();
      mockDatabaseService.dbAll.mockResolvedValue([{
        ...mockUser,
        preferences: JSON.stringify(mockUser.preferences)
      }]);
      jest.clearAllMocks();
    });

    it('should get all preferences', async () => {
      const prefs = await userService.getPreferences();
      
      expect(prefs).toEqual(mockUser.preferences);
    });

    it('should get specific preference with default', async () => {
      const theme = await userService.getPreference('theme', 'light');
      const nonExistent = await userService.getPreference('nonexistent', 'default');
      
      expect(theme).toBe('dark');
      expect(nonExistent).toBe('default');
    });

    it('should set specific preference', async () => {
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
      
      const result = await userService.setPreference('newPref', 'newValue');
      
      expect(result).toEqual(expect.objectContaining({
        preferences: expect.objectContaining({
          theme: 'dark',
          language: 'en',
          newPref: 'newValue'
        })
      }));
    });

    it('should update multiple preferences', async () => {
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
      
      const newPrefs = { theme: 'light', fontSize: 14 };
      const result = await userService.updatePreferences(newPrefs);
      
      expect(result.preferences).toEqual(expect.objectContaining(newPrefs));
    });

    it('should handle preferences when they are not an object', async () => {
      mockDatabaseService.dbAll.mockResolvedValue([{
        ...mockUser,
        preferences: null
      }]);
      
      const prefs = await userService.getPreferences();
      
      expect(prefs).toEqual({});
    });

    it('should handle errors in preference updates', async () => {
      const error = new Error('Preference update error');
      mockDatabaseService.dbRun.mockRejectedValue(error);
      
      await expect(userService.updatePreferences({ theme: 'light' })).rejects.toThrow('Preference update error');
    });
  });

  describe('Onboarding Management', () => {
    beforeEach(async () => {
      await userService.initialize();
      mockDatabaseService.dbAll.mockResolvedValue([{
        ...mockUser,
        preferences: JSON.stringify(mockUser.preferences)
      }]);
      jest.clearAllMocks();
    });

    it('should get onboarding status', async () => {
      const status = await userService.getOnboardingStatus();
      
      expect(status).toEqual({
        completed: true,
        step: 5
      });
    });

    it('should update onboarding status', async () => {
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
      
      const result = await userService.updateOnboardingStatus(3, false);
      
      expect(result).toEqual(expect.objectContaining({
        onboarding_step: 3,
        onboarding_completed: 0
      }));
    });

    it('should complete onboarding', async () => {
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
      
      const result = await userService.completeOnboarding();
      
      expect(result.onboarding_completed).toBe(1);
      expect(mockSettingsService.set).toHaveBeenCalledWith('onboarding_completed', true);
    });

    it('should handle onboarding completion errors', async () => {
      const error = new Error('Onboarding completion error');
      mockDatabaseService.dbRun.mockRejectedValue(error);
      
      await expect(userService.completeOnboarding()).rejects.toThrow('Onboarding completion error');
    });

    it('should handle onboarding status update errors', async () => {
      const error = new Error('Status update error');
      mockDatabaseService.dbRun.mockRejectedValue(error);
      
      await expect(userService.updateOnboardingStatus(3)).rejects.toThrow('Status update error');
    });
  });

  describe('ServiceResult Interface Methods', () => {
    beforeEach(async () => {
      await userService.initialize();
      jest.clearAllMocks();
    });

    describe('getById', () => {
      it('should return user when ID matches current user', async () => {
        mockDatabaseService.dbAll.mockResolvedValue([{
          ...mockUser,
          preferences: JSON.stringify(mockUser.preferences)
        }]);
        
        const result = await userService.getById(mockUser.id);
        
        expect(result).toEqual(mockUser);
      });

      it('should return null when ID does not match', async () => {
        mockDatabaseService.dbAll.mockResolvedValue([{
          ...mockUser,
          preferences: JSON.stringify(mockUser.preferences)
        }]);
        
        const result = await userService.getById('different-id');
        
        expect(result).toBeNull();
      });
    });

    describe('create', () => {
      it('should create new user successfully', async () => {
        mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
        
        const userData = { name: 'New User', email: 'new@example.com' };
        const result = await userService.create(userData);
        
        expect(result.success).toBe(true);
        expect(result.data).toEqual(expect.objectContaining(userData));
      });

      it('should handle creation errors', async () => {
        const error = new Error('Creation error');
        mockDatabaseService.dbRun.mockRejectedValue(error);
        
        const result = await userService.create({ name: 'Test' });
        
        expect(result.success).toBe(false);
        expect(result.error).toBe('Creation error');
      });
    });

    describe('update', () => {
      it('should update existing user successfully', async () => {
        mockDatabaseService.dbAll.mockResolvedValue([{
          ...mockUser,
          preferences: JSON.stringify(mockUser.preferences)
        }]);
        mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
        
        const updateData = { name: 'Updated Name' };
        const result = await userService.update(mockUser.id, updateData);
        
        expect(result.success).toBe(true);
        expect(result.data?.name).toBe('Updated Name');
      });

      it('should return error when user not found', async () => {
        mockDatabaseService.dbAll.mockResolvedValue([{
          ...mockUser,
          preferences: JSON.stringify(mockUser.preferences)
        }]);
        
        const result = await userService.update('wrong-id', { name: 'Test' });
        
        expect(result.success).toBe(false);
        expect(result.error).toBe('User not found');
      });

      it('should handle update errors', async () => {
        mockDatabaseService.dbAll.mockResolvedValue([{
          ...mockUser,
          preferences: JSON.stringify(mockUser.preferences)
        }]);
        const error = new Error('Update error');
        mockDatabaseService.dbRun.mockRejectedValue(error);
        
        const result = await userService.update(mockUser.id, { name: 'Test' });
        
        expect(result.success).toBe(false);
        expect(result.error).toBe('Update error');
      });
    });

    describe('delete', () => {
      it('should delete user successfully (reset to default)', async () => {
        mockDatabaseService.dbAll.mockResolvedValue([{
          ...mockUser,
          preferences: JSON.stringify(mockUser.preferences)
        }]);
        mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
        
        const result = await userService.delete(mockUser.id);
        
        expect(result.success).toBe(true);
        expect(result.data).toBe(true);
      });

      it('should return error when user not found', async () => {
        mockDatabaseService.dbAll.mockResolvedValue([{
          ...mockUser,
          preferences: JSON.stringify(mockUser.preferences)
        }]);
        
        const result = await userService.delete('wrong-id');
        
        expect(result.success).toBe(false);
        expect(result.error).toBe('User not found');
      });

      it('should handle delete errors', async () => {
        mockDatabaseService.dbAll.mockResolvedValue([{
          ...mockUser,
          preferences: JSON.stringify(mockUser.preferences)
        }]);
        const error = new Error('Delete error');
        mockDatabaseService.dbRun.mockRejectedValue(error);
        
        const result = await userService.delete(mockUser.id);
        
        expect(result.success).toBe(false);
        expect(result.error).toBe('Delete error');
        expect(result.data).toBe(false);
      });
    });

    describe('getAll', () => {
      it('should return array with current user', async () => {
        mockDatabaseService.dbAll.mockResolvedValue([{
          ...mockUser,
          preferences: JSON.stringify(mockUser.preferences)
        }]);
        
        const result = await userService.getAll();
        
        expect(result).toHaveLength(1);
        expect(result[0]).toEqual(mockUser);
      });
    });
  });

  describe('Profile Picture Management', () => {
    it('should throw error for unimplemented setProfilePicture', async () => {
      await expect(userService.setProfilePicture('/path/to/image.jpg'))
        .rejects.toThrow('setProfilePicture not yet implemented');
    });
  });

  describe('Cache Management', () => {
    beforeEach(async () => {
      await userService.initialize();
      jest.clearAllMocks();
    });

    it('should update cache when saving user profile', async () => {
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
      
      await userService.saveUserProfile(mockUser);
      
      const cache = (userService as any).userProfileCache;
      const expiry = (userService as any).userProfileCacheExpiry;
      
      expect(cache).toEqual(mockUser);
      expect(expiry).toBeGreaterThan(Date.now());
    });

    it('should clear cache on shutdown', async () => {
      // Set up cache
      (userService as any).userProfileCache = mockUser;
      (userService as any).userProfileCacheExpiry = Date.now() + 60000;
      
      await userService.shutdown();
      
      expect((userService as any).userProfileCache).toBeNull();
      expect((userService as any).userProfileCacheExpiry).toBeNull();
    });
  });

  describe('Error Handling and Edge Cases', () => {
    beforeEach(async () => {
      await userService.initialize();
      jest.clearAllMocks();
    });

    it('should handle corrupted preferences gracefully', async () => {
      mockDatabaseService.dbAll.mockResolvedValue([{
        ...mockUser,
        preferences: 'invalid-json{'
      }]);
      
      const prefs = await userService.getPreferences();
      
      expect(prefs).toEqual({});
    });

    it('should handle missing onboarding fields gracefully', async () => {
      const userWithoutOnboarding = {
        ...mockUser,
        onboarding_completed: undefined,
        onboarding_step: undefined
      };
      mockDatabaseService.dbAll.mockResolvedValue([userWithoutOnboarding]);
      
      const status = await userService.getOnboardingStatus();
      
      expect(status).toEqual({
        completed: false,
        step: 0
      });
    });

    it('should handle empty database result', async () => {
      mockDatabaseService.dbAll.mockResolvedValue([]);
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 1 });
      mockFs.existsSync.mockReturnValue(false);
      
      const user = await userService.getCurrentUser();
      
      expect(user).toEqual(expect.objectContaining({
        id: 'test-uuid-123',
        username: '',
        name: '',
        email: ''
      }));
    });
  });
});