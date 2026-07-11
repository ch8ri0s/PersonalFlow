// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit test: ContactUpdateWorkflow dedupe-key regeneration trigger (Story 50.2).
 *
 * Proves that editing a contact's `linkedin_url` regenerates the dedupe keys
 * (so a stale `linkedin_url_key` never survives the edit), and that an update
 * which does NOT change any dedupe-key input leaves the keys untouched.
 *
 * Native-module-free: all services are plain vi.fn() mocks; no SQLite handle.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ContactUpdateWorkflow } from '../../../../../../src/services/kg/workflows/contactWorkflow/update/ContactUpdateWorkflow';
import type { ContactUpdateWorkflowServices } from '../../../../../../src/services/kg/workflows/contactWorkflow/update/ContactUpdateWorkflow.types';

function buildWorkflow() {
  const regenerateKeys = vi.fn().mockResolvedValue({ success: true, data: {} });

  const updateEntity = vi.fn().mockResolvedValue({
    success: true,
    data: { id: 'contact-1', type: 'Contact', properties: {} },
  });
  const getEntity = vi.fn().mockResolvedValue({
    success: true,
    data: { id: 'contact-1', type: 'Contact', properties: {} },
  });

  const withTransaction = vi.fn(
    async (fn: (tx: unknown) => unknown) => await fn(undefined)
  );

  const services = {
    entityService: { updateEntity, getEntity },
    transactionManager: { withTransaction },
    contactRelationService: {},
    dedupeKeyService: { regenerateKeys },
  } as unknown as ContactUpdateWorkflowServices;

  const workflow = new ContactUpdateWorkflow(services);
  return { workflow, regenerateKeys, updateEntity, getEntity };
}

describe('ContactUpdateWorkflow — dedupe-key regeneration trigger', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('regenerates dedupe keys when linkedin_url changes', async () => {
    const { workflow, regenerateKeys } = buildWorkflow();

    const result = await workflow.updateContact('contact-1', {
      contact_data: { linkedin_url: 'https://linkedin.com/in/jane-doe' },
    });

    expect(result.success).toBe(true);
    expect(regenerateKeys).toHaveBeenCalledTimes(1);
    expect(regenerateKeys).toHaveBeenCalledWith('contact-1');
  });

  it('does NOT regenerate dedupe keys when contact_data changes but linkedin_url is absent', async () => {
    const { workflow, regenerateKeys } = buildWorkflow();

    const result = await workflow.updateContact('contact-1', {
      contact_data: { first_name: 'Jane' },
    });

    expect(result.success).toBe(true);
    expect(regenerateKeys).not.toHaveBeenCalled();
  });

  it('still regenerates dedupe keys when only emails change (existing behaviour preserved)', async () => {
    const { workflow, regenerateKeys } = buildWorkflow();

    // No contactRelationService email methods are exercised because we drive
    // regeneration purely via the trigger; emails add path needs those mocks,
    // so assert the trigger via remove_emails (an id list, no relation calls
    // beyond removeContactRelation/isEntityOrphaned which we stub minimally).
    const services = (
      workflow as unknown as {
        contactRelationService: Record<string, unknown>;
      }
    ).contactRelationService;
    services.removeContactRelation = vi.fn().mockResolvedValue(undefined);
    services.isEntityOrphaned = vi.fn().mockResolvedValue(false);

    const result = await workflow.updateContact('contact-1', {
      remove_emails: ['email-1'],
    });

    expect(result.success).toBe(true);
    expect(regenerateKeys).toHaveBeenCalledTimes(1);
  });
});
