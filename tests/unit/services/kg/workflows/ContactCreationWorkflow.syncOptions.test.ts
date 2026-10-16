// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactCreationWorkflow — the two caller opt-ins Story 54.2 contact sync
 * needs, run against the REAL contact-form validator:
 *
 *  - `allow_partial_name`: one name is enough (both stay required for every
 *    other caller), but a contact with no name at all, or an over-long name,
 *    is still refused;
 *  - `background_duplicate_check: false`: no per-contact duplicate scan is
 *    queued (the default still queues one);
 *  - the form accepts `source: 'outlook'`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ContactCreationWorkflow } from '../../../../../src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow';
import type { ContactCreationWorkflowServices } from '../../../../../src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow.types';
import type { ContactCreationWorkflowOptions } from '../../../../../src/services/kg/workflows/contactWorkflow/ContactWorkflowFacade.types';
import { ValidationService } from '../../../../../src/services/kg/ValidationService';
import { validateContactFormData } from '../../../../../src/services/kg/schemas/ContactValidationSchemas';

function buildServices() {
  const createEntity = vi.fn().mockResolvedValue({
    success: true,
    data: { id: 'new-contact-1', type: 'Contact', properties: {} },
  });
  const checkSingleContact = vi
    .fn()
    .mockResolvedValue({ success: true, data: { duplicates_found: 0 } });
  const validationService = new ValidationService();
  const validateSpy = vi.spyOn(validationService, 'validateContactForm');
  const services = {
    entityService: { createEntity, batchGet: vi.fn() },
    searchService: { findDuplicates: vi.fn() },
    transactionManager: {
      withTransaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn({})),
    },
    validationService,
    contactRelationService: {
      createContactRelations: vi.fn().mockResolvedValue([]),
    },
    duplicateDetectionService: { checkSingleContact },
  } as unknown as ContactCreationWorkflowServices;
  return { services, createEntity, checkSingleContact, validateSpy };
}

type ContactData = ContactCreationWorkflowOptions['contact_data'];

describe('ContactCreationWorkflow — contact-sync opt-ins', () => {
  let built: ReturnType<typeof buildServices>;
  let workflow: ContactCreationWorkflow;

  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    built = buildServices();
    workflow = new ContactCreationWorkflow(built.services);
  });

  const create = (
    contact_data: ContactData,
    options: Partial<ContactCreationWorkflowOptions> = {}
  ) =>
    workflow.createContact({
      contact_data,
      skip_deduplication: true,
      ...options,
    });

  it('without the opt-in, both names stay required', async () => {
    const result = await create({
      first_name: 'Mom',
      last_name: '',
      source: 'outlook',
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Last name is required/);
    expect(built.createEntity).not.toHaveBeenCalled();
    expect(built.validateSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ allowPartialData: false })
    );
  });

  it.each([[{ first_name: 'Mom' }], [{ last_name: 'Dentist' }]])(
    'allow_partial_name creates a single-name contact %j',
    async (names) => {
      const result = await create(
        { ...names, source: 'outlook' },
        { allow_partial_name: true }
      );

      expect(result.success).toBe(true);
      expect(result.data?.contact?.id).toBe('new-contact-1');
      expect(built.createEntity).toHaveBeenCalledTimes(1);
      expect(built.validateSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ allowPartialData: true })
      );
    }
  );

  it.each([
    [{}, /First or last name is required/],
    [{ first_name: '   ', last_name: '' }, /First or last name is required/],
    [{ first_name: 'x'.repeat(101) }, /First name too long/],
    [{ first_name: 'Ok', last_name: 'y'.repeat(101) }, /Last name too long/],
  ])('allow_partial_name still refuses %j', async (names, message: RegExp) => {
    const result = await create(names as ContactData, {
      allow_partial_name: true,
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(message);
    expect(built.createEntity).not.toHaveBeenCalled();
  });

  it('allow_partial_name relaxes only the names: a bad email still fails the form', async () => {
    const result = await create(
      { first_name: 'Mom', emails: [{ address: 'not-an-email' }] },
      { allow_partial_name: true }
    );

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Invalid email/);
  });

  it('queues the background duplicate scan by default', async () => {
    await create({ first_name: 'Ada', last_name: 'Lovelace' });

    expect(built.checkSingleContact).toHaveBeenCalledWith(
      expect.objectContaining({ contact_id: 'new-contact-1' })
    );
  });

  it('background_duplicate_check: false queues no scan', async () => {
    const result = await create(
      { first_name: 'Ada', last_name: 'Lovelace' },
      { background_duplicate_check: false }
    );

    expect(result.success).toBe(true);
    expect(built.checkSingleContact).not.toHaveBeenCalled();
  });

  it('the contact form accepts source outlook (and still refuses an unknown source)', () => {
    const names = { first_name: 'Ada', last_name: 'Lovelace' };
    expect(
      validateContactFormData({ ...names, source: 'outlook' })
    ).toMatchObject({ success: true });
    expect(
      validateContactFormData({ ...names, source: 'carrier-pigeon' })
    ).toMatchObject({ success: false });
  });
});
