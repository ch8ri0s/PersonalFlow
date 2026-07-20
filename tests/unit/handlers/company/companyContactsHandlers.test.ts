/**
 * Unit tests for `company:getContacts` IPC handler
 * (src/electron/handlers/migrated/company/companyContactsHandlers.ts).
 *
 * Direct-module test — the parent router test
 * (tests/unit/handlers/companyHandlers.test.ts) only exercises this
 * behaviour indirectly through companyHandlers.ts.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerCompanyContactsHandlers } from '../../../../src/electron/handlers/migrated/company/companyContactsHandlers';
import { IPCHandlerFactory } from '../../../../src/electron/handlers/ipcHandlerFactory';
import type { CompanyHandlerServices } from '../../../../src/electron/handlers/migrated/company-services.types';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from '../helpers/handlerTestKit';

describe('companyContactsHandlers', () => {
  let factory: IPCHandlerFactory;
  let services: CompanyHandlerServices;
  let registeredHandlers: Map<string, any>;

  const COMPANY_ID = '11111111-1111-4111-8111-111111111111';

  beforeEach(() => {
    ({ factory, registeredHandlers } = makeMockFactory());

    services = {
      kgEntityService: {
        getEntity: vi.fn(),
        getEntitiesByIds: vi.fn(),
      },
      kgRelationshipService: {
        queryRelations: vi.fn(),
      },
      kgSearchService: {},
      kgIntelligenceService: {},
    } as any;

    registerCompanyContactsHandlers(factory, services);
  });

  it('registers exactly the company:getContacts channel', () => {
    expectRegisteredChannels(factory, ['company:getContacts']);
  });

  describe('SERVICE_UNAVAILABLE guard', () => {
    it.each([['kgEntityService'], ['kgRelationshipService']])(
      'rejects when %s is missing',
      async (field) => {
        (services as any)[field] = undefined;
        const config = registeredHandlers.get('company:getContacts');
        const result = await config.handler({ company_id: COMPANY_ID });

        expect(result).toEqual({
          success: false,
          error: 'Required services not available',
          code: 'SERVICE_UNAVAILABLE',
        });
      }
    );
  });

  describe('Zod schema validation', () => {
    it('rejects a non-UUID company_id', () => {
      const config = registeredHandlers.get('company:getContacts');
      const parsed = config.schema.safeParse({ company_id: 'not-a-uuid' });

      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues[0]?.path).toEqual(['company_id']);
    });

    it('accepts a valid UUID company_id', () => {
      const config = registeredHandlers.get('company:getContacts');
      const parsed = config.schema.safeParse({ company_id: COMPANY_ID });

      expect(parsed.success).toBe(true);
    });

    it('defaults include_former to true when omitted', () => {
      const config = registeredHandlers.get('company:getContacts');
      const parsed = config.schema.safeParse({ company_id: COMPANY_ID });

      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.include_former).toBe(true);
      }
    });

    it('rejects a non-boolean include_former', () => {
      const config = registeredHandlers.get('company:getContacts');
      const parsed = config.schema.safeParse({
        company_id: COMPANY_ID,
        include_former: 'yes',
      });
      expect(parsed.success).toBe(false);
    });
  });

  describe('company lookup', () => {
    it('returns "Company not found" when getEntity fails', async () => {
      services.kgEntityService.getEntity.mockResolvedValue({
        success: false,
      });

      const config = registeredHandlers.get('company:getContacts');
      const result = await config.handler({ company_id: COMPANY_ID });

      expect(result).toEqual({ success: false, error: 'Company not found' });
      expect(
        services.kgRelationshipService.queryRelations
      ).not.toHaveBeenCalled();
    });
  });

  describe('empty relations', () => {
    it('returns an empty result when there are no works_at relations', async () => {
      services.kgEntityService.getEntity.mockResolvedValue({
        success: true,
        data: { id: COMPANY_ID, type: 'Company', name: 'EmptyCorp' },
      });
      services.kgRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [],
      });

      const config = registeredHandlers.get('company:getContacts');
      const result = await config.handler({ company_id: COMPANY_ID });

      expect(result).toEqual({
        success: true,
        data: { contacts: [], totalCurrent: 0, totalFormer: 0 },
      });
      expect(
        services.kgRelationshipService.queryRelations
      ).toHaveBeenCalledWith({
        to_entity_id: COMPANY_ID,
        relation_type: 'works_at',
      });
    });
  });

  describe('includeFormer filtering', () => {
    beforeEach(() => {
      services.kgEntityService.getEntity.mockResolvedValue({
        success: true,
        data: { id: COMPANY_ID, type: 'Company', name: 'TechCorp' },
      });
      services.kgRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: 'contact-1',
            to_entity_id: COMPANY_ID,
            properties: { is_current: true, title: 'Engineer' },
          },
          {
            from_entity_id: 'contact-2',
            to_entity_id: COMPANY_ID,
            properties: { is_current: false, title: 'Manager' },
          },
        ],
      });
      services.kgEntityService.getEntitiesByIds.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'contact-1',
            type: 'Contact',
            properties: { first_name: 'John', last_name: 'Doe' },
          },
          {
            id: 'contact-2',
            type: 'Contact',
            properties: { first_name: 'Jane', last_name: 'Smith' },
          },
        ],
      });
    });

    it('includes former employees by default (include_former omitted)', async () => {
      const config = registeredHandlers.get('company:getContacts');
      const result = await config.handler({ company_id: COMPANY_ID });

      expect(result.data.contacts).toHaveLength(2);
      expect(result.data.totalCurrent).toBe(1);
      expect(result.data.totalFormer).toBe(1);
    });

    it('excludes former employees when include_former=false', async () => {
      const config = registeredHandlers.get('company:getContacts');
      const result = await config.handler({
        company_id: COMPANY_ID,
        include_former: false,
      });

      expect(result.data.contacts).toHaveLength(1);
      expect(result.data.contacts[0].id).toBe('contact-1');
      expect(result.data.totalCurrent).toBe(1);
      expect(result.data.totalFormer).toBe(0);
      // Only the current contact's id should have been fetched
      expect(services.kgEntityService.getEntitiesByIds).toHaveBeenCalledWith([
        'contact-1',
      ]);
    });
  });

  describe('transformation', () => {
    it('picks the primary email/phone when multiple are present', async () => {
      services.kgEntityService.getEntity.mockResolvedValue({
        success: true,
        data: { id: COMPANY_ID, type: 'Company', name: 'TechCorp' },
      });
      services.kgRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: 'contact-1',
            to_entity_id: COMPANY_ID,
            properties: { is_current: true, title: 'Engineer' },
          },
        ],
      });
      services.kgEntityService.getEntitiesByIds.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'contact-1',
            type: 'Contact',
            properties: {
              first_name: 'John',
              last_name: 'Doe',
              emails: [
                { address: 'secondary@example.com', is_primary: false },
                { address: 'primary@example.com', is_primary: true },
              ],
              phones: [
                { number: '111-1111', is_primary: false },
                { number: '222-2222', is_primary: true },
              ],
            },
          },
        ],
      });

      const config = registeredHandlers.get('company:getContacts');
      const result = await config.handler({ company_id: COMPANY_ID });

      expect(result.data.contacts[0].email).toBe('primary@example.com');
      expect(result.data.contacts[0].phone).toBe('222-2222');
    });

    it('falls back to the first email/phone when none is marked primary', async () => {
      services.kgEntityService.getEntity.mockResolvedValue({
        success: true,
        data: { id: COMPANY_ID, type: 'Company', name: 'TechCorp' },
      });
      services.kgRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: 'contact-1',
            to_entity_id: COMPANY_ID,
            properties: { is_current: true },
          },
        ],
      });
      services.kgEntityService.getEntitiesByIds.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'contact-1',
            type: 'Contact',
            properties: {
              first_name: 'John',
              last_name: 'Doe',
              emails: [{ address: 'first@example.com' }],
              phones: [{ number: '333-3333' }],
            },
          },
        ],
      });

      const config = registeredHandlers.get('company:getContacts');
      const result = await config.handler({ company_id: COMPANY_ID });

      expect(result.data.contacts[0].email).toBe('first@example.com');
      expect(result.data.contacts[0].phone).toBe('333-3333');
    });

    it('drops a relation whose contact is missing from the entity lookup', async () => {
      services.kgEntityService.getEntity.mockResolvedValue({
        success: true,
        data: { id: COMPANY_ID, type: 'Company', name: 'TechCorp' },
      });
      services.kgRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: 'contact-1',
            to_entity_id: COMPANY_ID,
            properties: { is_current: true },
          },
          {
            from_entity_id: 'contact-ghost',
            to_entity_id: COMPANY_ID,
            properties: { is_current: true },
          },
        ],
      });
      // getEntitiesByIds only returns contact-1 — contact-ghost was deleted/missing
      services.kgEntityService.getEntitiesByIds.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'contact-1',
            type: 'Contact',
            properties: { first_name: 'John', last_name: 'Doe' },
          },
        ],
      });

      const config = registeredHandlers.get('company:getContacts');
      const result = await config.handler({ company_id: COMPANY_ID });

      expect(result.data.contacts).toHaveLength(1);
      expect(result.data.contacts[0].id).toBe('contact-1');
      expect(result.data.totalCurrent).toBe(1);
    });

    it('sorts current employees first, then alphabetically by displayName', async () => {
      services.kgEntityService.getEntity.mockResolvedValue({
        success: true,
        data: { id: COMPANY_ID, type: 'Company', name: 'TechCorp' },
      });
      services.kgRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: 'contact-z-former',
            to_entity_id: COMPANY_ID,
            properties: { is_current: false },
          },
          {
            from_entity_id: 'contact-b-current',
            to_entity_id: COMPANY_ID,
            properties: { is_current: true },
          },
          {
            from_entity_id: 'contact-a-current',
            to_entity_id: COMPANY_ID,
            properties: { is_current: true },
          },
          {
            from_entity_id: 'contact-a-former',
            to_entity_id: COMPANY_ID,
            properties: { is_current: false },
          },
        ],
      });
      services.kgEntityService.getEntitiesByIds.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'contact-z-former',
            type: 'Contact',
            properties: { first_name: 'Zoe', last_name: 'Last' },
          },
          {
            id: 'contact-b-current',
            type: 'Contact',
            properties: { first_name: 'Bob', last_name: 'Last' },
          },
          {
            id: 'contact-a-current',
            type: 'Contact',
            properties: { first_name: 'Alice', last_name: 'Last' },
          },
          {
            id: 'contact-a-former',
            type: 'Contact',
            properties: { first_name: 'Aaron', last_name: 'Last' },
          },
        ],
      });

      const config = registeredHandlers.get('company:getContacts');
      const result = await config.handler({ company_id: COMPANY_ID });

      expect(result.data.contacts.map((c: any) => c.id)).toEqual([
        'contact-a-current',
        'contact-b-current',
        'contact-a-former',
        'contact-z-former',
      ]);
    });
  });

  describe('happy path', () => {
    it('returns the exact transformed shape for a fully-populated contact', async () => {
      services.kgEntityService.getEntity.mockResolvedValue({
        success: true,
        data: { id: COMPANY_ID, type: 'Company', name: 'TechCorp' },
      });
      services.kgRelationshipService.queryRelations.mockResolvedValue({
        success: true,
        data: [
          {
            from_entity_id: 'contact-1',
            to_entity_id: COMPANY_ID,
            properties: {
              is_current: true,
              title: 'Senior Engineer',
              start_date: '2024-01-01',
            },
          },
        ],
      });
      services.kgEntityService.getEntitiesByIds.mockResolvedValue({
        success: true,
        data: [
          {
            id: 'contact-1',
            type: 'Contact',
            properties: {
              first_name: 'John',
              last_name: 'Doe',
              emails: [{ address: 'john@example.com', is_primary: true }],
              phones: [{ number: '555-1234', is_primary: true }],
            },
          },
        ],
      });

      const config = registeredHandlers.get('company:getContacts');
      const result = await config.handler({
        company_id: COMPANY_ID,
        include_former: true,
      });

      expect(result).toEqual({
        success: true,
        data: {
          contacts: [
            {
              id: 'contact-1',
              firstName: 'John',
              lastName: 'Doe',
              displayName: 'John Doe',
              email: 'john@example.com',
              phone: '555-1234',
              position: 'Senior Engineer',
              employment: {
                isCurrent: true,
                title: 'Senior Engineer',
                startDate: '2024-01-01',
                endDate: undefined,
              },
            },
          ],
          totalCurrent: 1,
          totalFormer: 0,
        },
      });
    });
  });
});
