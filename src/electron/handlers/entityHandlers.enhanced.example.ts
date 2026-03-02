// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity IPC Handlers with Metrics and Structured Logging Integration
 *
 * This file demonstrates how to integrate metrics and structured logging
 * into IPC handlers. Copy these patterns into actual handler files.
 *
 * Key Integration Points:
 * 1. Use withIPCMetrics wrapper for automatic tracking
 * 2. Log IPC requests and responses
 * 3. Track duration and status
 * 4. Handle errors gracefully
 */

import { ipcMain, IpcMainInvokeEvent } from 'electron';
import { createRequestContext } from '../../utils/requestContext';
import { ServiceResult } from '../../types/services';

// Import metrics and logging
import { withIPCMetrics, trackIPCRequest } from '../../utils/metrics';
import { logIPC, structuredLogger } from '../../utils/logging';

/**
 * Example: Entity IPC handler with observability
 *
 * Pattern 1: Using withIPCMetrics wrapper (Recommended)
 */
// eslint-disable-next-line max-lines-per-function
export function registerEntityHandlersEnhanced(): void {
  /**
   * Create entity handler with automatic metrics
   */
  ipcMain.handle(
    'entity:create',
    withIPCMetrics(
      'entity:create',
      async (event: IpcMainInvokeEvent, params: any) => {
        const context = createRequestContext('ipc:entity:create');

        // Log request
        logIPC.request('Entity create request', context, {
          channel: 'entity:create',
          params: {
            type: params.type,
            hasData: !!params.data,
            dataSize: JSON.stringify(params.data || {}).length,
          },
        });

        try {
          // Call service
          // const result = await entityService.createEntity(params, context);

          const result: ServiceResult<any> = {
            success: true,
            data: { id: 'new-entity' },
          };

          // Log response
          logIPC.response('Entity created successfully', context, {
            channel: 'entity:create',
            result: {
              success: result.success,
              entityId: result.data?.id,
            },
          });

          return result;
        } catch (error) {
          // Log error
          logIPC.error('Entity creation failed', context, {
            channel: 'entity:create',
          });

          structuredLogger.error('IPC entity:create failed', context, {
            error: error as Error,
            service: 'IPCHandler',
            operation: 'entity:create',
            context: {
              entityType: params.type,
            },
          });

          return {
            success: false,
            error: (error as Error).message,
          };
        }
      }
    )
  );

  /**
   * Get entity handler - Pattern 2: Manual tracking
   */
  ipcMain.handle(
    'entity:get',
    async (event: IpcMainInvokeEvent, params: { id: string }) => {
      const context = createRequestContext('ipc:entity:get');
      const startTime = Date.now();

      logIPC.request('Entity get request', context, {
        channel: 'entity:get',
        params: {
          entityId: params.id,
        },
      });

      try {
        // Call service
        // const result = await entityService.getEntity(params.id, context);

        const result: ServiceResult<any> = {
          success: true,
          data: null,
        };

        const duration = Date.now() - startTime;

        // Track IPC metrics manually
        trackIPCRequest('entity:get', duration, 'success');

        logIPC.response('Entity retrieved', context, {
          channel: 'entity:get',
          result: {
            found: !!result.data,
          },
          performance: { duration },
        });

        return result;
      } catch (error) {
        const duration = Date.now() - startTime;

        // Track error
        trackIPCRequest('entity:get', duration, 'error');

        logIPC.error('Entity retrieval failed', context, {
          channel: 'entity:get',
        });

        structuredLogger.error('IPC entity:get failed', context, {
          error: error as Error,
          service: 'IPCHandler',
          operation: 'entity:get',
          context: {
            entityId: params.id,
          },
        });

        return {
          success: false,
          error: (error as Error).message,
        };
      }
    }
  );

  /**
   * Update entity handler
   */
  ipcMain.handle(
    'entity:update',
    withIPCMetrics(
      'entity:update',
      async (event: IpcMainInvokeEvent, params: any) => {
        const context = createRequestContext('ipc:entity:update');

        logIPC.request('Entity update request', context, {
          channel: 'entity:update',
          params: {
            entityId: params.id,
            hasNameUpdate: !!params.name,
            hasDataUpdate: !!params.data,
          },
        });

        try {
          // Call service
          // const result = await entityService.updateEntity(params, context);

          const result: ServiceResult<any> = {
            success: true,
            data: { id: params.id },
          };

          logIPC.response('Entity updated successfully', context, {
            channel: 'entity:update',
            result: {
              success: result.success,
            },
          });

          return result;
        } catch (error) {
          logIPC.error('Entity update failed', context, {
            channel: 'entity:update',
          });

          structuredLogger.error('IPC entity:update failed', context, {
            error: error as Error,
            service: 'IPCHandler',
            operation: 'entity:update',
            context: {
              entityId: params.id,
            },
          });

          return {
            success: false,
            error: (error as Error).message,
          };
        }
      }
    )
  );

  /**
   * Delete entity handler - Important operation, log at warn level
   */
  ipcMain.handle(
    'entity:delete',
    withIPCMetrics(
      'entity:delete',
      async (event: IpcMainInvokeEvent, params: { id: string }) => {
        const context = createRequestContext('ipc:entity:delete');

        // Log deletion attempt (warn level for important actions)
        structuredLogger.security(
          'warn',
          'Entity deletion requested via IPC',
          context,
          {
            event: 'authorization_check',
            resource: 'entity:delete',
            action: 'delete',
            allowed: true, // Assume authorized for example
            ipAddress: undefined, // Not available in Electron IPC
          }
        );

        logIPC.request('Entity delete request', context, {
          channel: 'entity:delete',
          params: {
            entityId: params.id,
          },
        });

        try {
          // Call service
          // const result = await entityService.deleteEntity(params.id, context);

          const result: ServiceResult<void> = {
            success: true,
          };

          logIPC.response('Entity deleted successfully', context, {
            channel: 'entity:delete',
            result: {
              success: result.success,
            },
          });

          return result;
        } catch (error) {
          logIPC.error('Entity deletion failed', context, {
            channel: 'entity:delete',
          });

          structuredLogger.error('IPC entity:delete failed', context, {
            error: error as Error,
            service: 'IPCHandler',
            operation: 'entity:delete',
            context: {
              entityId: params.id,
            },
          });

          return {
            success: false,
            error: (error as Error).message,
          };
        }
      }
    )
  );

  /**
   * Batch operations handler
   */
  ipcMain.handle(
    'entity:batchCreate',
    withIPCMetrics(
      'entity:batchCreate',
      async (event: IpcMainInvokeEvent, params: any) => {
        const context = createRequestContext('ipc:entity:batchCreate');

        logIPC.request('Batch entity create request', context, {
          channel: 'entity:batchCreate',
          params: {
            batchSize: params.entities?.length || 0,
            entityTypes: [
              ...new Set((params.entities || []).map((e: any) => e.type)),
            ],
          },
        });

        try {
          // Call service
          // const result = await entityService.batchCreateEntities(params.entities, context);

          const result: ServiceResult<any> = {
            success: true,
            data: {
              successful: 5,
              failed: 0,
              entities: [],
            },
          };

          logIPC.response('Batch entity create completed', context, {
            channel: 'entity:batchCreate',
            result: {
              successful: result.data.successful,
              failed: result.data.failed,
              successRate: result.data.successful / params.entities.length,
            },
          });

          return result;
        } catch (error) {
          logIPC.error('Batch entity create failed', context, {
            channel: 'entity:batchCreate',
          });

          structuredLogger.error('IPC entity:batchCreate failed', context, {
            error: error as Error,
            service: 'IPCHandler',
            operation: 'entity:batchCreate',
            context: {
              batchSize: params.entities?.length || 0,
            },
          });

          return {
            success: false,
            error: (error as Error).message,
          };
        }
      }
    )
  );

  /**
   * Query entities handler
   */
  ipcMain.handle(
    'entity:query',
    withIPCMetrics(
      'entity:query',
      async (event: IpcMainInvokeEvent, params: any) => {
        const context = createRequestContext('ipc:entity:query');

        logIPC.request('Entity query request', context, {
          channel: 'entity:query',
          params: {
            type: params.type,
            hasNameFilter: !!params.name,
            hasPropertiesFilter: !!params.properties,
            limit: params.limit || 10,
          },
        });

        try {
          // Call service
          // const result = await entityService.queryEntities(params, context);

          const result: ServiceResult<any[]> = {
            success: true,
            data: [],
          };

          logIPC.response('Entity query completed', context, {
            channel: 'entity:query',
            result: {
              resultCount: result.data?.length || 0,
            },
          });

          return result;
        } catch (error) {
          logIPC.error('Entity query failed', context, {
            channel: 'entity:query',
          });

          structuredLogger.error('IPC entity:query failed', context, {
            error: error as Error,
            service: 'IPCHandler',
            operation: 'entity:query',
            context: {
              entityType: params.type,
            },
          });

          return {
            success: false,
            error: (error as Error).message,
          };
        }
      }
    )
  );
}

