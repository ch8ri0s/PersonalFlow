/**
 * Unit tests for `company:autoTagContacts` IPC handler
 * (src/electron/handlers/migrated/company/companyTaggingHandlers.ts).
 *
 * Direct-module test — the parent router test
 * (tests/unit/handlers/companyHandlers.test.ts) only exercises this
 * behaviour indirectly through companyHandlers.ts.
 *
 * This handler creates a Tag entity and `tagged_with` relations and MUST
 * broadcast kg:change so live views (contact list, graph) refresh — see
 * MEMORY.md `kg-change-broadcast-required`.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerCompanyTaggingHandlers } from '../../../../src/electron/handlers/migrated/company/companyTaggingHandlers';
import { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import type { CompanyHandlerServices } from '../../../../src/electron/handlers/migrated/company-services.types';
import { broadcastKgChange } from '../../../../src/electron/handlers/utils/kgChangeBroadcast';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from '../helpers/handlerTestKit';

// Replace the real broadcast (which needs a live BrowserWindow) with a spy so
// we can assert the handler emits the correct kg:change payload — the
// signal the renderer's cache invalidator relies on to refresh live views.
vi.mock('../../../../src/electron/handlers/utils/kgChangeBroadcast', () => ({
  broadcastKgChange: vi.fn(),
}));

describe('companyTaggingHandlers', () => {
  let factory: IPCHandlerFactory;
  let services: CompanyHandlerServices;
  let registeredHandlers: Map<string, any>;

  const COMPANY_ID = 'company-123';

  beforeEach(() => {
    vi.mocked(broadcastKgChange).mockClear();
    ({ factory, registeredHandlers } = makeMockFactory());

    services = {
      kgEntityService: {
        getEntity: vi.fn(),
        createEntity: vi.fn(),
      },
      kgRelationshipService: {
        queryRelations: vi.fn(),
        createRelation: vi.fn(),
      },
      kgSearchService: {
        searchByName: vi.fn(),
      },
      kgIntelligenceService: {},
    } as any;

    registerCompanyTaggingHandlers(factory, services);
  });

  it('registers exactly the company:autoTagContacts channel', () => {
    expectRegisteredChannels(factory, ['company:autoTagContacts']);
  });

  describe('SERVICE_UNAVAILABLE guard', () => {
    it.each([
      ['kgRelationshipService'],
      ['kgEntityService'],
      ['kgSearchService'],
    ])('rejects when %s is missing', async (field) => {
      (services as any)[field] = undefined;
      const config = registeredHandlers.get('company:autoTagContacts');
      const result = await config.handler({
        company_id: COMPANY_ID,
        tag_name: 'Tech',
      });

      expect(result).toEqual({
        success: false,
        error: 'Required services not available',
        code: 'SERVICE_UNAVAILABLE',
      });
    });
  });

  describe('Zod schema validation', () => {
    it('rejects an empty company_id', () => {
      const config = registeredHandlers.get('company:autoTagContacts');
      const parsed = config.schema.safeParse({
        company_id: '',
        tag_name: 'Tech',
      });
      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues[0]?.path).toEqual(['company_id']);
    });

    it('rejects an empty tag_name', () => {
      const config = registeredHandlers.get('company:autoTagContacts');
      const parsed = config.schema.safeParse({
        company_id: COMPANY_ID,
        tag_name: '',
      });
      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues[0]?.path).toEqual(['tag_name']);
    });

    it('rejects a tag_name over 100 chars', () => {
      const config = registeredHandlers.get('company:autoTagContacts');
      const parsed = config.schema.safeParse({
        company_id: COMPANY_ID,
        tag_name: 'x'.repeat(101),
      });
      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues[0]?.path).toEqual(['tag_name']);
    });

    it('rejects a malformed tag_color (not 6-digit hex)', () => {
      const config = registeredHandlers.get('company:autoTagContacts');
      const parsed = config.schema.safeParse({
        company_id: COMPANY_ID,
        tag_name: 'Tech',
        tag_color: 'blue',
      });
      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues[0]?.path).toEqual(['tag_color']);
    });

    it('accepts a valid 6-digit hex tag_color', () => {
      const config = registeredHandlers.get('company:autoTagContacts');
      const parsed = config.schema.safeParse({
        company_id: COMPANY_ID,
        tag_name: 'Tech',
        tag_color: '#FF5733',
      });
      expect(parsed.success).toBe(true);
    });
  });

  describe('company lookup', () => {
    it('returns "Company not found" when getEntity fails', async () => {
      services.kgEntityService.getEntity.mockResolvedValue({
        success: false,
      });

      const config = registeredHandlers.get('company:autoTagContacts');
      const result = await config.handler({
        company_id: 'missing',
        tag_name: 'Tech',
      });

      expect(result).toEqual({ success: false, error: 'Company not found' });
      expect(services.kgSearchService.searchByName).not.toHaveBeenCalled();
    });
  });

  describe('tag reuse vs creation', () => {
    beforeEach(() => {
      services.kgEntityService.getEntity.mockResolvedValue({
        success: true,
        data: { id: COMPANY_ID, type: 'Company', name: 'TechCorp' },
      });
      services.kgRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [],
      });
    });

    it('reuses an existing tag and does not call createEntity', async () => {
      services.kgSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [{ id: 'tag-456', name: 'Existing Tag', properties: {} }],
      });

      const config = registeredHandlers.get('company:autoTagContacts');
      const result = await config.handler({
        company_id: COMPANY_ID,
        tag_name: 'Existing Tag',
      });

      expect(result.success).toBe(true);
      expect(result.data.tag.id).toBe('tag-456');
      expect(services.kgEntityService.createEntity).not.toHaveBeenCalled();
      expect(services.kgSearchService.searchByName).toHaveBeenCalledWith(
        'Existing Tag',
        { entity_type: 'Tag', limit: 1 }
      );
    });

    it('creates a new tag with the default color when tag_color is omitted', async () => {
      services.kgSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [],
      });
      services.kgEntityService.createEntity.mockResolvedValue({
        success: true,
        data: { id: 'tag-new', name: 'Fresh Tag', properties: {} },
      });

      const config = registeredHandlers.get('company:autoTagContacts');
      await config.handler({
        company_id: COMPANY_ID,
        tag_name: 'Fresh Tag',
      });

      expect(services.kgEntityService.createEntity).toHaveBeenCalledWith({
        type: 'Tag',
        data: { name: 'Fresh Tag', color: '#3B82F6' },
      });
    });

    it('creates a new tag with the supplied tag_color', async () => {
      services.kgSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [],
      });
      services.kgEntityService.createEntity.mockResolvedValue({
        success: true,
        data: { id: 'tag-new', name: 'Fresh Tag', properties: {} },
      });

      const config = registeredHandlers.get('company:autoTagContacts');
      await config.handler({
        company_id: COMPANY_ID,
        tag_name: 'Fresh Tag',
        tag_color: '#ABCDEF',
      });

      expect(services.kgEntityService.createEntity).toHaveBeenCalledWith({
        type: 'Tag',
        data: { name: 'Fresh Tag', color: '#ABCDEF' },
      });
    });

    it('returns "Failed to create tag" when createEntity fails', async () => {
      services.kgSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [],
      });
      services.kgEntityService.createEntity.mockResolvedValue({
        success: false,
        error: 'Database error',
      });

      const config = registeredHandlers.get('company:autoTagContacts');
      const result = await config.handler({
        company_id: COMPANY_ID,
        tag_name: 'Fresh Tag',
      });

      expect(result).toEqual({
        success: false,
        error: 'Failed to create tag',
      });
    });
  });

  describe('tagging contacts', () => {
    beforeEach(() => {
      services.kgEntityService.getEntity.mockResolvedValue({
        success: true,
        data: { id: COMPANY_ID, type: 'Company', name: 'TechCorp' },
      });
      services.kgSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [{ id: 'tag-123', name: 'Tech Team', properties: {} }],
      });
    });

    it('returns zero taggedCount/totalContacts when the company has no works_at relations', async () => {
      services.kgRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [],
      });

      const config = registeredHandlers.get('company:autoTagContacts');
      const result = await config.handler({
        company_id: COMPANY_ID,
        tag_name: 'Tech Team',
      });

      expect(result).toEqual({
        success: true,
        data: {
          taggedCount: 0,
          totalContacts: 0,
          tag: { id: 'tag-123', name: 'Tech Team', properties: {} },
          companyId: COMPANY_ID,
        },
      });
      expect(
        services.kgRelationshipService.createRelation
      ).not.toHaveBeenCalled();
    });

    it('skips contacts already tagged and only creates relations for untagged ones', async () => {
      services.kgRelationshipService.queryRelations
        .mockResolvedValueOnce({
          success: true,
          data: [
            { from_entity_id: 'contact-1', to_entity_id: COMPANY_ID },
            { from_entity_id: 'contact-2', to_entity_id: COMPANY_ID },
          ],
        })
        .mockResolvedValueOnce({
          success: true,
          data: [{ from_entity_id: 'contact-1', to_entity_id: 'tag-123' }],
        })
        .mockResolvedValueOnce({ success: true, data: [] });

      services.kgRelationshipService.createRelation.mockResolvedValue({
        success: true,
        data: { id: 'relation-new' },
      });

      const config = registeredHandlers.get('company:autoTagContacts');
      const result = await config.handler({
        company_id: COMPANY_ID,
        tag_name: 'Tech Team',
      });

      expect(result.data.taggedCount).toBe(1);
      expect(result.data.totalContacts).toBe(2);
      expect(
        services.kgRelationshipService.createRelation
      ).toHaveBeenCalledTimes(1);
      expect(
        services.kgRelationshipService.createRelation
      ).toHaveBeenCalledWith({
        from: 'contact-2',
        to: 'tag-123',
        type: 'tagged_with',
        properties: {},
      });
    });

    it('tags every untagged contact and returns exact counts', async () => {
      services.kgRelationshipService.queryRelations
        .mockResolvedValueOnce({
          success: true,
          data: [
            { from_entity_id: 'contact-1', to_entity_id: COMPANY_ID },
            { from_entity_id: 'contact-2', to_entity_id: COMPANY_ID },
            { from_entity_id: 'contact-3', to_entity_id: COMPANY_ID },
          ],
        })
        .mockResolvedValue({ success: true, data: [] });

      services.kgRelationshipService.createRelation.mockResolvedValue({
        success: true,
        data: { id: 'relation-new' },
      });

      const config = registeredHandlers.get('company:autoTagContacts');
      const result = await config.handler({
        company_id: COMPANY_ID,
        tag_name: 'Tech Team',
      });

      expect(result).toEqual({
        success: true,
        data: {
          taggedCount: 3,
          totalContacts: 3,
          tag: { id: 'tag-123', name: 'Tech Team', properties: {} },
          companyId: COMPANY_ID,
        },
      });
      expect(
        services.kgRelationshipService.createRelation
      ).toHaveBeenCalledTimes(3);
    });

    it('does not increment taggedCount when createRelation fails', async () => {
      services.kgRelationshipService.queryRelations
        .mockResolvedValueOnce({
          success: true,
          data: [{ from_entity_id: 'contact-1', to_entity_id: COMPANY_ID }],
        })
        .mockResolvedValueOnce({ success: true, data: [] });

      services.kgRelationshipService.createRelation.mockResolvedValue({
        success: false,
        error: 'insert failed',
      });

      const config = registeredHandlers.get('company:autoTagContacts');
      const result = await config.handler({
        company_id: COMPANY_ID,
        tag_name: 'Tech Team',
      });

      expect(result.data.taggedCount).toBe(0);
      expect(result.data.totalContacts).toBe(1);
    });

    // Story 80.2: RelationshipServiceFacade.createRelation announces the
    // tagged contact and the tag as `updated` (RelationshipServiceFacade
    // graphChange test); the handler never broadcasts itself.
    it('creates a relation only for the untagged contact and does not broadcast itself', async () => {
      services.kgRelationshipService.queryRelations
        .mockResolvedValueOnce({
          success: true,
          data: [
            { from_entity_id: 'contact-1', to_entity_id: COMPANY_ID },
            { from_entity_id: 'contact-2', to_entity_id: COMPANY_ID },
          ],
        })
        .mockResolvedValueOnce({
          success: true,
          data: [{ from_entity_id: 'contact-1', to_entity_id: 'tag-123' }],
        })
        .mockResolvedValueOnce({ success: true, data: [] });

      services.kgRelationshipService.createRelation.mockResolvedValue({
        success: true,
        data: { id: 'relation-new' },
      });

      const config = registeredHandlers.get('company:autoTagContacts');
      await config.handler({
        company_id: COMPANY_ID,
        tag_name: 'Tech Team',
      });

      // Only the newly-tagged contact (contact-2) gets a relation write —
      // contact-1 was already tagged and skipped.
      expect(
        services.kgRelationshipService.createRelation
      ).toHaveBeenCalledTimes(1);
      expect(
        services.kgRelationshipService.createRelation
      ).toHaveBeenCalledWith(
        expect.objectContaining({ from: 'contact-2', type: 'tagged_with' })
      );
      expect(broadcastKgChange).not.toHaveBeenCalled();
    });

    it('does not broadcast when createRelation fails', async () => {
      services.kgRelationshipService.queryRelations
        .mockResolvedValueOnce({
          success: true,
          data: [{ from_entity_id: 'contact-1', to_entity_id: COMPANY_ID }],
        })
        .mockResolvedValueOnce({ success: true, data: [] });

      services.kgRelationshipService.createRelation.mockResolvedValue({
        success: false,
        error: 'insert failed',
      });

      const config = registeredHandlers.get('company:autoTagContacts');
      await config.handler({
        company_id: COMPANY_ID,
        tag_name: 'Tech Team',
      });

      expect(broadcastKgChange).not.toHaveBeenCalled();
    });

    it('does not broadcast when there are no works_at relations', async () => {
      services.kgRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [],
      });

      const config = registeredHandlers.get('company:autoTagContacts');
      await config.handler({
        company_id: COMPANY_ID,
        tag_name: 'Tech Team',
      });

      expect(broadcastKgChange).not.toHaveBeenCalled();
    });
  });
});
