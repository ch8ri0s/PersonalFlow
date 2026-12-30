// SPDX-License-Identifier: EUPL-1.2
/**
 * #801: sanitizeEntityData recursed into Date values and returned `{}`.
 */
import { describe, it, expect, vi } from 'vitest';
import { EntityValidationService } from '../../../../../src/services/kg/validation/EntityValidationService';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';

describe('EntityValidationService.sanitizeEntityData — dates', () => {
  const service = new EntityValidationService({
    all: vi.fn(),
    run: vi.fn(),
    exec: vi.fn(),
    prepare: vi.fn(),
  } as unknown as IDatabaseAccess);
  const iso = '2026-03-01T10:00:00.000Z';

  it('turns a Date into an ISO string at any depth', () => {
    expect(
      service.sanitizeEntityData({
        expiresAt: new Date(iso),
        nested: { seenAt: new Date(iso) },
      })
    ).toEqual({ expires_at: iso, nested: { seen_at: iso } });
  });

  it('skips an invalid Date and keeps the other fields', () => {
    expect(
      service.sanitizeEntityData({ expiresAt: new Date('nope'), name: 'x' })
    ).toEqual({ name: 'x' });
  });
});
