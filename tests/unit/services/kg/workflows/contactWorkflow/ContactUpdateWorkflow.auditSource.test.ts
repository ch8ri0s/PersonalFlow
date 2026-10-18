// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 40.2: ContactUpdateWorkflow forwards the caller's audit `source` to
 * `entityService.updateEntity`, so a user edit is recorded as `source: 'user'`
 * in its `field_update` observations. Mock-only (no SQLite).
 */
import { describe, it, expect, vi } from 'vitest';
import { ContactUpdateWorkflow } from '../../../../../../src/services/kg/workflows/contactWorkflow/update/ContactUpdateWorkflow';
import type { ContactUpdateWorkflowServices } from '../../../../../../src/services/kg/workflows/contactWorkflow/update/ContactUpdateWorkflow.types';

function buildWorkflow() {
  const updateEntity = vi.fn().mockResolvedValue({
    success: true,
    data: { id: 'contact-1', type: 'Contact', properties: {} },
  });
  const services = {
    entityService: {
      updateEntity,
      getEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'contact-1', type: 'Contact', properties: {} },
      }),
    },
    transactionManager: {
      withTransaction: vi.fn(
        async (fn: (tx: unknown) => unknown) => await fn(undefined)
      ),
    },
    contactRelationService: {},
    dedupeKeyService: { regenerateKeys: vi.fn() },
  } as unknown as ContactUpdateWorkflowServices;
  return { workflow: new ContactUpdateWorkflow(services), updateEntity };
}

describe('ContactUpdateWorkflow — audit source (Story 40.2)', () => {
  it('passes options.source to updateEntity', async () => {
    const { workflow, updateEntity } = buildWorkflow();

    await workflow.updateContact('contact-1', {
      contact_data: { job_title: 'CTO' },
      user_id: 'u-1',
      source: 'user',
    });

    expect(updateEntity).toHaveBeenCalledWith({
      id: 'contact-1',
      data: { properties: { job_title: 'CTO' } },
      userId: 'u-1',
      source: 'user',
    });
  });

  it('leaves source undefined when the caller gives none (service default applies)', async () => {
    const { workflow, updateEntity } = buildWorkflow();

    await workflow.updateContact('contact-1', {
      contact_data: { job_title: 'CTO' },
    });

    expect(updateEntity.mock.calls[0][0].source).toBeUndefined();
  });
});
