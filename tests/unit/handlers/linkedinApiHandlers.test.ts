/**
 * Unit tests for LinkedIn API Handler functions
 * Covers: handleNameLookup (all matches), handleContactUpdate (payload contract),
 * and handleBatchImport (parallel chunked processing).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  handleNameLookup,
  handleContactUpdate,
  handleBatchImport,
  handleContactImport,
} from '../../../src/plugins/linkedin/server/linkedinApiHandlers';

// ─── helpers ────────────────────────────────────────────────────────────────

function makeContact(overrides: Record<string, unknown> = {}) {
  return {
    first_name: 'John',
    last_name: 'Doe',
    ...overrides,
  };
}

// ─── handleNameLookup ────────────────────────────────────────────────────────

describe('handleNameLookup', () => {
  it('returns 400 when first_name is missing', async () => {
    const searchByName = vi.fn();
    const res = await handleNameLookup('', 'Doe', searchByName);
    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(searchByName).not.toHaveBeenCalled();
  });

  it('returns 400 when last_name is missing', async () => {
    const searchByName = vi.fn();
    const res = await handleNameLookup('John', '', searchByName);
    expect(res.status).toBe(400);
    expect(searchByName).not.toHaveBeenCalled();
  });

  it('returns found:false with total:0 and empty matches when no results', async () => {
    const searchByName = vi.fn().mockResolvedValue([]);
    const res = await handleNameLookup('John', 'Doe', searchByName);
    expect(res.status).toBe(200);
    expect(res.body.found).toBe(false);
    expect(res.body.total).toBe(0);
    expect(res.body.matches).toEqual([]);
  });

  it('returns ALL matches when multiple contacts share the same name', async () => {
    const rawResults = [
      {
        id: 'c1',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          job_title: 'Engineer',
          company: 'Acme',
          linkedin_url: 'https://linkedin.com/in/john1',
        },
      },
      {
        id: 'c2',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          job_title: 'Designer',
          company: 'Beta',
          linkedin_url: 'https://linkedin.com/in/john2',
        },
      },
    ];

    const searchByName = vi.fn().mockResolvedValue(rawResults);
    const res = await handleNameLookup('John', 'Doe', searchByName);

    expect(res.status).toBe(200);
    expect(res.body.found).toBe(true);
    expect(res.body.total).toBe(2);
    expect(res.body.matches).toHaveLength(2);
    expect(res.body.matches[0].id).toBe('c1');
    expect(res.body.matches[1].id).toBe('c2');
  });

  it('exposes contact (backward-compat alias) pointing to first match', async () => {
    const rawResults = [
      {
        id: 'c1',
        properties: { first_name: 'John', last_name: 'Doe' },
      },
      {
        id: 'c2',
        properties: { first_name: 'John', last_name: 'Doe' },
      },
    ];

    const searchByName = vi.fn().mockResolvedValue(rawResults);
    const res = await handleNameLookup('John', 'Doe', searchByName);

    expect(res.body.contact).toBeDefined();
    expect(res.body.contact.id).toBe('c1');
  });

  it('maps all expected fields from contact properties', async () => {
    const raw = {
      id: 'c1',
      properties: {
        first_name: 'Jane',
        last_name: 'Smith',
        job_title: 'CTO',
        company: 'TechCorp',
        linkedin_url: 'https://linkedin.com/in/janesmith',
      },
    };

    const searchByName = vi.fn().mockResolvedValue([raw]);
    const res = await handleNameLookup('Jane', 'Smith', searchByName);

    const match = res.body.matches[0];
    expect(match.id).toBe('c1');
    expect(match.first_name).toBe('Jane');
    expect(match.last_name).toBe('Smith');
    expect(match.job_title).toBe('CTO');
    expect(match.company).toBe('TechCorp');
    expect(match.linkedin_url).toBe('https://linkedin.com/in/janesmith');
  });

  it('returns 500 when searchByName throws', async () => {
    const searchByName = vi.fn().mockRejectedValue(new Error('DB error'));
    const res = await handleNameLookup('John', 'Doe', searchByName);
    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
  });
});

// ─── handleContactUpdate — payload contract ──────────────────────────────────

describe('handleContactUpdate — service payload contract', () => {
  const contactId = 'contact-abc';

  it('passes scalar fields in contact_data with emails/phones set to undefined', async () => {
    const updateContact = vi.fn().mockResolvedValue({
      success: true,
      data: { contact: { id: contactId } },
    });

    const body = {
      first_name: 'Alice',
      last_name: 'Example',
      emails: ['alice@example.com'],
      phones: ['+15550001111'],
      job_title: 'PM',
    };

    await handleContactUpdate(contactId, body, updateContact);

    expect(updateContact).toHaveBeenCalledOnce();
    const [calledId, options] = updateContact.mock.calls[0];

    expect(calledId).toBe(contactId);

    // emails and phones must NOT appear in contact_data (would overwrite contact methods)
    expect(options.contact_data.emails).toBeUndefined();
    expect(options.contact_data.phones).toBeUndefined();

    // scalar fields must still pass through
    expect(options.contact_data.first_name).toBe('Alice');
    expect(options.contact_data.job_title).toBe('PM');
  });

  it('passes normalized emails via add_emails, not via contact_data', async () => {
    const updateContact = vi.fn().mockResolvedValue({
      success: true,
      data: { contact: { id: contactId } },
    });

    const body = {
      first_name: 'Alice',
      last_name: 'Example',
      emails: ['alice@example.com'],
    };

    await handleContactUpdate(contactId, body, updateContact);

    const [, options] = updateContact.mock.calls[0];

    expect(options.add_emails).toEqual([
      { address: 'alice@example.com', is_primary: false },
    ]);
    expect(options.contact_data.emails).toBeUndefined();
  });

  it('passes normalized phones via add_phones, not via contact_data', async () => {
    const updateContact = vi.fn().mockResolvedValue({
      success: true,
      data: { contact: { id: contactId } },
    });

    const body = {
      first_name: 'Alice',
      last_name: 'Example',
      phones: ['+15550001111'],
    };

    await handleContactUpdate(contactId, body, updateContact);

    const [, options] = updateContact.mock.calls[0];

    expect(options.add_phones).toEqual([
      { number: '+15550001111', is_primary: false },
    ]);
    expect(options.contact_data.phones).toBeUndefined();
  });

  it('passes add_emails as undefined when no emails provided', async () => {
    const updateContact = vi.fn().mockResolvedValue({
      success: true,
      data: { contact: { id: contactId } },
    });

    const body = { first_name: 'Alice', last_name: 'Example' };

    await handleContactUpdate(contactId, body, updateContact);

    const [, options] = updateContact.mock.calls[0];
    expect(options.add_emails).toBeUndefined();
    expect(options.add_phones).toBeUndefined();
  });

  it('returns 400 on invalid body', async () => {
    const updateContact = vi.fn();
    const res = await handleContactUpdate(
      contactId,
      { first_name: '' },
      updateContact
    );
    expect(res.status).toBe(400);
    expect(updateContact).not.toHaveBeenCalled();
  });

  it('returns 200 with updated:true on success', async () => {
    const updateContact = vi.fn().mockResolvedValue({
      success: true,
      data: { contact: { id: contactId } },
    });

    const res = await handleContactUpdate(
      contactId,
      { first_name: 'Alice', last_name: 'Example' },
      updateContact
    );

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.updated).toBe(true);
  });

  it('returns 500 when service returns failure', async () => {
    const updateContact = vi
      .fn()
      .mockResolvedValue({ success: false, error: 'DB write failed' });

    const res = await handleContactUpdate(
      contactId,
      { first_name: 'Alice', last_name: 'Example' },
      updateContact
    );

    expect(res.status).toBe(500);
    expect(res.body.error).toBe('DB write failed');
  });
});

// ─── handleBatchImport — parallel chunks ─────────────────────────────────────

describe('handleBatchImport', () => {
  const noop = vi.fn(); // searchByLinkedinUrl stub — resolves undefined (no match) by default
  const updateContact = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 400 when contacts array is empty', async () => {
    const createContact = vi.fn();
    const res = await handleBatchImport(
      { contacts: [] },
      createContact,
      noop,
      updateContact
    );
    expect(res.status).toBe(400);
    expect(createContact).not.toHaveBeenCalled();
  });

  it('processes all contacts and returns correct counts', async () => {
    const contacts = [
      makeContact({ first_name: 'A', last_name: '1' }),
      makeContact({ first_name: 'B', last_name: '2' }),
      makeContact({ first_name: 'C', last_name: '3' }),
    ];

    const createContact = vi.fn().mockResolvedValue({
      success: true,
      data: { was_merged: false, duplicates_found: [], contact: { id: 'x' } },
    });

    const res = await handleBatchImport(
      { contacts, duplicate_handling: 'skip' },
      createContact,
      noop,
      updateContact
    );

    expect(res.status).toBe(200);
    expect(res.body.data.imported).toBe(3);
    expect(res.body.data.skipped).toBe(0);
    expect(createContact).toHaveBeenCalledTimes(3);
  });

  it('processes more than 5 contacts (spanning multiple chunks)', async () => {
    const contacts = Array.from({ length: 7 }, (_, i) =>
      makeContact({ first_name: `F${i}`, last_name: `L${i}` })
    );

    const createContact = vi.fn().mockResolvedValue({
      success: true,
      data: { was_merged: false, duplicates_found: [], contact: { id: 'x' } },
    });

    const res = await handleBatchImport(
      { contacts, duplicate_handling: 'skip' },
      createContact,
      noop,
      updateContact
    );

    expect(res.status).toBe(200);
    expect(res.body.data.imported).toBe(7);
    expect(createContact).toHaveBeenCalledTimes(7);
  });

  // Regression test for arch-review UU-2: a row must be labeled
  // skipped_duplicate ONLY when the lookup-first routing found a match
  // BEFORE persisting — never for a row createContact actually persisted.
  it('marks contact as skipped_duplicate ONLY via lookup-first match (never a persisted row)', async () => {
    const contacts = [
      makeContact({ linkedin_url: 'https://www.linkedin.com/in/johndoe' }),
    ];

    const createContact = vi.fn();
    const searchByLinkedinUrl = vi.fn().mockResolvedValue({ id: 'dup-1' });

    const res = await handleBatchImport(
      { contacts, duplicate_handling: 'skip' },
      createContact,
      searchByLinkedinUrl,
      updateContact
    );

    // Nothing was persisted: createContact must NEVER be called for a
    // lookup-first skip.
    expect(createContact).not.toHaveBeenCalled();
    expect(updateContact).not.toHaveBeenCalled();
    expect(res.body.data.skipped).toBe(1);
    expect(res.body.data.imported).toBe(0);
    expect(res.body.data.results[0].status).toBe('skipped_duplicate');
    expect(res.body.data.duplicates).toHaveLength(1);
  });

  it('marks contact as merged when was_merged=true', async () => {
    const contacts = [makeContact()];

    const createContact = vi.fn().mockResolvedValue({
      success: true,
      data: { was_merged: true, contact: { id: 'merged-id' } },
    });

    const res = await handleBatchImport(
      { contacts, duplicate_handling: 'skip' },
      createContact,
      noop,
      updateContact
    );

    expect(res.body.data.imported).toBe(1);
    expect(res.body.data.results[0].status).toBe('merged');
    expect(res.body.data.results[0].id).toBe('merged-id');
  });

  it('counts failed createContact calls as skipped', async () => {
    const contacts = [makeContact()];

    const createContact = vi
      .fn()
      .mockResolvedValue({ success: false, error: 'DB error' });

    const res = await handleBatchImport(
      { contacts, duplicate_handling: 'skip' },
      createContact,
      noop,
      updateContact
    );

    expect(res.body.data.skipped).toBe(1);
    expect(res.body.data.results[0].status).toBe('error');
  });

  it('counts thrown createContact errors as skipped (via Promise.allSettled)', async () => {
    const contacts = [makeContact()];

    const createContact = vi.fn().mockRejectedValue(new Error('network'));

    const res = await handleBatchImport(
      { contacts, duplicate_handling: 'skip' },
      createContact,
      noop,
      updateContact
    );

    expect(res.status).toBe(200);
    expect(res.body.data.skipped).toBe(1);
    expect(res.body.data.results[0].status).toBe('error');
  });
});

// ─── handleContactImport — smoke test ────────────────────────────────────────

describe('handleContactImport', () => {
  it('returns 400 for invalid payload', async () => {
    const createContact = vi.fn();
    const res = await handleContactImport({}, createContact, vi.fn(), vi.fn());
    expect(res.status).toBe(400);
    expect(createContact).not.toHaveBeenCalled();
  });

  it('returns 200 and creates on create_anyway', async () => {
    const createContact = vi.fn().mockResolvedValue({
      success: true,
      data: {
        contact: { id: 'c1' },
        was_merged: false,
        duplicates_found: [],
      },
    });

    const res = await handleContactImport(
      {
        contact_data: { first_name: 'Alice', last_name: 'Example' },
        duplicate_handling: 'create_anyway',
      },
      createContact,
      vi.fn(),
      vi.fn()
    );

    // create_anyway genuinely creates (skips the lookup + dedup).
    expect(createContact).toHaveBeenCalledWith(
      expect.objectContaining({ skip_deduplication: true })
    );
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.is_new).toBe(true);
  });

  // Story 50.3: `check` is a probe — the handler must request check_only so
  // the workflow short-circuits and persists nothing (AC3), even with no match.
  it('check + no match short-circuits via check_only (persists nothing)', async () => {
    // The workflow's check_only path returns success but NO contact.
    const createContact = vi.fn().mockResolvedValue({
      success: true,
      data: {
        contact: null,
        was_merged: false,
        duplicates_found: [],
        requires_confirmation: true,
      },
    });
    const searchByLinkedinUrl = vi.fn().mockResolvedValue(null); // no URL match

    const res = await handleContactImport(
      {
        contact_data: {
          first_name: 'Alice',
          last_name: 'Example',
          linkedin_url: 'https://www.linkedin.com/in/alice',
        },
        duplicate_handling: 'check',
      },
      createContact,
      searchByLinkedinUrl,
      vi.fn()
    );

    // The handler must pass check_only so the workflow can short-circuit.
    expect(createContact).toHaveBeenCalledWith(
      expect.objectContaining({ check_only: true })
    );
    expect(res.status).toBe(200);
    // Nothing was created — the check is a probe, not an import.
    expect(res.body.data.is_new).toBe(false);
    expect(res.body.data.was_updated).toBe(false);
  });
});
