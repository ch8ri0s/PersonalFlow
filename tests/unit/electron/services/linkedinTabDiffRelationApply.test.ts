// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { findOrCreateCompany } from '../../../../src/electron/services/linkedinTabDiffRelationApply';
import type { EntityWriteServiceLike } from '../../../../src/electron/services/linkedinTabDiffDeps';
import type { Entity } from '../../../../src/types/kg/entity.types';

function company(id: string, name: string): Entity {
  return {
    id,
    type: 'Company',
    name,
    properties: { name },
    confidence: 1,
    is_current: 1,
  } as Entity;
}

function makeEntityService(opts: {
  queryEntities: Entity[];
  created?: Entity;
}): EntityWriteServiceLike {
  const created = opts.created ?? company('co-created', 'Beta Corp');
  return {
    getEntity: vi.fn(),
    queryEntities: vi.fn().mockResolvedValue({
      success: true,
      data: { entities: opts.queryEntities },
    }),
    createEntity: vi.fn().mockResolvedValue({ success: true, data: created }),
    updateEntity: vi.fn(),
    markVerified: vi.fn(),
  };
}

describe('findOrCreateCompany — do not reuse a different company', () => {
  it('reuses the company when the queried row matches the requested name', async () => {
    const entityService = makeEntityService({
      queryEntities: [company('co-beta', 'Beta Corp')],
    });

    const result = await findOrCreateCompany('Beta Corp', entityService);

    expect(result.success).toBe(true);
    expect(result.data?.id).toBe('co-beta');
    expect(entityService.createEntity).not.toHaveBeenCalled();
    expect(entityService.queryEntities).toHaveBeenCalledWith(
      { type: 'Company', properties: { name: 'Beta Corp' } },
      { limit: 1 }
    );
  });

  it('creates a new company when LIMIT 1 returns a different employer', async () => {
    const created = company('co-created', 'Beta Corp');
    const entityService = makeEntityService({
      queryEntities: [company('co-acme', 'Acme')],
      created,
    });

    const result = await findOrCreateCompany('Beta Corp', entityService);

    expect(result.success).toBe(true);
    expect(result.data?.id).toBe('co-created');
    expect(entityService.createEntity).toHaveBeenCalledWith({
      type: 'Company',
      name: 'Beta Corp',
      data: { name: 'Beta Corp' },
      source: 'linkedin_diff',
    });
  });

  it('creates a new company when no row is returned', async () => {
    const created = company('co-created', 'Beta Corp');
    const entityService = makeEntityService({
      queryEntities: [],
      created,
    });

    const result = await findOrCreateCompany('Beta Corp', entityService);

    expect(result.success).toBe(true);
    expect(result.data?.id).toBe('co-created');
    expect(entityService.createEntity).toHaveBeenCalledTimes(1);
  });

  it('rejects a LIMIT 1 row when properties.name mismatches even if column matches', async () => {
    const created = company('co-created', 'Beta Corp');
    const mismatched = {
      ...company('co-wrong', 'Beta Corp'),
      properties: { name: 'Acme' },
    } as Entity;
    const entityService = makeEntityService({
      queryEntities: [mismatched],
      created,
    });

    const result = await findOrCreateCompany('Beta Corp', entityService);

    expect(result.success).toBe(true);
    expect(result.data?.id).toBe('co-created');
    expect(entityService.createEntity).toHaveBeenCalledTimes(1);
  });

  it('reuses a legacy company that only has entities.name (no properties.name)', async () => {
    const legacy = {
      ...company('co-legacy', 'Beta Corp'),
      properties: {},
    } as Entity;
    const entityService = makeEntityService({
      queryEntities: [legacy],
    });

    const result = await findOrCreateCompany('Beta Corp', entityService);

    expect(result.success).toBe(true);
    expect(result.data?.id).toBe('co-legacy');
    expect(entityService.createEntity).not.toHaveBeenCalled();
  });

  it('fails closed when queryEntities fails (does not create a duplicate)', async () => {
    const entityService = makeEntityService({ queryEntities: [] });
    (entityService.queryEntities as ReturnType<typeof vi.fn>).mockResolvedValue(
      {
        success: false,
        error: 'DB_TIMEOUT',
      }
    );

    const result = await findOrCreateCompany('Beta Corp', entityService);

    expect(result.success).toBe(false);
    expect(result.error).toBe('DB_TIMEOUT');
    expect(entityService.createEntity).not.toHaveBeenCalled();
  });

  it('rejects blank or whitespace-only company names', async () => {
    const entityService = makeEntityService({ queryEntities: [] });

    const result = await findOrCreateCompany('   ', entityService);

    expect(result.success).toBe(false);
    expect(result.error).toBe('INVALID_COMPANY_NAME');
    expect(entityService.queryEntities).not.toHaveBeenCalled();
    expect(entityService.createEntity).not.toHaveBeenCalled();
  });

  it('trims the requested name for lookup and create', async () => {
    const entityService = makeEntityService({
      queryEntities: [company('co-beta', 'Beta Corp')],
    });

    const result = await findOrCreateCompany('  Beta Corp  ', entityService);

    expect(result.success).toBe(true);
    expect(result.data?.id).toBe('co-beta');
    expect(entityService.queryEntities).toHaveBeenCalledWith(
      { type: 'Company', properties: { name: 'Beta Corp' } },
      { limit: 1 }
    );
  });
});
