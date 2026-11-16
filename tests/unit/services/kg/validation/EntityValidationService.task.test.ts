// SPDX-License-Identifier: EUPL-1.2
/**
 * Task entities (M9): name extraction and passthrough validation.
 */
import { describe, it, expect, vi } from 'vitest';
import { EntityValidationService } from '../../../../../src/services/kg/validation/EntityValidationService';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';

describe('EntityValidationService — Task', () => {
  const service = new EntityValidationService({
    all: vi.fn(),
    run: vi.fn(),
    exec: vi.fn(),
    prepare: vi.fn(),
  } as unknown as IDatabaseAccess);

  it('uses the task content (data.name) as the entity name', () => {
    expect(service.extractEntityName('Task', { name: 'Call Anna' })).toBe(
      'Call Anna'
    );
  });

  it('falls back to a placeholder name', () => {
    expect(service.extractEntityName('Task', {})).toBe('Untitled task');
  });

  it('accepts task data (no type-specific schema)', async () => {
    const result = await service.validateEntityData('Task', {
      name: 'x',
      due_at: 1,
    });
    expect(result.success).toBe(true);
    expect(result.data?.valid).toBe(true);
  });
});
