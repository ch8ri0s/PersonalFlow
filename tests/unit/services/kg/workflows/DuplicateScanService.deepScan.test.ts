// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 5.14: Service-level tests for DuplicateScanService.runFullScan() with
 * the deep-scan prelude wired in (or absent).
 *
 * Goals:
 *   - AC7 regression: when no DeepScanDeps are injected, runFullScan behaves
 *     exactly as it did pre-5.14 — no settings reads, no Gmail interaction.
 *   - AC2/AC4: when setDeepScanDeps(...) has been called, the deep-scan
 *     prelude runs BEFORE the existing dedup pipeline. We assert ordering
 *     by checking that `getSetting('gmail_deep_scan_pending')` is invoked
 *     before any DB query the service runs.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DuplicateScanService } from '../../../../../src/services/kg/workflows/DuplicateScanService';
import {
  GMAIL_DEEP_SCAN_PENDING_KEY,
  type DeepScanDeps,
} from '../../../../../src/services/kg/workflows/DuplicateScanDeepGmail';

// Story 89.1: pins the deep-scan wiring with the AD-31 list inactive (the
// hidden-Gmail skip is covered in DuplicateScanDeepGmail.test.ts).
vi.mock('../../../../../src/shared/hiddenSources', async (importOriginal) =>
  (await import('../../../../helpers/hiddenSourcesMock')).mockHiddenSources(
    importOriginal
  )
);
import { setHiddenSources } from '../../../../helpers/hiddenSourcesMock';
setHiddenSources([]);

