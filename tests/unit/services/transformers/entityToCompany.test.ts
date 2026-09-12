/**
 * Entity to Company Transformer Tests
 * snake_case (backend) → camelCase (frontend), including JSON properties.
 */

import { describe, it, expect, vi } from 'vitest';
import { transformEntityToCompany } from '../../../../src/services/transformers/entityToCompany';
import { logger } from '../../../../src/utils/logger';
import type { Entity } from '../../../../src/types/kg/entity.types';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

const companyEntity = (
  overrides: Partial<Entity> = {},
  properties: unknown = {}
): Entity =>
  ({
    id: 'company-1',
    type: 'Company',
    name: 'Acme',
    properties,
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-06-01T00:00:00Z',
    is_current: 1,
    confidence: 1.0,
    ...overrides,
  }) as Entity;

describe('transformEntityToCompany', () => {
  it('converts snake_case properties to camelCase', async () => {
    const db = { all: vi.fn().mockResolvedValue([{ count: 3 }]) };
    const company = await transformEntityToCompany(
      companyEntity(
        {},
        {
          industry: 'Software',
          linkedin_url: 'https://linkedin.com/company/acme',
          logo_url: 'https://example.com/logo.png',
          user_id: 'user-9',
          tags: ['saas'],
        }
      ),
      db
    );

    expect(company.name).toBe('Acme');
    expect(company.industry).toBe('Software');
    expect(company.linkedinUrl).toBe('https://linkedin.com/company/acme');
    expect(company.logoUrl).toBe('https://example.com/logo.png');
    expect(company.userId).toBe('user-9');
    expect(company.tags).toEqual(['saas']);
    expect(company.contactCount).toBe(3);
    expect(company.createdAt).toBe('2024-01-01T00:00:00Z');
    expect(company).not.toHaveProperty('linkedin_url');
    expect(company).not.toHaveProperty('logo_url');
    expect(company).not.toHaveProperty('user_id');
    expect(db.all).toHaveBeenCalledTimes(1);
  });

  it('parses JSON-string properties', async () => {
    const db = { all: vi.fn().mockResolvedValue([{ count: 0 }]) };
    const company = await transformEntityToCompany(
      companyEntity(
        { name: '' },
        JSON.stringify({
          name: 'From Json',
          domain: 'acme.test',
        })
      ),
      db
    );

    expect(company.name).toBe('From Json');
    expect(company.domain).toBe('acme.test');
  });

  it('uses preloadedContactCount and skips the count query', async () => {
    const db = { all: vi.fn() };
    const company = await transformEntityToCompany(companyEntity(), db, 12);

    expect(company.contactCount).toBe(12);
    expect(db.all).not.toHaveBeenCalled();
  });

  it('returns contactCount 0 when the count query fails', async () => {
    const db = {
      all: vi.fn().mockRejectedValue(new Error('Database error')),
    };
    const company = await transformEntityToCompany(companyEntity(), db);

    expect(company.contactCount).toBe(0);
    expect(logger.error).toHaveBeenCalledWith(
      'Failed to fetch company contact count',
      expect.objectContaining({
        companyId: 'company-1',
        error: 'Database error',
      })
    );
  });
});
