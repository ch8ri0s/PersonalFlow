// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactCreationWorkflow — the two caller opt-ins Story 54.2 contact sync
 * needs, run against the REAL contact-form validator:
 *
 *  - `allow_partial_name`: one name is enough (both stay required for every
 *    other caller), but a contact with no name at all, or an over-long name,
 *    is still refused;
 *  - `background_duplicate_check: false`: no per-contact duplicate scan is
 *    queued (the default still queues one — DW-282: a targeted, review-only
 *    `checkContacts` run, never the legacy `checkSingleContact`);
 *  - the form accepts `source: 'outlook'`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ContactCreationWorkflow } from '../../../../../src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow';
import { CONTACT_CREATE_DEDUP_CHECK_ID } from '../../../../../src/services/kg/workflows/contactWorkflow/creation/announceQueuedDuplicates';
import { createRecordingGraphChangePort } from '../../../../../src/services/kg/graphChange';
import type { ContactCreationWorkflowServices } from '../../../../../src/services/kg/workflows/contactWorkflow/creation/ContactCreationWorkflow.types';
import type { ContactCreationWorkflowOptions } from '../../../../../src/services/kg/workflows/contactWorkflow/ContactWorkflowFacade.types';
import { ValidationService } from '../../../../../src/services/kg/ValidationService';
import { validateContactFormData } from '../../../../../src/services/kg/schemas/ContactValidationSchemas';

function buildServices() {
  const createEntity = vi.fn().mockResolvedValue({
    success: true,
    data: { id: 'new-contact-1', type: 'Contact', properties: {} },
  });
  const checkContacts = vi
    .fn()
    .mockResolvedValue({ success: true, data: { queued: 0 } });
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
    duplicateDetectionService: { checkContacts },
  } as unknown as ContactCreationWorkflowServices;
  return { services, createEntity, checkContacts, validateSpy };
}

type ContactData = ContactCreationWorkflowOptions['contact_data'];

/** The background check is deferred with setImmediate after the commit. */
const flushImmediate = () =>
  new Promise<void>((resolve) => setImmediate(resolve));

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

  it('queues the background duplicate scan by default — targeted and review-only (DW-282)', async () => {
    await create({ first_name: 'Ada', last_name: 'Lovelace' });
    await flushImmediate();

    expect(built.checkContacts).toHaveBeenCalledWith(['new-contact-1'], {
      autoMerge: false,
    });
  });

  it('launches the background scan only after the transaction committed, deferred (DW-282)', async () => {
    let inTransaction = false;
    let calledInTransaction = false;
    (
      built.services.transactionManager.withTransaction as ReturnType<
        typeof vi.fn
      >
    ).mockImplementationOnce(async (fn: (tx: unknown) => unknown) => {
      inTransaction = true;
      try {
        return await fn({});
      } finally {
        inTransaction = false;
      }
    });
    built.checkContacts.mockImplementation(async () => {
      calledInTransaction = inTransaction;
      return { success: true, data: { queued: 0 } };
    });

    await create({ first_name: 'Ada', last_name: 'Lovelace' });
    // Deferred: not yet launched when createContact resolves.
    expect(built.checkContacts).not.toHaveBeenCalled();

    await flushImmediate();
    expect(built.checkContacts).toHaveBeenCalledTimes(1);
    expect(calledInTransaction).toBe(false);
  });

  it('announces a group the background check queued, after the queue write (DW-303)', async () => {
    const graphChangePort = createRecordingGraphChangePort();
    let resolveCheck!: (value: unknown) => void;
    built.checkContacts.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCheck = resolve;
        })
    );
    workflow = new ContactCreationWorkflow({
      ...built.services,
      graphChangePort,
    });

    await create({ first_name: 'Ada', last_name: 'Lovelace' });
    await flushImmediate();
    // Queue write not settled yet: nothing announced.
    expect(graphChangePort.changes).toEqual([]);

    resolveCheck({ success: true, data: { queued: 1 } });
    await vi.waitFor(() => expect(graphChangePort.changes).toHaveLength(1));
    expect(graphChangePort.changes[0]).toEqual({
      entity_type: 'Contact',
      operation: 'updated',
      entity_ids: [CONTACT_CREATE_DEDUP_CHECK_ID],
    });
  });

  it('announces nothing when the background check queued no group (DW-303)', async () => {
    const graphChangePort = createRecordingGraphChangePort();
    workflow = new ContactCreationWorkflow({
      ...built.services,
      graphChangePort,
    });

    await create({ first_name: 'Ada', last_name: 'Lovelace' });
    await flushImmediate();
    await flushImmediate();

    expect(built.checkContacts).toHaveBeenCalledTimes(1);
    expect(graphChangePort.changes).toEqual([]);
  });

  it('launches no background scan for check_only (DW-282)', async () => {
    await create(
      { first_name: 'Ada', last_name: 'Lovelace' },
      { check_only: true }
    );
    await flushImmediate();

    expect(built.checkContacts).not.toHaveBeenCalled();
  });

  it('a failing background check never fails the create (DW-282)', async () => {
    built.checkContacts.mockRejectedValueOnce(new Error('matcher exploded'));

    const result = await create({ first_name: 'Ada', last_name: 'Lovelace' });
    await flushImmediate();

    expect(result.success).toBe(true);
    expect(result.data?.contact?.id).toBe('new-contact-1');
  });

  it('an unsuccessful background check result never fails the create (DW-282)', async () => {
    built.checkContacts.mockResolvedValueOnce({
      success: false,
      error: 'HistoricalDedupSweep not wired',
    });

    const result = await create({ first_name: 'Ada', last_name: 'Lovelace' });
    await flushImmediate();

    expect(result.success).toBe(true);
  });

  it('a late-bound duplicate detection service is used (DW-282)', async () => {
    const lateCheck = vi
      .fn()
      .mockResolvedValue({ success: true, data: { queued: 1 } });
    const unwired = new ContactCreationWorkflow({
      ...built.services,
      duplicateDetectionService: undefined,
    });
    unwired.setDuplicateDetectionService({ checkContacts: lateCheck });

    await unwired.createContact({
      contact_data: { first_name: 'Ada', last_name: 'Lovelace' },
      skip_deduplication: true,
    });
    await flushImmediate();

    expect(lateCheck).toHaveBeenCalledWith(['new-contact-1'], {
      autoMerge: false,
    });
  });

  it('background_duplicate_check: false queues no scan', async () => {
    const result = await create(
      { first_name: 'Ada', last_name: 'Lovelace' },
      { background_duplicate_check: false }
    );
    await flushImmediate();

    expect(result.success).toBe(true);
    expect(built.checkContacts).not.toHaveBeenCalled();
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