vi.mock('../../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

/**
 * Build the minimal `DatabaseService`-shaped mock that DuplicateScanService
 * needs from BaseService. BaseService.executeQuery() calls
 * `this.db.db.prepare(sql).all(...params)` — note the nested `.db` — and
 * ensureInitializedSync() calls `this.db.isConnected()`.
 */
function buildMockDb(callOrder: string[]): unknown {
  const allFn = vi.fn().mockImplementation(() => {
    callOrder.push('db.all');
    return [];
  });
  const runFn = vi.fn().mockImplementation(() => {
    callOrder.push('db.run');
    return { changes: 0, lastInsertRowid: 0 };
  });

  const stmt = {
    all: allFn,
    get: vi.fn().mockReturnValue(null),
    run: runFn,
  };

  // BaseService.executeQuery prepares via the canonical top-level prepare();
  // the legacy nested `.db.prepare` is kept (sharing the same mock) for any
  // remaining raw-handle consumers.
  const prepareMock = vi.fn().mockReturnValue(stmt);
  return {
    isConnected: () => true,
    prepare: prepareMock,
    db: {
      prepare: prepareMock,
      exec: vi.fn(),
    },
  };
}

describe('DuplicateScanService.runFullScan — deep-scan prelude', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('AC7 regression — no deps wired', () => {
    it('runFullScan completes without invoking the deep-scan prelude', async () => {
      const callOrder: string[] = [];
      const db = buildMockDb(callOrder);

      const service = new DuplicateScanService(db as never);
      await service.initialize();
      const result = await service.runFullScan({
        entity_types: ['Contact'],
      });

      expect(result.success).toBe(true);
      // No deps means no settings access at all.
      expect(callOrder).not.toContain('settings.getSetting');
      // The pipeline still ran (at least one DB read for entities).
      expect(callOrder.some((entry) => entry.startsWith('db.'))).toBe(true);
    });
  });

  describe('AC2/AC4 — deps wired triggers the prelude before dedup', () => {
    it('reads gmail_deep_scan_pending before issuing the entities query', async () => {
      const callOrder: string[] = [];
      const db = buildMockDb(callOrder);

      const settingsService = {
        getSetting: vi.fn().mockImplementation(async (key: string) => {
          callOrder.push(`settings.getSetting:${key}`);
          // Return null so we hit the AC7 short-circuit and don't need to
          // wire onProgress/startScan in this regression test.
          return { success: true, data: null };
        }),
        setSetting: vi.fn().mockImplementation(async () => {
          callOrder.push('settings.setSetting');
          return { success: true };
        }),
        deleteSetting: vi.fn().mockImplementation(async () => {
          callOrder.push('settings.deleteSetting');
          return { success: true };
        }),
      };

      const entityService = {
        queryEntities: vi.fn().mockImplementation(async () => {
          callOrder.push('entities.queryEntities');
          return { success: true, data: { entities: [] } };
        }),
      };

      const gmailScanService = {
        startScan: vi.fn().mockResolvedValue({ success: true }),
        onProgress: vi.fn(),
      };

      const deps: DeepScanDeps = {
        settingsService,
        entityService,
        getGmailScanService: () => gmailScanService,
      };

      const service = new DuplicateScanService(db as never);
      await service.initialize();
      service.setDeepScanDeps(deps);

      const result = await service.runFullScan({ entity_types: ['Contact'] });
      expect(result.success).toBe(true);

      // The prelude's getSetting call must occur strictly before the dedup
      // pipeline issues its first SQL read (db.all).
      const flagReadIdx = callOrder.indexOf(
        `settings.getSetting:${GMAIL_DEEP_SCAN_PENDING_KEY}`
      );
      const firstDbReadIdx = callOrder.indexOf('db.all');
      expect(flagReadIdx).toBeGreaterThanOrEqual(0);
      expect(firstDbReadIdx).toBeGreaterThan(flagReadIdx);

      // Flag was null → no Gmail integration query, no scan.
      expect(entityService.queryEntities).not.toHaveBeenCalled();
      expect(gmailScanService.startScan).not.toHaveBeenCalled();
    });

    it('flag-set + connected Gmail integration runs the scan before dedup', async () => {
      const callOrder: string[] = [];
      const db = buildMockDb(callOrder);

      const captured: Array<(p: { status: string }) => void> = [];

      const settingsService = {
        getSetting: vi.fn().mockImplementation(async () => {
          callOrder.push('settings.getSetting');
          return { success: true, data: 'true' };
        }),
        setSetting: vi.fn().mockImplementation(async () => {
          callOrder.push('settings.setSetting');
          return { success: true };
        }),
        deleteSetting: vi.fn().mockImplementation(async () => {
          callOrder.push('settings.deleteSetting');
          return { success: true };
        }),
      };

      const entityService = {
        queryEntities: vi.fn().mockImplementation(async () => {
          callOrder.push('entities.queryEntities');
          return {
            success: true,
            data: { entities: [{ id: 'gmail-1' }] },
          };
        }),
      };

      const gmailScanService = {
        startScan: vi.fn().mockImplementation(async () => {
          callOrder.push('gmail.startScan');
          return { success: true };
        }),
        onProgress: vi.fn().mockImplementation((cb) => {
          callOrder.push('gmail.onProgress');
          captured.push(cb);
        }),
      };

      const deps: DeepScanDeps = {
        settingsService,
        entityService,
        getGmailScanService: () => gmailScanService,
      };

      const service = new DuplicateScanService(db as never);
      await service.initialize();
      service.setDeepScanDeps(deps);

      const runPromise = service.runFullScan({ entity_types: ['Contact'] });

      // Wait for subscription, then settle the deep scan.
      for (let i = 0; i < 30 && captured.length === 0; i++) {
        await Promise.resolve();
      }
      expect(captured).toHaveLength(1);
      captured[0]({ status: 'completed' });

      const result = await runPromise;
      expect(result.success).toBe(true);

      // Ordering: settings → integration query → onProgress → startScan →
      // (terminal event) → settings.delete + settings.set → db.all.
      const flagReadIdx = callOrder.indexOf('settings.getSetting');
      const integrationQueryIdx = callOrder.indexOf('entities.queryEntities');
      const startScanIdx = callOrder.indexOf('gmail.startScan');
      const flagClearedIdx = callOrder.indexOf('settings.deleteSetting');
      const dedupQueryIdx = callOrder.indexOf('db.all');

      expect(flagReadIdx).toBeLessThan(integrationQueryIdx);
      expect(integrationQueryIdx).toBeLessThan(startScanIdx);
      expect(startScanIdx).toBeLessThan(flagClearedIdx);
      expect(flagClearedIdx).toBeLessThan(dedupQueryIdx);
    });
  });
});
