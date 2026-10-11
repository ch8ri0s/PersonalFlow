/**
 * Unit tests for `company:search` IPC handler
 * (src/electron/handlers/migrated/company/companySearchHandlers.ts).
 *
 * Direct-module test — the parent router test
 * (tests/unit/handlers/companyHandlers.test.ts) only exercises this
 * behaviour indirectly through companyHandlers.ts.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerCompanySearchHandlers } from '../../../../src/electron/handlers/migrated/company/companySearchHandlers';
import { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import type { CompanyHandlerServices } from '../../../../src/electron/handlers/migrated/company-services.types';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from '../helpers/handlerTestKit';

describe('companySearchHandlers', () => {
  let factory: IPCHandlerFactory;
  let services: CompanyHandlerServices;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    ({ factory, registeredHandlers } = makeMockFactory());

    services = {
      kgSearchService: { searchByName: vi.fn() },
      kgEntityService: {},
      kgRelationshipService: {},
      kgIntelligenceService: {},
    } as any;

    registerCompanySearchHandlers(factory, services);
  });

  it('registers exactly the company:search channel', () => {
    expectRegisteredChannels(factory, ['company:search']);
  });

  describe('SERVICE_UNAVAILABLE guard', () => {
    it('rejects when kgSearchService is missing', async () => {
      services.kgSearchService = undefined;
      const config = registeredHandlers.get('company:search');
      const result = await config.handler({ query: 'Tech', limit: 10 });

      expect(result).toEqual({
        success: false,
        error: 'Search service is not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('Zod schema validation', () => {
    it('rejects query shorter than 2 chars', () => {
      const config = registeredHandlers.get('company:search');
      const parsed = config.schema.safeParse({ query: 'A' });

      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues[0]?.path).toEqual(['query']);
    });

    it('rejects query longer than 500 chars', () => {
      const config = registeredHandlers.get('company:search');
      const parsed = config.schema.safeParse({ query: 'x'.repeat(501) });

      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues[0]?.path).toEqual(['query']);
    });

    it('rejects limit above 100', () => {
      const config = registeredHandlers.get('company:search');
      const parsed = config.schema.safeParse({ query: 'Tech', limit: 101 });

      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues[0]?.path).toEqual(['limit']);
    });

    it('rejects non-integer limit', () => {
      const config = registeredHandlers.get('company:search');
      const parsed = config.schema.safeParse({ query: 'Tech', limit: 1.5 });

      expect(parsed.success).toBe(false);
    });

    it('defaults limit to 10 when omitted', () => {
      const config = registeredHandlers.get('company:search');
      const parsed = config.schema.safeParse({ query: 'Tech' });

      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.limit).toBe(10);
      }
    });

    it('accepts a valid query/limit pair', () => {
      const config = registeredHandlers.get('company:search');
      const parsed = config.schema.safeParse({ query: 'Tech', limit: 25 });

      expect(parsed.success).toBe(true);
    });
  });

  describe('short-query short circuit', () => {
    it('returns empty results for a 1-char query without calling the service', async () => {
      const config = registeredHandlers.get('company:search');
      const result = await config.handler({ query: 'A', limit: 10 });

      expect(result).toEqual({
        success: true,
        data: { companies: [], hasMore: false, totalCount: 0 },
      });
      expect(services.kgSearchService.searchByName).not.toHaveBeenCalled();
    });

    it('returns empty results for a whitespace-only query without calling the service', async () => {
      const config = registeredHandlers.get('company:search');
      const result = await config.handler({ query: '   ', limit: 10 });

      expect(result.success).toBe(true);
      expect(result.data.companies).toHaveLength(0);
      expect(services.kgSearchService.searchByName).not.toHaveBeenCalled();
    });
  });

  describe('happy path', () => {
    it('searches, transforms, and paginates results with exact field mapping', async () => {
      services.kgSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'company-1',
            name: 'Acme Corp',
            properties: {
              name: 'Acme Corp',
              domain: 'acme.com',
              industry: 'Technology',
              employee_count: '51-200',
              location: 'San Francisco',
              description: 'Widgets',
            },
          },
        ],
      });

      const config = registeredHandlers.get('company:search');
      const result = await config.handler({ query: 'Acme', limit: 10 });

      expect(result).toEqual({
        success: true,
        data: {
          companies: [
            {
              id: 'company-1',
              name: 'Acme Corp',
              domain: 'acme.com',
              employeeCount: '51-200',
              industry: 'Technology',
              location: 'San Francisco',
              description: 'Widgets',
            },
          ],
          hasMore: false,
          totalCount: 1,
        },
      });
      expect(services.kgSearchService.searchByName).toHaveBeenCalledWith(
        'Acme',
        'Company'
      );
    });

    it('trims the query before searching', async () => {
      services.kgSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [],
      });

      const config = registeredHandlers.get('company:search');
      await config.handler({ query: '  Acme  ', limit: 10 });

      expect(services.kgSearchService.searchByName).toHaveBeenCalledWith(
        'Acme',
        'Company'
      );
    });

    it('falls back to website/size/headquarters when domain/employee_count/location are absent', async () => {
      services.kgSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'company-2',
            name: 'TechCo',
            properties: {
              website: 'https://techco.com',
              size: '11-50',
              headquarters: 'New York',
            },
          },
        ],
      });

      const config = registeredHandlers.get('company:search');
      const result = await config.handler({ query: 'Tech', limit: 10 });

      expect(result.data.companies[0]).toEqual({
        id: 'company-2',
        name: 'TechCo',
        domain: 'https://techco.com',
        employeeCount: '11-50',
        industry: undefined,
        location: 'New York',
        description: undefined,
      });
    });

    it('leaves optional fields undefined for a company with minimal properties', async () => {
      services.kgSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [{ id: 'company-3', name: 'MinimalCorp', properties: {} }],
      });

      const config = registeredHandlers.get('company:search');
      const result = await config.handler({ query: 'Minimal', limit: 10 });

      expect(result.data.companies[0]).toEqual({
        id: 'company-3',
        name: 'MinimalCorp',
        domain: undefined,
        employeeCount: undefined,
        industry: undefined,
        location: undefined,
        description: undefined,
      });
    });

    it('applies the default limit of 10 when the caller omits it', async () => {
      services.kgSearchService.searchByName.mockResolvedValue({
        success: true,
        data: Array.from({ length: 15 }, (_, i) => ({
          id: `company-${i}`,
          name: `Company ${i}`,
          properties: {},
        })),
      });

      const config = registeredHandlers.get('company:search');
      const result = await config.handler({ query: 'Company' });

      expect(result.data.companies).toHaveLength(10);
      expect(result.data.hasMore).toBe(true);
      expect(result.data.totalCount).toBe(15);
    });

    it('sets hasMore=false at the exact boundary (results === limit)', async () => {
      services.kgSearchService.searchByName.mockResolvedValue({
        success: true,
        data: Array.from({ length: 10 }, (_, i) => ({
          id: `company-${i}`,
          name: `Company ${i}`,
          properties: {},
        })),
      });

      const config = registeredHandlers.get('company:search');
      const result = await config.handler({ query: 'Company', limit: 10 });

      expect(result.data.companies).toHaveLength(10);
      expect(result.data.hasMore).toBe(false);
      expect(result.data.totalCount).toBe(10);
    });

    it('sets hasMore=true just past the boundary (results === limit + 1)', async () => {
      services.kgSearchService.searchByName.mockResolvedValue({
        success: true,
        data: Array.from({ length: 11 }, (_, i) => ({
          id: `company-${i}`,
          name: `Company ${i}`,
          properties: {},
        })),
      });

      const config = registeredHandlers.get('company:search');
      const result = await config.handler({ query: 'Company', limit: 10 });

      expect(result.data.companies).toHaveLength(10);
      expect(result.data.hasMore).toBe(true);
      expect(result.data.totalCount).toBe(11);
    });
  });

  describe('service-error mapping', () => {
    it('propagates the underlying search service error message', async () => {
      services.kgSearchService.searchByName.mockResolvedValue({
        success: false,
        error: 'Database error',
      });

      const config = registeredHandlers.get('company:search');
      const result = await config.handler({ query: 'Tech', limit: 10 });

      expect(result).toEqual({
        success: false,
        error: 'Database error',
      });
    });

    it('falls back to a generic error message when the service omits one', async () => {
      services.kgSearchService.searchByName.mockResolvedValue({
        success: false,
      });

      const config = registeredHandlers.get('company:search');
      const result = await config.handler({ query: 'Tech', limit: 10 });

      expect(result.error).toBe('Failed to search companies');
    });

    it('treats a null data payload as an empty result set', async () => {
      services.kgSearchService.searchByName.mockResolvedValue({
        success: true,
        data: null,
      });

      const config = registeredHandlers.get('company:search');
      const result = await config.handler({ query: 'Tech', limit: 10 });

      expect(result).toEqual({
        success: true,
        data: { companies: [], hasMore: false, totalCount: 0 },
      });
    });
  });
});
