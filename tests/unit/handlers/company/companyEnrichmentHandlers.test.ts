/**
 * Unit tests for `company:bulkEnrichment` IPC handler
 * (src/electron/handlers/migrated/company/companyEnrichmentHandlers.ts).
 *
 * Direct-module test — the parent router test
 * (tests/unit/handlers/companyHandlers.test.ts) only exercises this
 * behaviour indirectly through companyHandlers.ts.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerCompanyEnrichmentHandlers } from '../../../../src/electron/handlers/migrated/company/companyEnrichmentHandlers';
import { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import type { CompanyHandlerServices } from '../../../../src/electron/handlers/migrated/company-services.types';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from '../helpers/handlerTestKit';

describe('companyEnrichmentHandlers', () => {
  let factory: IPCHandlerFactory;
  let services: CompanyHandlerServices;
  let registeredHandlers: Map<string, any>;
  let mockWindowSend: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    ({ factory, registeredHandlers } = makeMockFactory());

    services = {
      kgEntityService: {
        getEntity: vi.fn(),
        updateEntity: vi.fn(),
      },
      kgRelationshipService: {},
      kgSearchService: {},
      kgIntelligenceService: {
        extractEntities: vi.fn(),
      },
    } as any;

    registerCompanyEnrichmentHandlers(factory, services);

    const { BrowserWindow } = await import('electron');
    if (!BrowserWindow.getAllWindows) {
      (BrowserWindow as any).getAllWindows = vi.fn();
    }
    mockWindowSend = vi.fn();
    vi.mocked(BrowserWindow.getAllWindows).mockReturnValue([
      { webContents: { send: mockWindowSend } } as any,
    ]);
  });

  it('registers exactly the company:bulkEnrichment channel', () => {
    expectRegisteredChannels(factory, ['company:bulkEnrichment']);
  });

  describe('SERVICE_UNAVAILABLE guard', () => {
    it.each([['kgEntityService'], ['kgIntelligenceService']])(
      'rejects when %s is missing',
      async (field) => {
        (services as any)[field] = undefined;
        const config = registeredHandlers.get('company:bulkEnrichment');
        const result = await config.handler({ company_ids: ['company-1'] });

        expect(result).toEqual({
          success: false,
          error: 'Required services not available',
          code: 'SERVICE_UNAVAILABLE',
        });
      }
    );
  });

  describe('Zod schema validation', () => {
    it('rejects when both company_ids and selected_company_ids are omitted', () => {
      const config = registeredHandlers.get('company:bulkEnrichment');
      const parsed = config.schema.safeParse({});
      expect(parsed.success).toBe(false);
    });

    it('rejects when both arrays are present but empty', () => {
      const config = registeredHandlers.get('company:bulkEnrichment');
      const parsed = config.schema.safeParse({
        company_ids: [],
        selected_company_ids: [],
      });
      expect(parsed.success).toBe(false);
    });

    it('rejects a company_ids array over 50 items at the schema level', () => {
      const config = registeredHandlers.get('company:bulkEnrichment');
      const parsed = config.schema.safeParse({
        company_ids: Array.from({ length: 51 }, (_, i) => `c-${i}`),
      });
      expect(parsed.success).toBe(false);
    });

    it('accepts a valid company_ids array', () => {
      const config = registeredHandlers.get('company:bulkEnrichment');
      const parsed = config.schema.safeParse({ company_ids: ['company-1'] });
      expect(parsed.success).toBe(true);
    });

    it('accepts a valid selected_company_ids array', () => {
      const config = registeredHandlers.get('company:bulkEnrichment');
      const parsed = config.schema.safeParse({
        selected_company_ids: ['company-1'],
      });
      expect(parsed.success).toBe(true);
    });
  });

  describe('input-shape errors handled by the raw handler', () => {
    it('returns "No companies selected" for an empty company_ids array', async () => {
      const config = registeredHandlers.get('company:bulkEnrichment');
      const result = await config.handler({ company_ids: [] });

      expect(result).toEqual({
        success: false,
        error: 'No companies selected',
      });
    });

    it('returns the exact batch-size-exceeded message for 51 ids', async () => {
      const config = registeredHandlers.get('company:bulkEnrichment');
      const result = await config.handler({
        company_ids: Array.from({ length: 51 }, (_, i) => `c-${i}`),
      });

      expect(result).toEqual({
        success: false,
        error: 'Batch size exceeds maximum of 50',
      });
    });

    it('uses selected_company_ids when company_ids is absent', async () => {
      services.kgEntityService.getEntity.mockResolvedValue({
        success: true,
        data: { id: 'company-1', name: 'TechCorp', properties: {} },
      });
      services.kgEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: { id: 'company-1' },
      });

      const config = registeredHandlers.get('company:bulkEnrichment');
      const result = await config.handler({
        selected_company_ids: ['company-1'],
      });

      expect(result.success).toBe(true);
      expect(result.data.total).toBe(1);
      expect(services.kgEntityService.getEntity).toHaveBeenCalledWith(
        'company-1'
      );
    });
  });

  describe('per-company enrichment behaviour', () => {
    it('skips extractEntities for a company without domain/website but still stamps enriched_at', async () => {
      services.kgEntityService.getEntity.mockResolvedValue({
        success: true,
        data: { id: 'company-1', name: 'TechCorp', properties: {} },
      });
      services.kgEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: { id: 'company-1' },
      });

      const config = registeredHandlers.get('company:bulkEnrichment');
      const result = await config.handler({ company_ids: ['company-1'] });

      expect(result.success).toBe(true);
      expect(result.data.enriched).toBe(1);
      expect(
        services.kgIntelligenceService.extractEntities
      ).not.toHaveBeenCalled();
      expect(services.kgEntityService.updateEntity).toHaveBeenCalledWith(
        'company-1',
        { properties: { enriched_at: expect.any(String) } }
      );
    });

    it('swallows an extractEntities rejection and still proceeds to update', async () => {
      services.kgEntityService.getEntity.mockResolvedValue({
        success: true,
        data: {
          id: 'company-1',
          name: 'TechCorp',
          properties: { domain: 'tech.com' },
        },
      });
      services.kgIntelligenceService.extractEntities.mockRejectedValue(
        new Error('API timeout')
      );
      services.kgEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: { id: 'company-1' },
      });

      const config = registeredHandlers.get('company:bulkEnrichment');
      const result = await config.handler({ company_ids: ['company-1'] });

      expect(result.success).toBe(true);
      expect(result.data.enriched).toBe(1);
      expect(result.data.failed).toBe(0);
      expect(services.kgEntityService.updateEntity).toHaveBeenCalledWith(
        'company-1',
        {
          properties: {
            domain: 'tech.com',
            enriched_at: expect.any(String),
          },
        }
      );
    });

    it('records a per-company update failure without aborting the batch', async () => {
      services.kgEntityService.getEntity
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'company-1', name: 'TechCorp', properties: {} },
        })
        .mockResolvedValueOnce({
          success: true,
          data: { id: 'company-2', name: 'OtherCorp', properties: {} },
        });
      services.kgEntityService.updateEntity
        .mockResolvedValueOnce({ success: false, error: 'db locked' })
        .mockResolvedValueOnce({ success: true, data: { id: 'company-2' } });

      const config = registeredHandlers.get('company:bulkEnrichment');
      const result = await config.handler({
        company_ids: ['company-1', 'company-2'],
      });

      expect(result.success).toBe(true);
      expect(result.data.enriched).toBe(1);
      expect(result.data.failed).toBe(1);
      expect(result.data.errors).toEqual(['Failed to update: db locked']);
    });

    it('records "Company X not found" and does not call updateEntity for that company', async () => {
      services.kgEntityService.getEntity.mockResolvedValue({
        success: false,
      });

      const config = registeredHandlers.get('company:bulkEnrichment');
      const result = await config.handler({ company_ids: ['ghost-co'] });

      expect(result.success).toBe(true);
      expect(result.data.failed).toBe(1);
      expect(result.data.errors).toEqual(['Company ghost-co not found']);
      expect(services.kgEntityService.updateEntity).not.toHaveBeenCalled();
    });

    it('catches a thrown exception from getEntity and records it without aborting', async () => {
      services.kgEntityService.getEntity.mockRejectedValue(
        new Error('Database connection lost')
      );

      const config = registeredHandlers.get('company:bulkEnrichment');
      const result = await config.handler({ company_ids: ['company-1'] });

      expect(result.success).toBe(true);
      expect(result.data.failed).toBe(1);
      expect(result.data.errors[0]).toContain('Database connection lost');
    });
  });

  describe('progress broadcast', () => {
    it('sends the exact final "completed" payload after processing all companies', async () => {
      services.kgEntityService.getEntity.mockResolvedValue({
        success: true,
        data: { id: 'company-1', name: 'TechCorp', properties: {} },
      });
      services.kgEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: { id: 'company-1' },
      });

      const config = registeredHandlers.get('company:bulkEnrichment');
      await config.handler({ company_ids: ['company-1'] });

      const progressCalls = mockWindowSend.mock.calls.filter(
        (call) => call[0] === 'company:bulkEnrichmentProgress'
      );
      const finalCall = progressCalls[progressCalls.length - 1];

      expect(finalCall[1]).toEqual({
        total: 1,
        processed: 1,
        enriched: 1,
        failed: 0,
        status: 'completed',
        errors: [],
      });
    });
  });

  describe('happy path', () => {
    it('enriches multiple companies and returns the exact result shape', async () => {
      services.kgEntityService.getEntity
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'company-1',
            name: 'TechCorp',
            properties: { domain: 'techcorp.com' },
          },
        })
        .mockResolvedValueOnce({
          success: true,
          data: {
            id: 'company-2',
            name: 'StartupCo',
            properties: { website: 'https://startupc.com' },
          },
        });

      services.kgIntelligenceService.extractEntities
        .mockResolvedValueOnce({
          success: true,
          data: { industry: 'Technology' },
        })
        .mockResolvedValueOnce({ success: true, data: { industry: 'SaaS' } });

      services.kgEntityService.updateEntity.mockResolvedValue({
        success: true,
        data: {},
      });

      const config = registeredHandlers.get('company:bulkEnrichment');
      const result = await config.handler({
        company_ids: ['company-1', 'company-2'],
      });

      expect(result.success).toBe(true);
      expect(result.data.total).toBe(2);
      expect(result.data.enriched).toBe(2);
      expect(result.data.failed).toBe(0);
      expect(result.data.errors).toEqual([]);
      expect(result.data.companies).toEqual([
        { id: 'company-1', name: 'TechCorp', enriched: true },
        { id: 'company-2', name: 'StartupCo', enriched: true },
      ]);
      expect(services.kgEntityService.updateEntity).toHaveBeenNthCalledWith(
        1,
        'company-1',
        {
          properties: {
            domain: 'techcorp.com',
            industry: 'Technology',
            enriched_at: expect.any(String),
          },
        }
      );
    });
  });
});
