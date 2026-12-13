// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for `bulk-import:execute`, `bulk-import:get-progress`, and
 * `bulk-import:cancel-import`
 * (src/electron/handlers/migrated/bulkImport/executionHandlers.ts).
 *
 * Direct-module test — the parent router test
 * (tests/unit/handlers/bulkImportHandlers.test.ts) only exercises this
 * module indirectly, and `bulk-import:cancel-import` had NO test
 * coverage anywhere before this file.
 *
 * The `inflightImports` Map is module-local state shared by all three
 * channels, so the execute → cancel interaction tests register the
 * handlers once and call both channel handlers against the same module
 * instance.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerBulkImportExecutionHandlers } from '../../../../src/electron/handlers/migrated/bulkImport/executionHandlers';
import { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import type { BulkImportHandlerServices } from '../../../../src/electron/handlers/migrated/bulk-import-services.types';
import { schemas } from '../../../../src/electron/validation/schemas';
import { broadcastKgChange } from '../../../../src/electron/handlers/utils/kgChangeBroadcast';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from '../helpers/handlerTestKit';

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('../../../../src/electron/handlers/utils/kgChangeBroadcast', () => ({
  broadcastKgChange: vi.fn(),
}));

describe('executionHandlers', () => {
  let factory: IPCHandlerFactory;
  let services: BulkImportHandlerServices;
  let registeredHandlers: Map<string, any>;

  const sampleMappings = [
    { csv_column_name: 'first_name', mapped_to_field: 'first_name' },
    { csv_column_name: 'email', mapped_to_field: 'email' },
  ];

  const sessionEntity = {
    success: true,
    data: {
      id: 'session-123',
      properties: {
        filename: 'contacts.csv',
        csv_content: 'first_name,email\nJohn,john@example.com',
      },
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    ({ factory, registeredHandlers } = makeMockFactory());

    services = {
      csvParserService: {
        parseCSVContent: vi.fn(),
      },
      bulkImportService: {
        bulkImport: vi.fn(),
      },
      columnMappingService: {},
      validationService: {},
      duplicateDetectionService: {},
      entityService: {
        getEntity: vi.fn(),
      },
    } as unknown as BulkImportHandlerServices;

    registerBulkImportExecutionHandlers(factory, services);
  });

  function setupParsableSession() {
    (services.entityService.getEntity as any).mockResolvedValue(sessionEntity);
    (services.csvParserService!.parseCSVContent as any).mockResolvedValue({
      success: true,
      data: {
        preview_rows: [{ first_name: 'John', email: 'john@example.com' }],
      },
    });
  }

  it('registers its channels', () => {
    expectRegisteredChannels(factory, [
      'bulk-import:execute',
      'bulk-import:get-progress',
      'bulk-import:cancel-import',
    ]);
  });

  // ==========================================================================
  // bulk-import:execute
  // ==========================================================================

  describe('bulk-import:execute', () => {
    it('happy path: returns result.data spread plus session_id, with exact bulkImport call args', async () => {
      setupParsableSession();
      (services.bulkImportService.bulkImport as any).mockResolvedValue({
        success: true,
        data: {
          total_processed: 1,
          successful: 1,
          failed: 0,
          created: [],
          errors: [],
        },
      });

      const config = registeredHandlers.get('bulk-import:execute')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleMappings,
        import_options: {
          batch_size: 50,
          duplicate_handling: 'skip',
          create_companies: true,
          user_id: 'user-1',
        },
      });

      expect(result).toEqual({
        success: true,
        data: {
          total_processed: 1,
          successful: 1,
          failed: 0,
          created: [],
          errors: [],
          session_id: 'session-123',
          cancelled: false,
        },
      });

      expect(services.bulkImportService.bulkImport).toHaveBeenCalledWith({
        items: [
          {
            entity_type: 'Contact',
            data: { first_name: 'John', email: 'john@example.com' },
            source: 'csv_import_session-123',
          },
        ],
        batch_size: 50,
        auto_deduplicate: true, // duplicate_handling !== 'create_anyway'
        duplicate_handling: 'skip',
        create_relations: true,
        user_id: 'user-1',
        source: 'csv_import_session-123',
        abort_signal: expect.any(AbortSignal),
        refuse_invalid_email: true,
      });
    });

    it('keeps the engine skipped list off the CSV response (Story 90.1)', async () => {
      setupParsableSession();
      (services.bulkImportService.bulkImport as any).mockResolvedValue({
        success: true,
        data: { total_processed: 1, created: [], skipped: [{ id: 'c1' }] },
      });

      const config = registeredHandlers.get('bulk-import:execute')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleMappings,
        import_options: { duplicate_handling: 'skip' },
      });

      expect(result).toEqual({
        success: true,
        data: {
          total_processed: 1,
          created: [],
          session_id: 'session-123',
          cancelled: false,
        },
      });
    });

    it('defaults batch_size to 100 and sets auto_deduplicate:false for create_anyway', async () => {
      setupParsableSession();
      (services.bulkImportService.bulkImport as any).mockResolvedValue({
        success: true,
        data: { total_processed: 1, successful: 1, failed: 0 },
      });

      const config = registeredHandlers.get('bulk-import:execute')!;
      await config.handler({
        session_id: 'session-123',
        mappings: sampleMappings,
        import_options: { duplicate_handling: 'create_anyway' },
      });

      expect(services.bulkImportService.bulkImport).toHaveBeenCalledWith(
        expect.objectContaining({
          batch_size: 100,
          auto_deduplicate: false,
        })
      );
    });

    it('rejects params omitting import_options entirely via the real Zod schema', () => {
      const result = schemas.bulkImport.execute.safeParse({
        session_id: 'session-123',
        mappings: sampleMappings,
        // import_options missing — it is required
      });
      expect(result.success).toBe(false);
    });

    it('rejects an out-of-range batch_size via the real Zod schema', () => {
      const result = schemas.bulkImport.execute.safeParse({
        session_id: 'session-123',
        mappings: sampleMappings,
        import_options: { batch_size: 5000 }, // max 1000
      });
      expect(result.success).toBe(false);
    });

    it('returns SERVICE_UNAVAILABLE for bulkImportService', async () => {
      services.bulkImportService = undefined;
      const config = registeredHandlers.get('bulk-import:execute')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleMappings,
        import_options: {},
      });
      expect(result).toEqual({
        success: false,
        error: 'Bulk Import service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('returns SERVICE_UNAVAILABLE for csvParserService', async () => {
      services.csvParserService = null;
      const config = registeredHandlers.get('bulk-import:execute')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleMappings,
        import_options: {},
      });
      expect(result).toEqual({
        success: false,
        error: 'CSV Parser service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('returns SERVICE_UNAVAILABLE for entityService', async () => {
      services.entityService = undefined;
      const config = registeredHandlers.get('bulk-import:execute')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleMappings,
        import_options: {},
      });
      expect(result).toEqual({
        success: false,
        error: 'Entity service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('throws "Filename not found in session" when the session has no filename (no fallback, unlike validate)', async () => {
      (services.entityService.getEntity as any).mockResolvedValue({
        success: true,
        data: {
          id: 'session-123',
          properties: { csv_content: 'first_name\nJohn' }, // no filename
        },
      });
      const config = registeredHandlers.get('bulk-import:execute')!;
      await expect(
        config.handler({
          session_id: 'session-123',
          mappings: sampleMappings,
          import_options: {},
        })
      ).rejects.toThrow('Filename not found in session');
    });

    it('throws result.error when the bulk import service reports failure', async () => {
      setupParsableSession();
      (services.bulkImportService.bulkImport as any).mockResolvedValue({
        success: false,
        error: 'Import aborted by user',
      });
      const config = registeredHandlers.get('bulk-import:execute')!;
      await expect(
        config.handler({
          session_id: 'session-123',
          mappings: sampleMappings,
          import_options: {},
        })
      ).rejects.toThrow('Import aborted by user');
    });

    // Story 80.2: the import writes through EntityServiceFacade, which
    // announces each batch after its COMMIT (graph-change-entity-writes
    // integration test); the handler no longer broadcasts.
    it('returns the import result without broadcasting kg:change itself', async () => {
      setupParsableSession();
      (services.bulkImportService.bulkImport as any).mockResolvedValue({
        success: true,
        data: {
          total_processed: 4,
          successful: 4,
          failed: 0,
          created: [
            { id: 'contact-1', type: 'Contact' },
            { id: 'contact-2', type: 'Contact' },
            { id: 'company-1', type: 'Company' },
          ],
          updated: [{ id: 'contact-3', type: 'Contact' }],
        },
      });

      const config = registeredHandlers.get('bulk-import:execute')!;
      const result = await config.handler({
        session_id: 'session-123',
        mappings: sampleMappings,
        import_options: {},
      });

      expect(result.success).toBe(true);
      expect(result.data.session_id).toBe('session-123');
      expect(result.data.created).toHaveLength(3);
      expect(broadcastKgChange).not.toHaveBeenCalled();
    });

    it('does not broadcast when created/updated/merged are all empty or missing', async () => {
      setupParsableSession();
      (services.bulkImportService.bulkImport as any).mockResolvedValue({
        success: true,
        data: { total_processed: 0, successful: 0, failed: 0 },
      });

      const config = registeredHandlers.get('bulk-import:execute')!;
      await config.handler({
        session_id: 'session-123',
        mappings: sampleMappings,
        import_options: {},
      });

      expect(broadcastKgChange).not.toHaveBeenCalled();
    });
  });

  // ==========================================================================
  // bulk-import:get-progress
  // ==========================================================================

  describe('bulk-import:get-progress', () => {
    it('happy path: returns progress fields read off session properties', async () => {
      (services.entityService.getEntity as any).mockResolvedValue({
        success: true,
        data: {
          id: 'session-123',
          properties: {
            status: 'in_progress',
            total_rows: 100,
            processed_rows: 50,
            successful_rows: 48,
            failed_rows: 2,
          },
        },
      });

      const config = registeredHandlers.get('bulk-import:get-progress')!;
      const result = await config.handler({ session_id: 'session-123' });

      expect(result).toEqual({
        success: true,
        data: {
          status: 'in_progress',
          total_rows: 100,
          processed_rows: 50,
          successful_rows: 48,
          failed_rows: 2,
        },
      });
      expect(services.entityService.getEntity).toHaveBeenCalledWith(
        'session-123'
      );
    });

    it('rejects an empty session_id via the real Zod schema', () => {
      const result = schemas.bulkImport.getProgress.safeParse({
        session_id: '',
      });
      expect(result.success).toBe(false);
    });

    it('returns SERVICE_UNAVAILABLE when entityService is missing', async () => {
      services.entityService = undefined;
      const config = registeredHandlers.get('bulk-import:get-progress')!;
      const result = await config.handler({ session_id: 'session-123' });
      expect(result).toEqual({
        success: false,
        error: 'Entity service not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });

    it('throws result.error when the session lookup fails', async () => {
      (services.entityService.getEntity as any).mockResolvedValue({
        success: false,
        error: 'Entity not found',
      });
      const config = registeredHandlers.get('bulk-import:get-progress')!;
      await expect(config.handler({ session_id: 'missing' })).rejects.toThrow(
        'Entity not found'
      );
    });

    it('throws the "Session not found" fallback when lookup fails without an error message', async () => {
      (services.entityService.getEntity as any).mockResolvedValue({
        success: false,
      });
      const config = registeredHandlers.get('bulk-import:get-progress')!;
      await expect(config.handler({ session_id: 'missing' })).rejects.toThrow(
        'Session not found'
      );
    });
  });

  // ==========================================================================
  // bulk-import:cancel-import (previously untested anywhere)
  // ==========================================================================

  describe('bulk-import:cancel-import', () => {
    it('returns {cancelled:false} as a SUCCESSFUL response when no import is in flight', async () => {
      const config = registeredHandlers.get('bulk-import:cancel-import')!;
      const result = await config.handler({ session_id: 'never-started' });
      // DW-1132 re-review: the stop is kept for a run that may not have
      // reached main yet, and says so, so the renderer keeps "Stopping…".
      expect(result).toEqual({
        success: true,
        data: { cancelled: false, queued: true },
      });
    });

    it('reuses the getProgress session_id schema and rejects an empty session_id', () => {
      // Source comment: "reuses session_id schema"
      const registered = registeredHandlers.get('bulk-import:cancel-import')!;
      expect(registered.schema).toBe(schemas.bulkImport.getProgress);
      const result = registered.schema.safeParse({ session_id: '' });
      expect(result.success).toBe(false);
    });

    it('aborts a running import: cancel during a pending execute returns {cancelled:true} and fires the AbortSignal', async () => {
      setupParsableSession();

      let capturedSignal: AbortSignal | undefined;
      let resolveImport!: (value: any) => void;
      (services.bulkImportService.bulkImport as any).mockImplementation(
        (options: any) => {
          capturedSignal = options.abort_signal;
          return new Promise((resolve) => {
            resolveImport = resolve;
          });
        }
      );

      const executeConfig = registeredHandlers.get('bulk-import:execute')!;
      const cancelConfig = registeredHandlers.get('bulk-import:cancel-import')!;

      // Start a non-resolving execute.
      const executePromise = executeConfig.handler({
        session_id: 'session-cancel',
        mappings: sampleMappings,
        import_options: {},
      });

      // Let the handler reach the bulkImport call.
      await vi.waitFor(() => {
        expect(capturedSignal).toBeDefined();
      });
      expect(capturedSignal!.aborted).toBe(false);

      // Cancel it.
      const cancelResult = await cancelConfig.handler({
        session_id: 'session-cancel',
      });
      expect(cancelResult).toEqual({
        success: true,
        data: { cancelled: true },
      });
      expect(capturedSignal!.aborted).toBe(true);

      // Unblock the import (service returns a cancelled failure).
      resolveImport({ success: false, error: 'Import cancelled' });
      await expect(executePromise).rejects.toThrow('Import cancelled');

      // The finally block removed the map entry — a second cancel is a no-op.
      const secondCancel = await cancelConfig.handler({
        session_id: 'session-cancel',
      });
      expect(secondCancel).toEqual({
        success: true,
        data: { cancelled: false },
      });
    });

    /** Start an execute whose bulkImport waits; resolves it on demand. */
    async function pendingExecute(sessionId: string) {
      setupParsableSession();
      let capturedSignal: AbortSignal | undefined;
      let resolveImport!: (value: any) => void;
      (services.bulkImportService.bulkImport as any).mockImplementation(
        (options: any) => {
          capturedSignal = options.abort_signal;
          return new Promise((resolve) => {
            resolveImport = resolve;
          });
        }
      );
      const executePromise = registeredHandlers
        .get('bulk-import:execute')!
        .handler({
          session_id: sessionId,
          mappings: sampleMappings,
          import_options: {},
        });
      await vi.waitFor(() => expect(capturedSignal).toBeDefined());
      return { executePromise, resolve: (value: any) => resolveImport(value) };
    }

    it('DW-1132: a stop before every row ran answers cancelled:true with the partial counts', async () => {
      const run = await pendingExecute('session-stop');
      await registeredHandlers
        .get('bulk-import:cancel-import')!
        .handler({ session_id: 'session-stop' });

      // The engine stops between batches and resolves with what it saved:
      // the one parsed row was never processed.
      run.resolve({
        success: true,
        data: { total_processed: 0, created: [], errors: [] },
      });

      await expect(run.executePromise).resolves.toEqual({
        success: true,
        data: {
          total_processed: 0,
          created: [],
          errors: [],
          session_id: 'session-stop',
          cancelled: true,
        },
      });
    });

    it('DW-1132: a stop that lands after the last row is not reported as a stop', async () => {
      const run = await pendingExecute('session-late-stop');
      await registeredHandlers
        .get('bulk-import:cancel-import')!
        .handler({ session_id: 'session-late-stop' });

      run.resolve({
        success: true,
        data: { total_processed: 1, created: [{ id: 'c1' }], errors: [] },
      });

      const result = await run.executePromise;
      expect(result.data.cancelled).toBe(false);
    });

    /** bulkImport resolves at once, recording the signal it was given. */
    function recordSignal() {
      const signals: AbortSignal[] = [];
      (services.bulkImportService.bulkImport as any).mockImplementation(
        async (options: any) => {
          signals.push(options.abort_signal);
          return {
            success: true,
            data: {
              total_processed: options.abort_signal.aborted ? 0 : 1,
              created: [],
              errors: [],
            },
          };
        }
      );
      return signals;
    }

    it('DW-1132 review: Stop while execute is still re-reading the file stops the import', async () => {
      setupParsableSession();
      let releaseSession!: () => void;
      (services.entityService.getEntity as any).mockImplementation(
        () =>
          new Promise((resolve) => {
            releaseSession = () => resolve(sessionEntity);
          })
      );
      const signals = recordSignal();

      const executePromise = registeredHandlers
        .get('bulk-import:execute')!
        .handler({
          session_id: 'session-early-stop',
          mappings: sampleMappings,
          import_options: {},
        });
      await vi.waitFor(() => expect(releaseSession).toBeDefined());

      await registeredHandlers
        .get('bulk-import:cancel-import')!
        .handler({ session_id: 'session-early-stop' });
      releaseSession();

      const result = await executePromise;
      expect(signals[0].aborted).toBe(true);
      expect(result.data.cancelled).toBe(true);
    });

    it('DW-1132 review: Stop that reaches main before execute starts still stops it', async () => {
      setupParsableSession();
      const signals = recordSignal();

      await registeredHandlers
        .get('bulk-import:cancel-import')!
        .handler({ session_id: 'session-stop-first' });
      const result = await registeredHandlers
        .get('bulk-import:execute')!
        .handler({
          session_id: 'session-stop-first',
          mappings: sampleMappings,
          import_options: {},
        });

      expect(signals[0].aborted).toBe(true);
      expect(result.data.cancelled).toBe(true);

      // The early stop is used up: the next run is not stopped.
      await registeredHandlers.get('bulk-import:execute')!.handler({
        session_id: 'session-stop-first',
        mappings: sampleMappings,
        import_options: {},
      });
      expect(signals[1].aborted).toBe(false);
    });

    it('DW-1132 review: a Stop that arrives after the import finished does not stop a later run', async () => {
      setupParsableSession();
      const signals = recordSignal();
      const run = () =>
        registeredHandlers.get('bulk-import:execute')!.handler({
          session_id: 'session-after',
          mappings: sampleMappings,
          import_options: {},
        });

      await run();
      await registeredHandlers
        .get('bulk-import:cancel-import')!
        .handler({ session_id: 'session-after' });
      await run();

      expect(signals.map((signal) => signal.aborted)).toEqual([false, false]);
    });

    it('cleans up the inflight map even when bulkImport throws (finally block)', async () => {
      setupParsableSession();
      (services.bulkImportService.bulkImport as any).mockRejectedValue(
        new Error('Service exploded mid-import')
      );

      const executeConfig = registeredHandlers.get('bulk-import:execute')!;
      const cancelConfig = registeredHandlers.get('bulk-import:cancel-import')!;

      await expect(
        executeConfig.handler({
          session_id: 'session-throw',
          mappings: sampleMappings,
          import_options: {},
        })
      ).rejects.toThrow('Service exploded mid-import');

      // Cleanup happened despite the throw: cancel finds nothing running.
      const cancelResult = await cancelConfig.handler({
        session_id: 'session-throw',
      });
      expect(cancelResult).toEqual({
        success: true,
        data: { cancelled: false },
      });
    });

    it('cleans up the inflight map after a successful execute (cancel afterwards is a no-op)', async () => {
      setupParsableSession();
      (services.bulkImportService.bulkImport as any).mockResolvedValue({
        success: true,
        data: { total_processed: 1, successful: 1, failed: 0 },
      });

      const executeConfig = registeredHandlers.get('bulk-import:execute')!;
      const cancelConfig = registeredHandlers.get('bulk-import:cancel-import')!;

      await executeConfig.handler({
        session_id: 'session-done',
        mappings: sampleMappings,
        import_options: {},
      });

      const cancelResult = await cancelConfig.handler({
        session_id: 'session-done',
      });
      expect(cancelResult).toEqual({
        success: true,
        data: { cancelled: false },
      });
    });
  });
});
