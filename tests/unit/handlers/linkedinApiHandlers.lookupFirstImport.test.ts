/**
 * Story 50.3: Lookup-First Import — URL Match Means Update
 *
 * Covers AC1-AC10: `handleContactImport` / `handleBatchImport` must decide
 * create vs. update vs. skip BEFORE persisting, by looking up the contact
 * via the normalized LinkedIn URL first (arch review UU-2 — the "duplicate
 * factory" bug: the pre-50.3 handlers always called `createContact` and the
 * batch classifier lied about `skipped_duplicate` for already-persisted
 * rows).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  handleContactImport,
  handleBatchImport,
} from '../../../src/plugins/linkedin/server/linkedinApiHandlers';

function makeContactData(overrides: Record<string, unknown> = {}) {
  return {
    first_name: 'Jane',
    last_name: 'Doe',
    ...overrides,
  };
}

function makeMatch(overrides: Record<string, unknown> = {}) {
  return {
    id: 'existing-contact-id',
    type: 'Contact',
    properties: { first_name: 'Jane', last_name: 'Doe' },
    ...overrides,
  };
}

describe('handleContactImport — lookup-first routing (Story 50.3)', () => {
  let createContact: ReturnType<typeof vi.fn>;
  let searchByLinkedinUrl: ReturnType<typeof vi.fn>;
  let updateContact: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    createContact = vi.fn();
    searchByLinkedinUrl = vi.fn();
    updateContact = vi.fn();
  });

  // ── AC1 / AC7 / AC9: URL match + update_existing routes to update ────────
  it('routes a URL match with update_existing to updateContact, not createContact', async () => {
    const match = makeMatch();
    searchByLinkedinUrl.mockResolvedValue(match);
    updateContact.mockResolvedValue({
      success: true,
      data: {
        contact: { ...match.properties, id: match.id, job_title: 'CTO' },
      },
    });

    const body = {
      contact_data: makeContactData({
        linkedin_url: 'https://www.linkedin.com/in/janedoe',
        job_title: 'CTO',
      }),
      duplicate_handling: 'update_existing',
    };

    const res = await handleContactImport(
      body,
      createContact,
      searchByLinkedinUrl,
      updateContact
    );

    expect(searchByLinkedinUrl).toHaveBeenCalledWith(
      'https://www.linkedin.com/in/janedoe'
    );
    expect(updateContact).toHaveBeenCalledOnce();
    expect(updateContact.mock.calls[0][0]).toBe(match.id);
    expect(createContact).not.toHaveBeenCalled();

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.was_updated).toBe(true);
    expect(res.body.data.is_new).toBe(false);
    expect(res.body.data.was_merged).toBe(false);
  });

  // ── AC2: URL match + skip persists nothing ────────────────────────────────
  it('routes a URL match with skip to persisting nothing', async () => {
    const match = makeMatch();
    searchByLinkedinUrl.mockResolvedValue(match);

    const body = {
      contact_data: makeContactData({
        linkedin_url: 'https://www.linkedin.com/in/janedoe',
      }),
      duplicate_handling: 'skip',
    };

    const res = await handleContactImport(
      body,
      createContact,
      searchByLinkedinUrl,
      updateContact
    );

    expect(createContact).not.toHaveBeenCalled();
    expect(updateContact).not.toHaveBeenCalled();

    expect(res.status).toBe(200);
    expect(res.body.data.skipped).toBe(true);
    expect(res.body.data.was_updated).toBe(false);
    expect(res.body.data.is_new).toBe(false);
  });

  // ── AC3: URL match + check short-circuits, creates/updates nothing ───────
  it('routes a URL match with check to a duplicate report, persisting nothing', async () => {
    const match = makeMatch();
    searchByLinkedinUrl.mockResolvedValue(match);

    const body = {
      contact_data: makeContactData({
        linkedin_url: 'https://www.linkedin.com/in/janedoe',
      }),
      duplicate_handling: 'check',
    };

    const res = await handleContactImport(
      body,
      createContact,
      searchByLinkedinUrl,
      updateContact
    );

    expect(createContact).not.toHaveBeenCalled();
    expect(updateContact).not.toHaveBeenCalled();

    expect(res.status).toBe(200);
    expect(res.body.data.is_new).toBe(false);
    expect(res.body.data.was_updated).toBe(false);
    expect(res.body.data.duplicates_found).toEqual([match]);
  });

  // ── AC6: create_anyway bypasses the lookup entirely ───────────────────────
  it('create_anyway bypasses the URL lookup and forces a new row', async () => {
    createContact.mockResolvedValue({
      success: true,
      data: {
        contact: { id: 'brand-new-id' },
        was_merged: false,
        duplicates_found: [],
      },
    });

    const body = {
      contact_data: makeContactData({
        linkedin_url: 'https://www.linkedin.com/in/janedoe',
      }),
      duplicate_handling: 'create_anyway',
    };

    const res = await handleContactImport(
      body,
      createContact,
      searchByLinkedinUrl,
      updateContact
    );

    expect(createContact).toHaveBeenCalledOnce();
    expect(createContact.mock.calls[0][0]).toEqual(
      expect.objectContaining({ skip_deduplication: true })
    );
    expect(updateContact).not.toHaveBeenCalled();

    expect(res.status).toBe(200);
    expect(res.body.data.is_new).toBe(true);
  });

  // ── AC5: no usable URL falls through to createContact, never updateContact ─
  it('falls through to createContact when no linkedin_url is present', async () => {
    createContact.mockResolvedValue({
      success: true,
      data: {
        contact: { id: 'no-url-id' },
        was_merged: false,
        duplicates_found: [],
      },
    });

    const body = {
      contact_data: makeContactData(),
      duplicate_handling: 'skip',
    };

    const res = await handleContactImport(
      body,
      createContact,
      searchByLinkedinUrl,
      updateContact
    );

    expect(searchByLinkedinUrl).not.toHaveBeenCalled();
    expect(createContact).toHaveBeenCalledOnce();
    expect(updateContact).not.toHaveBeenCalled();
    expect(res.status).toBe(200);
    expect(res.body.data.is_new).toBe(true);
  });

  // ── AC5: a non-profile URL (searchByLinkedinUrl resolves null) also falls
  //         through to createContact ────────────────────────────────────────
  it('falls through to createContact when searchByLinkedinUrl finds no match', async () => {
    searchByLinkedinUrl.mockResolvedValue(null);
    createContact.mockResolvedValue({
      success: true,
      data: {
        contact: { id: 'no-match-id' },
        was_merged: false,
        duplicates_found: [],
      },
    });

    const body = {
      contact_data: makeContactData({
        linkedin_url: 'https://www.linkedin.com/in/nobody',
      }),
      duplicate_handling: 'skip',
    };

    const res = await handleContactImport(
      body,
      createContact,
      searchByLinkedinUrl,
      updateContact
    );

    expect(searchByLinkedinUrl).toHaveBeenCalledOnce();
    expect(createContact).toHaveBeenCalledOnce();
    expect(updateContact).not.toHaveBeenCalled();
    expect(res.status).toBe(200);
    expect(res.body.data.is_new).toBe(true);
  });

  // ── AC4: double-capture is idempotent — second call routes to update, not
  //         a second create; formatting-variant URLs collapse to one match ──
  it('double capture: first creates, second (formatting-variant URL) routes to update', async () => {
    createContact.mockResolvedValue({
      success: true,
      data: {
        contact: { id: 'contact-1' },
        was_merged: false,
        duplicates_found: [],
      },
    });

    const firstBody = {
      contact_data: makeContactData({
        linkedin_url: 'https://www.linkedin.com/in/Jane-Doe/?utm=x',
      }),
      duplicate_handling: 'skip',
    };

    // First capture: no existing match yet.
    searchByLinkedinUrl.mockResolvedValueOnce(null);
    const firstRes = await handleContactImport(
      firstBody,
      createContact,
      searchByLinkedinUrl,
      updateContact
    );
    expect(firstRes.body.data.is_new).toBe(true);
    expect(createContact).toHaveBeenCalledTimes(1);

    // Second capture of a formatting-variant of the same profile URL: the
    // mocked searchByLinkedinUrl now reports a match (proving the caller —
    // src/plugins/linkedin/index.ts — is responsible for normalizing before
    // calling this handler's raw contract; the handler itself must pass the
    // raw captured URL straight through to the lookup function).
    const secondBody = {
      contact_data: makeContactData({
        linkedin_url: 'https://linkedin.com/in/jane-doe',
      }),
      duplicate_handling: 'update_existing',
    };
    const match = makeMatch({ id: 'contact-1' });
    searchByLinkedinUrl.mockResolvedValueOnce(match);
    updateContact.mockResolvedValue({
      success: true,
      data: { contact: { id: 'contact-1' } },
    });

    const secondRes = await handleContactImport(
      secondBody,
      createContact,
      searchByLinkedinUrl,
      updateContact
    );

    // The raw captured URL is passed straight through to searchByLinkedinUrl —
    // normalization is that function's responsibility (Story 50.1/50.2/AC10).
    expect(searchByLinkedinUrl).toHaveBeenLastCalledWith(
      'https://linkedin.com/in/jane-doe'
    );
    expect(updateContact).toHaveBeenCalledOnce();
    expect(updateContact.mock.calls[0][0]).toBe('contact-1');
    // NOT a second create.
    expect(createContact).toHaveBeenCalledTimes(1);
    expect(secondRes.body.data.was_updated).toBe(true);
  });

  // ── AC7 (never-delete guard): a blank capture field must not blank a
  //      stored value ───────────────────────────────────────────────────────
  it('never-delete guard: strips null/empty fields before updateContact', async () => {
    const match = makeMatch();
    searchByLinkedinUrl.mockResolvedValue(match);
    updateContact.mockResolvedValue({
      success: true,
      data: { contact: { id: match.id } },
    });

    // `company` is omitted entirely (the capture failed to read it — the
    // schema rejects an explicit `null` for an optional string field, so
    // "missing" is how a blank field is actually represented on the wire);
    // `notes` is sent as an empty string, another form of "blank".
    const body = {
      contact_data: makeContactData({
        linkedin_url: 'https://www.linkedin.com/in/janedoe',
        notes: '',
        job_title: 'Staff Engineer',
      }),
      duplicate_handling: 'update_existing',
    };

    await handleContactImport(
      body,
      createContact,
      searchByLinkedinUrl,
      updateContact
    );

    expect(updateContact).toHaveBeenCalledOnce();
    const [, options] = updateContact.mock.calls[0];
    expect(options.contact_data).not.toHaveProperty('company');
    expect(options.contact_data).not.toHaveProperty('notes');
    expect(options.contact_data.job_title).toBe('Staff Engineer');
  });
});

describe('handleBatchImport — lookup-first routing (Story 50.3)', () => {
  let createContact: ReturnType<typeof vi.fn>;
  let searchByLinkedinUrl: ReturnType<typeof vi.fn>;
  let updateContact: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    createContact = vi.fn();
    searchByLinkedinUrl = vi.fn();
    updateContact = vi.fn();
  });

  // ── AC2 / AC8: all-existing + skip ⇒ imported:0, skipped:N, nothing persisted
  it('all-existing batch + skip: imported:0, skipped:N, createContact never persists', async () => {
    const contacts = [
      {
        first_name: 'A',
        last_name: 'One',
        linkedin_url: 'https://linkedin.com/in/a-one',
      },
      {
        first_name: 'B',
        last_name: 'Two',
        linkedin_url: 'https://linkedin.com/in/b-two',
      },
      {
        first_name: 'C',
        last_name: 'Three',
        linkedin_url: 'https://linkedin.com/in/c-three',
      },
    ];
    searchByLinkedinUrl.mockResolvedValue(makeMatch());

    const res = await handleBatchImport(
      { contacts, duplicate_handling: 'skip' },
      createContact,
      searchByLinkedinUrl,
      updateContact
    );

    expect(createContact).not.toHaveBeenCalled();
    expect(updateContact).not.toHaveBeenCalled();
    expect(res.body.data.imported).toBe(0);
    expect(res.body.data.skipped).toBe(3);
    expect(
      res.body.data.results.every((r: any) => r.status === 'skipped_duplicate')
    ).toBe(true);

    // Regression for UU-2: no row that was actually persisted (id set) may
    // ever be labeled skipped_duplicate.
    for (const row of res.body.data.results) {
      if (row.status === 'skipped_duplicate') {
        expect(row.id).toBeUndefined();
      }
    }
  });

  // Regression: a created row must never be mislabeled skipped_duplicate.
  it('never labels a genuinely persisted (created) row as skipped_duplicate', async () => {
    const contacts = [{ first_name: 'New', last_name: 'Person' }]; // no URL → falls to create
    createContact.mockResolvedValue({
      success: true,
      data: {
        contact: { id: 'created-1' },
        was_merged: false,
        duplicates_found: [],
      },
    });

    const res = await handleBatchImport(
      { contacts, duplicate_handling: 'skip' },
      createContact,
      searchByLinkedinUrl,
      updateContact
    );

    expect(createContact).toHaveBeenCalledOnce();
    expect(res.body.data.imported).toBe(1);
    expect(res.body.data.results[0].status).toBe('created');
    expect(res.body.data.results[0].status).not.toBe('skipped_duplicate');
  });

  // ── AC9: batch rows support an 'updated' status, tallied under imported ──
  it('mixed batch: URL matches route to update, tallied under imported', async () => {
    const contacts = [
      {
        first_name: 'Existing',
        last_name: 'Person',
        linkedin_url: 'https://linkedin.com/in/existing',
      },
      { first_name: 'Brand', last_name: 'New' }, // no URL → create
    ];
    searchByLinkedinUrl.mockResolvedValueOnce(makeMatch({ id: 'existing-id' }));
    updateContact.mockResolvedValue({
      success: true,
      data: { contact: { id: 'existing-id' } },
    });
    createContact.mockResolvedValue({
      success: true,
      data: {
        contact: { id: 'new-id' },
        was_merged: false,
        duplicates_found: [],
      },
    });

    const res = await handleBatchImport(
      { contacts, duplicate_handling: 'update_existing' },
      createContact,
      searchByLinkedinUrl,
      updateContact
    );

    expect(res.body.data.imported).toBe(2);
    expect(res.body.data.skipped).toBe(0);
    const statuses = res.body.data.results.map((r: any) => r.status).sort();
    expect(statuses).toEqual(['created', 'updated']);
  });
});

// ── Story 50.5: reconcileCapture (5th, optional arg) ─────────────────────────
describe('handleContactImport — reconcileCapture routing (Story 50.5)', () => {
  let createContact: ReturnType<typeof vi.fn>;
  let searchByLinkedinUrl: ReturnType<typeof vi.fn>;
  let updateContact: ReturnType<typeof vi.fn>;
  let reconcileCapture: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    createContact = vi.fn();
    searchByLinkedinUrl = vi.fn();
    updateContact = vi.fn();
    reconcileCapture = vi.fn().mockResolvedValue({ success: true, data: {} });
  });

  it('calls reconcileCapture(match.id, contact_data) BEFORE updateContact, and strips engine-managed fields from the residual update', async () => {
    const match = makeMatch();
    searchByLinkedinUrl.mockResolvedValue(match);
    updateContact.mockResolvedValue({
      success: true,
      data: { contact: { id: match.id } },
    });

    const callOrder: string[] = [];
    reconcileCapture.mockImplementation(async () => {
      callOrder.push('reconcileCapture');
      return { success: true, data: {} };
    });
    updateContact.mockImplementation(async () => {
      callOrder.push('updateContact');
      return { success: true, data: { contact: { id: match.id } } };
    });

    const body = {
      contact_data: makeContactData({
        linkedin_url: 'https://www.linkedin.com/in/janedoe',
        company: 'Acme Corp',
        job_title: 'Staff Engineer',
        location: 'Paris, France',
        emails: ['jane@example.com'],
        phones: ['+1-555-0100'],
      }),
      duplicate_handling: 'update_existing',
    };

    const res = await handleContactImport(
      body,
      createContact,
      searchByLinkedinUrl,
      updateContact,
      reconcileCapture
    );

    expect(reconcileCapture).toHaveBeenCalledOnce();
    expect(reconcileCapture.mock.calls[0][0]).toBe(match.id);
    expect(reconcileCapture.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        company: 'Acme Corp',
        job_title: 'Staff Engineer',
      })
    );
    expect(callOrder).toEqual(['reconcileCapture', 'updateContact']);

    expect(updateContact).toHaveBeenCalledOnce();
    const [, options] = updateContact.mock.calls[0];
    expect(options.contact_data).not.toHaveProperty('company');
    expect(options.contact_data).not.toHaveProperty('job_title');
    expect(options.contact_data).not.toHaveProperty('location');
    expect(options.contact_data).not.toHaveProperty('headline');
    expect(options.add_emails).toEqual([
      { address: 'jane@example.com', is_primary: false },
    ]);
    expect(options.add_phones).toEqual([
      { number: '+1-555-0100', is_primary: false },
    ]);

    expect(res.status).toBe(200);
    expect(res.body.data.was_updated).toBe(true);
  });

  it('a reconcileCapture failure short-circuits to status:error without calling updateContact', async () => {
    const match = makeMatch();
    searchByLinkedinUrl.mockResolvedValue(match);
    reconcileCapture.mockResolvedValue({
      success: false,
      error: 'LINKEDIN_CAPTURE_RECONCILE_FAILED',
    });

    const body = {
      contact_data: makeContactData({
        linkedin_url: 'https://www.linkedin.com/in/janedoe',
        company: 'Acme Corp',
      }),
      duplicate_handling: 'update_existing',
    };

    const res = await handleContactImport(
      body,
      createContact,
      searchByLinkedinUrl,
      updateContact,
      reconcileCapture
    );

    expect(reconcileCapture).toHaveBeenCalledOnce();
    expect(updateContact).not.toHaveBeenCalled();
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
  });

  it('fallback: omitting reconcileCapture keeps the pre-50.5 blind update path working', async () => {
    const match = makeMatch();
    searchByLinkedinUrl.mockResolvedValue(match);
    updateContact.mockResolvedValue({
      success: true,
      data: { contact: { id: match.id, job_title: 'CTO' } },
    });

    const body = {
      contact_data: makeContactData({
        linkedin_url: 'https://www.linkedin.com/in/janedoe',
        job_title: 'CTO',
      }),
      duplicate_handling: 'update_existing',
    };

    // No 5th argument — legacy 4-arg call site.
    const res = await handleContactImport(
      body,
      createContact,
      searchByLinkedinUrl,
      updateContact
    );

    expect(reconcileCapture).not.toHaveBeenCalled();
    expect(updateContact).toHaveBeenCalledOnce();
    const [, options] = updateContact.mock.calls[0];
    expect(options.contact_data.job_title).toBe('CTO');
    expect(res.status).toBe(200);
    expect(res.body.data.was_updated).toBe(true);
  });
});
