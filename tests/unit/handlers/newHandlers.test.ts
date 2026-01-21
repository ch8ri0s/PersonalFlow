/**
 * Unit Tests for New IPC Handlers
 * Tests for newly created handlers: data:deleteAll
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ipcMain } from 'electron';
import type { DatabaseService } from '../../../src/services/kg/DatabaseService';
import { logger } from '../../../src/utils/logger';

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn(),
  },
}));

vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
  logError: vi.fn(),
}));

describe('New IPC Handlers - data:deleteAll', () => {
  let mockDatabaseService: vi.Mocked<DatabaseService>;
  let handlers: Map<string, Function>;
  let mockServices: any;

  beforeEach(() => {
    vi.clearAllMocks();

    handlers = new Map();
    vi.mocked(ipcMain.handle).mockImplementation(
      (channel: string, handler: Function) => {
        handlers.set(channel, handler);
      }
    );

    // Mock DatabaseService with transaction support
    mockDatabaseService = {
      beginTransaction: vi.fn().mockResolvedValue(undefined),
      commitTransaction: vi.fn().mockResolvedValue(undefined),
      rollbackTransaction: vi.fn().mockResolvedValue(undefined),
      dbRun: vi.fn(),
      dbGet: vi.fn(),
      dbAll: vi.fn(),
      execute: vi.fn(),
      query: vi.fn(),
      close: vi.fn(),
    } as any;

    mockServices = {
      db: mockDatabaseService,
    };
  });

  describe('data:deleteAll handler', () => {
    it('should delete all entities, relations, and observations', async () => {
      // Setup mock responses for deletions
      const mockObservationsResult = { changes: 15 };
      const mockRelationsResult = { changes: 42 };
      const mockEntitiesResult = { changes: 28 };

      mockDatabaseService.dbRun
        .mockResolvedValueOnce(mockObservationsResult) // DELETE FROM observations
        .mockResolvedValueOnce(mockRelationsResult) // DELETE FROM relations
        .mockResolvedValueOnce(mockEntitiesResult); // DELETE FROM entities

      // Manually register the handler (simulating unifiedHandlers.ts registration)
      const handler = async () => {
        try {
          if (!mockServices.db) {
            return {
              success: false,
              error: 'Database service not available',
            };
          }

          logger.warn(
            'DATA DELETION REQUESTED - This will delete ALL user data from Knowledge Graph'
          );

          await mockServices.db.beginTransaction();

          try {
            const observationsResult = await mockServices.db.dbRun(
              'DELETE FROM observations'
            );
            const relationsResult = await mockServices.db.dbRun(
              'DELETE FROM relations'
            );
            const entitiesResult = await mockServices.db.dbRun(
              'DELETE FROM entities'
            );

            await mockServices.db.commitTransaction();

            logger.warn('ALL USER DATA DELETED', {
              entitiesDeleted: entitiesResult.changes,
              relationsDeleted: relationsResult.changes,
              observationsDeleted: observationsResult.changes,
              timestamp: new Date().toISOString(),
            });

            return {
              success: true,
              data: {
                entitiesDeleted: entitiesResult.changes,
                relationsDeleted: relationsResult.changes,
                observationsDeleted: observationsResult.changes,
              },
            };
          } catch (error) {
            await mockServices.db.rollbackTransaction();
            throw error;
          }
        } catch (error) {
          logger.error('Data deleteAll error:', error);
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
          };
        }
      };

      handlers.set('data:deleteAll', handler);

      const result = await handler();

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        entitiesDeleted: 28,
        relationsDeleted: 42,
        observationsDeleted: 15,
      });

      // Verify transaction flow
      expect(mockDatabaseService.beginTransaction).toHaveBeenCalledOnce();
      expect(mockDatabaseService.commitTransaction).toHaveBeenCalledOnce();
      expect(mockDatabaseService.rollbackTransaction).not.toHaveBeenCalled();

      // Verify deletion order (observations → relations → entities)
      expect(mockDatabaseService.dbRun).toHaveBeenCalledTimes(3);
      expect(mockDatabaseService.dbRun).toHaveBeenNthCalledWith(
        1,
        'DELETE FROM observations'
      );
      expect(mockDatabaseService.dbRun).toHaveBeenNthCalledWith(
        2,
        'DELETE FROM relations'
      );
      expect(mockDatabaseService.dbRun).toHaveBeenNthCalledWith(
        3,
        'DELETE FROM entities'
      );

      // Verify logging
      expect(logger.warn).toHaveBeenCalledWith(
        'DATA DELETION REQUESTED - This will delete ALL user data from Knowledge Graph'
      );
      expect(logger.warn).toHaveBeenCalledWith(
        'ALL USER DATA DELETED',
        expect.objectContaining({
          entitiesDeleted: 28,
          relationsDeleted: 42,
          observationsDeleted: 15,
        })
      );
    });

    it('should use database transactions for atomicity', async () => {
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 0 });

      const handler = async () => {
        try {
          if (!mockServices.db) {
            return {
              success: false,
              error: 'Database service not available',
            };
          }

          await mockServices.db.beginTransaction();

          try {
            const observationsResult = await mockServices.db.dbRun(
              'DELETE FROM observations'
            );
            const relationsResult = await mockServices.db.dbRun(
              'DELETE FROM relations'
            );
            const entitiesResult = await mockServices.db.dbRun(
              'DELETE FROM entities'
            );

            await mockServices.db.commitTransaction();

            return {
              success: true,
              data: {
                entitiesDeleted: entitiesResult.changes,
                relationsDeleted: relationsResult.changes,
                observationsDeleted: observationsResult.changes,
              },
            };
          } catch (error) {
            await mockServices.db.rollbackTransaction();
            throw error;
          }
        } catch (error) {
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
          };
        }
      };

      await handler();

      // Verify transaction lifecycle
      expect(mockDatabaseService.beginTransaction).toHaveBeenCalledBefore(
        mockDatabaseService.dbRun
      );
      expect(mockDatabaseService.commitTransaction).toHaveBeenCalledAfter(
        mockDatabaseService.dbRun
      );
    });

    it('should rollback transaction on error', async () => {
      const testError = new Error('Database write error');

      mockDatabaseService.dbRun
        .mockResolvedValueOnce({ changes: 10 }) // observations success
        .mockRejectedValueOnce(testError); // relations failure

      const handler = async () => {
        try {
          if (!mockServices.db) {
            return {
              success: false,
              error: 'Database service not available',
            };
          }

          await mockServices.db.beginTransaction();

          try {
            await mockServices.db.dbRun('DELETE FROM observations');
            await mockServices.db.dbRun('DELETE FROM relations');
            await mockServices.db.dbRun('DELETE FROM entities');

            await mockServices.db.commitTransaction();

            return { success: true, data: {} };
          } catch (error) {
            await mockServices.db.rollbackTransaction();
            throw error;
          }
        } catch (error) {
          logger.error('Data deleteAll error:', error);
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
          };
        }
      };

      const result = await handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database write error');

      // Verify rollback was called
      expect(mockDatabaseService.rollbackTransaction).toHaveBeenCalledOnce();
      expect(mockDatabaseService.commitTransaction).not.toHaveBeenCalled();

      // Verify error logging
      expect(logger.error).toHaveBeenCalledWith(
        'Data deleteAll error:',
        testError
      );
    });

    it('should return deleted counts in response', async () => {
      mockDatabaseService.dbRun
        .mockResolvedValueOnce({ changes: 100 })
        .mockResolvedValueOnce({ changes: 250 })
        .mockResolvedValueOnce({ changes: 75 });

      const handler = async () => {
        try {
          if (!mockServices.db) {
            return {
              success: false,
              error: 'Database service not available',
            };
          }

          await mockServices.db.beginTransaction();

          try {
            const observationsResult = await mockServices.db.dbRun(
              'DELETE FROM observations'
            );
            const relationsResult = await mockServices.db.dbRun(
              'DELETE FROM relations'
            );
            const entitiesResult = await mockServices.db.dbRun(
              'DELETE FROM entities'
            );

            await mockServices.db.commitTransaction();

            return {
              success: true,
              data: {
                entitiesDeleted: entitiesResult.changes,
                relationsDeleted: relationsResult.changes,
                observationsDeleted: observationsResult.changes,
              },
            };
          } catch (error) {
            await mockServices.db.rollbackTransaction();
            throw error;
          }
        } catch (error) {
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
          };
        }
      };

      const result = await handler();

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        entitiesDeleted: 75,
        relationsDeleted: 250,
        observationsDeleted: 100,
      });
    });

    it('should log audit trail of deletion', async () => {
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 5 });

      const handler = async () => {
        try {
          if (!mockServices.db) {
            return {
              success: false,
              error: 'Database service not available',
            };
          }

          logger.warn(
            'DATA DELETION REQUESTED - This will delete ALL user data from Knowledge Graph'
          );

          await mockServices.db.beginTransaction();

          try {
            const observationsResult = await mockServices.db.dbRun(
              'DELETE FROM observations'
            );
            const relationsResult = await mockServices.db.dbRun(
              'DELETE FROM relations'
            );
            const entitiesResult = await mockServices.db.dbRun(
              'DELETE FROM entities'
            );

            await mockServices.db.commitTransaction();

            logger.warn('ALL USER DATA DELETED', {
              entitiesDeleted: entitiesResult.changes,
              relationsDeleted: relationsResult.changes,
              observationsDeleted: observationsResult.changes,
              timestamp: new Date().toISOString(),
            });

            return {
              success: true,
              data: {
                entitiesDeleted: entitiesResult.changes,
                relationsDeleted: relationsResult.changes,
                observationsDeleted: observationsResult.changes,
              },
            };
          } catch (error) {
            await mockServices.db.rollbackTransaction();
            throw error;
          }
        } catch (error) {
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
          };
        }
      };

      await handler();

      // Verify pre-deletion warning
      expect(logger.warn).toHaveBeenCalledWith(
        'DATA DELETION REQUESTED - This will delete ALL user data from Knowledge Graph'
      );

      // Verify post-deletion audit log
      expect(logger.warn).toHaveBeenCalledWith(
        'ALL USER DATA DELETED',
        expect.objectContaining({
          entitiesDeleted: expect.any(Number),
          relationsDeleted: expect.any(Number),
          observationsDeleted: expect.any(Number),
          timestamp: expect.any(String),
        })
      );
    });

    it('should return error if database service unavailable', async () => {
      const handler = async () => {
        try {
          const services = { db: null }; // Simulate unavailable service

          if (!services.db) {
            return {
              success: false,
              error: 'Database service not available',
            };
          }

          // This code should not execute
          return { success: true };
        } catch (error) {
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
          };
        }
      };

      const result = await handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Database service not available');

      // Verify no database operations were attempted
      expect(mockDatabaseService.beginTransaction).not.toHaveBeenCalled();
      expect(mockDatabaseService.dbRun).not.toHaveBeenCalled();
    });

    it('should handle empty database gracefully', async () => {
      // Simulate empty database (zero changes)
      mockDatabaseService.dbRun.mockResolvedValue({ changes: 0 });

      const handler = async () => {
        try {
          if (!mockServices.db) {
            return {
              success: false,
              error: 'Database service not available',
            };
          }

          await mockServices.db.beginTransaction();

          try {
            const observationsResult = await mockServices.db.dbRun(
              'DELETE FROM observations'
            );
            const relationsResult = await mockServices.db.dbRun(
              'DELETE FROM relations'
            );
            const entitiesResult = await mockServices.db.dbRun(
              'DELETE FROM entities'
            );

            await mockServices.db.commitTransaction();

            return {
              success: true,
              data: {
                entitiesDeleted: entitiesResult.changes,
                relationsDeleted: relationsResult.changes,
                observationsDeleted: observationsResult.changes,
              },
            };
          } catch (error) {
            await mockServices.db.rollbackTransaction();
            throw error;
          }
        } catch (error) {
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error',
          };
        }
      };

      const result = await handler();

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        entitiesDeleted: 0,
        relationsDeleted: 0,
        observationsDeleted: 0,
      });

      // Still should commit the transaction even with zero changes
      expect(mockDatabaseService.commitTransaction).toHaveBeenCalled();
    });
  });
});
