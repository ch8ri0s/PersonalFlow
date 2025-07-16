import * as UserServiceModule from '../../../src/services/UserService';
const UserService = UserServiceModule.default || UserServiceModule;
import type { DatabaseService } from '../../../src/services/DatabaseService';
import type { User, ServiceResult } from '../../../src/types/database';

// Mock DatabaseService
const mockDatabaseService = {
  getDatabase: jest.fn(),
  query: jest.fn(),
  execute: jest.fn(),
  transaction: jest.fn(),
  prepare: jest.fn()
} as jest.Mocked<DatabaseService>;

// Mock logger
jest.mock('../../../src/utils/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
    warn: jest.fn(),
    debug: jest.fn(),
  },
}));

describe('UserService', () => {
  let userService: UserService;
  let mockDb: any;

  beforeEach(() => {
    jest.clearAllMocks();
    
    // Mock database instance
    mockDb = {
      prepare: jest.fn(),
      exec: jest.fn(),
      transaction: jest.fn()
    };
    
    mockDatabaseService.getDatabase.mockReturnValue(mockDb);
    
    userService = new UserService(mockDatabaseService);
  });

  describe('initialization', () => {
    it('should initialize successfully', async () => {
      await expect(userService.initialize()).resolves.toBeUndefined();
    });

    it('should handle initialization errors gracefully', async () => {
      mockDatabaseService.getDatabase.mockImplementation(() => {
        throw new Error('Database connection failed');
      });
      
      await expect(userService.initialize()).rejects.toThrow('Database connection failed');
    });
  });

  describe('getCurrentUser', () => {
    it('should return current user when exists', async () => {
      const mockUser: User = {
        id: 1,
        email: 'test@example.com',
        first_name: 'John',
        last_name: 'Doe',
        created_at: new Date(),
        updated_at: new Date()
      };

      const mockStmt = {
        get: jest.fn().mockReturnValue(mockUser)
      };
      mockDb.prepare.mockReturnValue(mockStmt);

      const result = await userService.getCurrentUser();

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockUser);
      expect(mockDb.prepare).toHaveBeenCalledWith('SELECT * FROM users LIMIT 1');
    });

    it('should return null when no user exists', async () => {
      const mockStmt = {
        get: jest.fn().mockReturnValue(undefined)
      };
      mockDb.prepare.mockReturnValue(mockStmt);

      const result = await userService.getCurrentUser();

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('should handle database errors', async () => {
      mockDb.prepare.mockImplementation(() => {
        throw new Error('Database error');
      });

      const result = await userService.getCurrentUser();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database error');
    });
  });

  describe('createUser', () => {
    it('should create user successfully', async () => {
      const userData = {
        email: 'test@example.com',
        first_name: 'John',
        last_name: 'Doe'
      };

      const mockUser: User = {
        id: 1,
        ...userData,
        created_at: new Date(),
        updated_at: new Date()
      };

      const mockInsertStmt = {
        run: jest.fn().mockReturnValue({ lastInsertRowid: 1 })
      };
      const mockSelectStmt = {
        get: jest.fn().mockReturnValue(mockUser)
      };
      
      mockDb.prepare
        .mockReturnValueOnce(mockInsertStmt)
        .mockReturnValueOnce(mockSelectStmt);

      const result = await userService.createUser(userData);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(mockUser);
      expect(mockInsertStmt.run).toHaveBeenCalledWith(userData);
    });

    it('should handle validation errors', async () => {
      const invalidUserData = {
        email: 'invalid-email',
        first_name: '',
        last_name: 'Doe'
      };

      const result = await userService.createUser(invalidUserData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('validation');
    });

    it('should handle database insertion errors', async () => {
      const userData = {
        email: 'test@example.com',
        first_name: 'John',
        last_name: 'Doe'
      };

      const mockStmt = {
        run: jest.fn().mockImplementation(() => {
          throw new Error('UNIQUE constraint failed');
        })
      };
      mockDb.prepare.mockReturnValue(mockStmt);

      const result = await userService.createUser(userData);

      expect(result.success).toBe(false);
      expect(result.error).toBe('UNIQUE constraint failed');
    });
  });

  describe('updateUser', () => {
    it('should update user successfully', async () => {
      const userId = 1;
      const updateData = {
        first_name: 'Jane',
        last_name: 'Smith'
      };

      const updatedUser: User = {
        id: userId,
        email: 'test@example.com',
        first_name: 'Jane',
        last_name: 'Smith',
        created_at: new Date(),
        updated_at: new Date()
      };

      const mockUpdateStmt = {
        run: jest.fn().mockReturnValue({ changes: 1 })
      };
      const mockSelectStmt = {
        get: jest.fn().mockReturnValue(updatedUser)
      };
      
      mockDb.prepare
        .mockReturnValueOnce(mockUpdateStmt)
        .mockReturnValueOnce(mockSelectStmt);

      const result = await userService.updateUser(userId, updateData);

      expect(result.success).toBe(true);
      expect(result.data).toEqual(updatedUser);
      expect(mockUpdateStmt.run).toHaveBeenCalled();
    });

    it('should handle user not found', async () => {
      const userId = 999;
      const updateData = { first_name: 'Jane' };

      const mockStmt = {
        run: jest.fn().mockReturnValue({ changes: 0 })
      };
      mockDb.prepare.mockReturnValue(mockStmt);

      const result = await userService.updateUser(userId, updateData);

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });

  describe('deleteUser', () => {
    it('should delete user successfully', async () => {
      const userId = 1;

      const mockStmt = {
        run: jest.fn().mockReturnValue({ changes: 1 })
      };
      mockDb.prepare.mockReturnValue(mockStmt);

      const result = await userService.deleteUser(userId);

      expect(result.success).toBe(true);
      expect(mockStmt.run).toHaveBeenCalledWith(userId);
    });

    it('should handle user not found', async () => {
      const userId = 999;

      const mockStmt = {
        run: jest.fn().mockReturnValue({ changes: 0 })
      };
      mockDb.prepare.mockReturnValue(mockStmt);

      const result = await userService.deleteUser(userId);

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });

  describe('shutdown', () => {
    it('should shutdown gracefully', async () => {
      await expect(userService.shutdown()).resolves.toBeUndefined();
    });
  });
});
