// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.1 — `bulk-import:import-vcard`
 * (src/electron/handlers/migrated/bulkImport/vcardHandlers.ts).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerBulkImportVCardHandlers } from '../../../../src/electron/handlers/migrated/bulkImport/vcardHandlers';
import type { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import type { BulkImportHandlerServices } from '../../../../src/electron/handlers/migrated/bulk-import-services.types';
import { schemas } from '../../../../src/electron/validation/schemas';
import {
  calculatePayloadSize,
  defaultIPCSecurityConfig,
} from '../../../../src/electron/handlers/securityConfig';
import {
  makeMockFactory,
  expectRegisteredChannels,
  type RegisteredHandlerConfig,
} from '../helpers/handlerTestKit';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

const b64 = (text: string) => Buffer.from(text, 'utf8').toString('base64');
const VCARD =
  'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Ada Lovelace\r\nEMAIL:ada@example.com\r\nEND:VCARD\r\n';

describe('vcardHandlers', () => {
  let factory: IPCHandlerFactory;
  let registeredHandlers: Map<string, RegisteredHandlerConfig>;
  let services: BulkImportHandlerServices;

  beforeEach(() => {
    vi.clearAllMocks();
    ({ factory, registeredHandlers } = makeMockFactory());
    services = {
      bulkImportService: { bulkImport: vi.fn() },
      csvParserService: null,
      columnMappingService: {},
      validationService: {},
      entityService: {},
    } as unknown as BulkImportHandlerServices;
    registerBulkImportVCardHandlers(factory, services);
  });

  const handler = () => registeredHandlers.get('bulk-import:import-vcard')!;

  it('registers its channel with the vCard schema', () => {
    expectRegisteredChannels(factory, ['bulk-import:import-vcard']);
    expect(handler().schema).toBe(schemas.bulkImport.importVCard);
  });

  it('runs the vCard pipeline and returns the report', async () => {
    (services.bulkImportService.bulkImport as any).mockResolvedValue({
      success: true,
      data: {
        total_processed: 1,
        created: [{ id: 'c1' }],
        updated: [],
        merged: [],
        skipped: [],
        errors: [],
        warnings: [],
        processing_time_ms: 1,
      },
    });

    const result = await handler().handler({
      files: [{ name: 'ada.vcf', content_base64: b64(VCARD) }],
      duplicate_handling: 'update',
      user_id: 'user-1',
    });

    expect(result).toEqual({
      success: true,
      data: {
        added: 1,
        merged: 0,
        skipped: 0,
        files: [
          { index: 0, name: 'ada.vcf', status: 'read', contact_count: 1 },
        ],
        not_imported: [],
      },
    });
    expect(services.bulkImportService.bulkImport).toHaveBeenCalledWith(
      expect.objectContaining({
        duplicate_handling: 'update',
        user_id: 'user-1',
      })
    );
    // DW-1294: the shared import matcher decides by band, not a threshold.
    expect(
      (services.bulkImportService.bulkImport as any).mock.calls[0][0]
    ).not.toHaveProperty('duplicate_threshold');
  });

  it('lets the engine failure propagate for the factory to wrap', async () => {
    (services.bulkImportService.bulkImport as any).mockResolvedValue({
      success: false,
      error: 'disk full',
    });
    await expect(
      handler().handler({
        files: [{ name: 'ada.vcf', content_base64: b64(VCARD) }],
        duplicate_handling: 'skip',
      })
    ).rejects.toThrow('disk full');
  });

  it('returns SERVICE_UNAVAILABLE without a bulk import service', async () => {
    services.bulkImportService = null;
    const result = await handler().handler({
      files: [{ name: 'ada.vcf', content_base64: b64(VCARD) }],
      duplicate_handling: 'skip',
    });
    expect(result).toMatchObject({
      success: false,
      error: 'Bulk Import service not available',
      code: 'SERVICE_UNAVAILABLE',
    });
  });

  describe('schema', () => {
    const schema = schemas.bulkImport.importVCard;
    const one = { name: 'a.vcf', content_base64: 'QQ==' };

    it('accepts 1..50 files and the three duplicate modes', () => {
      for (const mode of ['skip', 'update', 'create_anyway']) {
        expect(
          schema.safeParse({ files: [one], duplicate_handling: mode }).success
        ).toBe(true);
      }
      expect(
        schema.safeParse({
          files: Array.from({ length: 50 }, () => one),
          duplicate_handling: 'skip',
        }).success
      ).toBe(true);
    });

    it('rejects requests over 7 MB of vCards in total', () => {
      // Two files of 3.5 MB each (base64), plus 1 KB: over the 7 MB total.
      const perFile = 'A'.repeat(Math.ceil((7 * 1024 * 1024) / 3 / 2) * 4);
      expect(
        schema.safeParse({
          files: [
            { name: 'a.vcf', content_base64: perFile },
            { name: 'b.vcf', content_base64: perFile + 'A'.repeat(1024) },
          ],
          duplicate_handling: 'skip',
        }).success
      ).toBe(false);
    });

    it('accepts the advertised maximum, which fits under the IPC payload cap', () => {
      // 50 files, 7 MB of raw bytes in total, long names: the largest request
      // the chooser lets through.
      const rawPerFile = Math.floor((7 * 1024 * 1024) / 50);
      const content = Buffer.alloc(rawPerFile, 0x41).toString('base64');
      const request = {
        files: Array.from({ length: 50 }, (_, i) => ({
          name: `${'n'.repeat(250)}${i}.vcf`.slice(-255),
          content_base64: content,
        })),
        duplicate_handling: 'create_anyway',
        user_id: 'user-1',
      };
      expect(schema.safeParse(request).success).toBe(true);
      expect(calculatePayloadSize(request)).toBeLessThanOrEqual(
        defaultIPCSecurityConfig.maxPayloadSize
      );
    });

    it('rejects no files, more than 50, an unknown mode and an oversized file', () => {
      expect(
        schema.safeParse({ files: [], duplicate_handling: 'skip' }).success
      ).toBe(false);
      expect(
        schema.safeParse({
          files: Array.from({ length: 51 }, () => one),
          duplicate_handling: 'skip',
        }).success
      ).toBe(false);
      expect(
        schema.safeParse({ files: [one], duplicate_handling: 'merge' }).success
      ).toBe(false);
      const tooBig = 'A'.repeat(Math.ceil((10 * 1024 * 1024) / 3) * 4 + 4);
      expect(
        schema.safeParse({
          files: [{ name: 'big.vcf', content_base64: tooBig }],
          duplicate_handling: 'skip',
        }).success
      ).toBe(false);
    });
  });
});