/**
 * Integration Checklist for IPC Handlers:
 *
 * 1. Add imports:
 *    import { withIPCMetrics, trackIPCRequest } from '../../utils/metrics';
 *    import { logIPC, structuredLogger } from '../../utils/logging';
 *
 * 2. Wrap handlers with withIPCMetrics (Recommended):
 *    ipcMain.handle('channel', withIPCMetrics('channel', async (event, params) => {
 *      // handler code
 *    }));
 *
 * 3. OR manually track metrics:
 *    const startTime = performance.now();
 *    try {
 *      // ... handler code
 *      const duration = performance.now() - startTime;
 *      trackIPCRequest('channel', duration, 'success');
 *    } catch (error) {
 *      const duration = performance.now() - startTime;
 *      trackIPCRequest('channel', duration, 'error');
 *    }
 *
 * 4. Log IPC operations:
 *    - logIPC.request() at the start
 *    - logIPC.response() on success
 *    - logIPC.error() on failure
 *    - structuredLogger.error() for detailed error logging
 *
 * 5. Log important actions:
 *    - Use structuredLogger.security() for sensitive operations (delete, admin actions)
 *    - Include relevant context (entity IDs, user actions)
 *    - Don't log sensitive data (passwords, tokens, PII)
 *
 * 6. Privacy considerations:
 *    - Sanitize parameters in logs
 *    - Don't log full data payloads
 *    - Log data sizes instead of contents
 *    - Mask sensitive fields
 *
 * 7. Performance logging:
 *    - Always include duration in metadata
 *    - Log batch sizes for batch operations
 *    - Log result counts
 *    - Track success/failure rates
 */
