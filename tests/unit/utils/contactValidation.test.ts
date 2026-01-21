import { vi } from 'vitest';
/**
 * Tests for contact validation middleware with Zod tuple schemas
 */
import { z } from 'zod';
import { createValidationMiddleware } from '../../../src/electron/handlers/middlewares/sharedMiddlewares';
import {
  ContactCreateArgsSchema,
  ContactUpdateArgsSchema,
  ContactDeleteArgsSchema,
  ContactGetByIdArgsSchema,
} from '../../../src/contracts/contacts';

describe('Contact Validation Middleware', () => {
  describe('createValidationMiddleware', () => {
    it('should validate valid contact create arguments', async () => {
      const middleware = createValidationMiddleware(ContactCreateArgsSchema);
      const mockContext = {
        eventName: 'entity:create',
        operation: 'create',
        args: [
          {
            firstName: 'John',
            lastName: 'Doe',
            emails: [{ id: '1', value: 'john@example.com', isPrimary: true }],
            phones: [{ id: '2', value: '+1234567890', isPrimary: true }],
          },
        ],
      };

      const mockNext = vi.fn().mockResolvedValue('success');

      const result = await middleware(mockContext, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(result).toBe('success');
      expect(mockContext.args).toHaveLength(1);
      expect(mockContext.args[0]).toMatchObject({
        firstName: 'John',
        lastName: 'Doe',
      });
    });

    it('should reject invalid contact create arguments', async () => {
      const middleware = createValidationMiddleware(ContactCreateArgsSchema);
      const mockContext = {
        eventName: 'entity:create',
        operation: 'create',
        args: [
          {
            // Missing required firstName and lastName
            emails: 'not-an-array', // Invalid email format
          },
        ],
      };

      const mockNext = vi.fn();

      await expect(middleware(mockContext, mockNext)).rejects.toThrow(
        /Invalid arguments for contact:create/
      );

      expect(mockNext).not.toHaveBeenCalled();
    });

    it('should validate contact update arguments', async () => {
      const middleware = createValidationMiddleware(ContactUpdateArgsSchema);
      const mockContext = {
        eventName: 'entity:update',
        operation: 'update',
        args: [
          '550e8400-e29b-41d4-a716-446655440000', // Valid UUID
          { firstName: 'Jane' }, // Partial update
        ],
      };

      const mockNext = vi.fn().mockResolvedValue('updated');

      const result = await middleware(mockContext, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(result).toBe('updated');
    });

    it('should reject invalid UUID in update arguments', async () => {
      const middleware = createValidationMiddleware(ContactUpdateArgsSchema);
      const mockContext = {
        eventName: 'entity:update',
        operation: 'update',
        args: ['invalid-uuid', { firstName: 'Jane' }],
      };

      const mockNext = vi.fn();

      await expect(middleware(mockContext, mockNext)).rejects.toThrow(
        /Invalid arguments for contact:update/
      );

      expect(mockNext).not.toHaveBeenCalled();
    });

    it('should validate contact delete arguments', async () => {
      const middleware = createValidationMiddleware(ContactDeleteArgsSchema);
      const mockContext = {
        eventName: 'entity:delete',
        operation: 'delete',
        args: ['550e8400-e29b-41d4-a716-446655440000'],
      };

      const mockNext = vi.fn().mockResolvedValue('deleted');

      const result = await middleware(mockContext, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(result).toBe('deleted');
    });

    it('should validate contact getById arguments', async () => {
      const middleware = createValidationMiddleware(ContactGetByIdArgsSchema);
      const mockContext = {
        eventName: 'entity:get',
        operation: 'getById',
        args: ['550e8400-e29b-41d4-a716-446655440000'],
      };

      const mockNext = vi
        .fn()
        .mockResolvedValue({ id: '550e8400-e29b-41d4-a716-446655440000' });

      const result = await middleware(mockContext, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(result).toEqual({ id: '550e8400-e29b-41d4-a716-446655440000' });
    });

    it('should handle non-Zod errors', async () => {
      const middleware = createValidationMiddleware(ContactCreateArgsSchema);
      const mockContext = {
        eventName: 'entity:create',
        operation: 'create',
        args: [
          {
            firstName: 'John',
            lastName: 'Doe',
          },
        ],
      };

      const mockNext = vi.fn().mockRejectedValue(new Error('Database error'));

      await expect(middleware(mockContext, mockNext)).rejects.toThrow(
        'Database error'
      );
    });

    it('should provide detailed validation error messages', async () => {
      const middleware = createValidationMiddleware(ContactCreateArgsSchema);
      const mockContext = {
        eventName: 'entity:create',
        operation: 'create',
        args: [
          {
            firstName: '', // Invalid - empty string
            lastName: 'Doe',
            emails: [
              {
                id: 'invalid',
                value: 'not-an-email', // Invalid email
                isPrimary: 'yes', // Invalid boolean
              },
            ],
          },
        ],
      };

      const mockNext = vi.fn();

      try {
        await middleware(mockContext, mockNext);
        fail('Should have thrown validation error');
      } catch (error: any) {
        expect(error.message).toContain('Invalid arguments for contact:create');
        expect(error.message).toContain('firstName');
        // Should contain specific validation errors
        expect(mockNext).not.toHaveBeenCalled();
      }
    });

    it('should handle email validation in create args', async () => {
      const middleware = createValidationMiddleware(ContactCreateArgsSchema);
      const mockContext = {
        eventName: 'entity:create',
        operation: 'create',
        args: [
          {
            firstName: 'John',
            lastName: 'Doe',
            emails: [
              {
                id: '1',
                value: 'john@example.com', // Valid email
                isPrimary: true,
              },
              {
                id: '2',
                value: 'backup@company.org', // Another valid email
                isPrimary: false,
              },
            ],
          },
        ],
      };

      const mockNext = vi.fn().mockResolvedValue('success');

      const result = await middleware(mockContext, mockNext);

      expect(mockNext).toHaveBeenCalled();
      expect(result).toBe('success');
      expect(mockContext.args[0].emails).toHaveLength(2);
    });
  });
});
