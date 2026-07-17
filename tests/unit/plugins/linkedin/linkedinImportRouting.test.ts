// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for routeSingleCapture — the LinkedIn capture create/update/skip
 * routing (Story 50.3 lookup-first import).
 *
 * Regression focus: under `duplicate_handling: 'check'` (the extension
 * popup's default), a capture with NO duplicates must still CREATE the
 * contact. The workflow's `check_only` flag is a pure dry-run (it never
 * persists), so routing must follow a clean dry-run with a real create —
 * otherwise every fresh capture returns `{is_new:false, duplicates_found:[]}`
 * and the popup shows "Save failed".
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { routeSingleCapture } from '../../../../src/plugins/linkedin/server/linkedinImportRouting';

const CAPTURE = {
  first_name: 'Ada',
  last_name: 'Lovelace',
  linkedin_url: 'https://www.linkedin.com/in/ada-lovelace/',
};

function makeDeps(overrides: Record<string, unknown> = {}) {
  return {
    createContact: vi.fn(),
    searchByLinkedinUrl: vi.fn().mockResolvedValue(null),
    updateContact: vi.fn(),
    reconcileCapture: null,
    ...overrides,
  } as any;
}

describe('routeSingleCapture — duplicate_handling: check', () => {
  let deps: ReturnType<typeof makeDeps>;

  beforeEach(() => {
    deps = makeDeps();
  });

  it('creates the contact when the dry-run finds no duplicates (fresh capture)', async () => {
    deps.createContact
      // 1st call: check_only dry-run — nothing persisted, no duplicates
      .mockResolvedValueOnce({
        success: true,
        data: { contact: null, duplicates_found: [], was_merged: false },
      })
      // 2nd call: the real create
      .mockResolvedValueOnce({
        success: true,
        data: { contact: { id: 'c-1' }, duplicates_found: [] },
      });

    const outcome = await routeSingleCapture(CAPTURE, 'check', deps);

    expect(outcome.status).toBe('created');
    expect((outcome as any).contact).toEqual({ id: 'c-1' });
    expect(deps.createContact).toHaveBeenCalledTimes(2);
    // Dry-run first…
    expect(deps.createContact.mock.calls[0][0]).toMatchObject({
      check_only: true,
      auto_deduplicate: true,
    });
    // …then the real create, skipping the dedup that just ran clean.
    expect(deps.createContact.mock.calls[1][0]).toMatchObject({
      skip_deduplication: true,
      create_relations: true,
    });
    expect(deps.createContact.mock.calls[1][0].check_only).not.toBe(true);
  });

  it('short-circuits WITHOUT creating when the dry-run finds a non-URL duplicate', async () => {
    deps.createContact.mockResolvedValueOnce({
      success: true,
      data: { contact: null, duplicates_found: [{ id: 'dup-1' }] },
    });

    const outcome = await routeSingleCapture(CAPTURE, 'check', deps);

    expect(outcome.status).toBe('checked');
    expect((outcome as any).duplicates_found).toEqual([{ id: 'dup-1' }]);
    // No second (persisting) create call
    expect(deps.createContact).toHaveBeenCalledTimes(1);
  });

  it('short-circuits with the match when the URL lookup hits', async () => {
    deps.searchByLinkedinUrl.mockResolvedValue({ id: 'existing-1' });

    const outcome = await routeSingleCapture(CAPTURE, 'check', deps);

    expect(outcome.status).toBe('checked');
    expect((outcome as any).duplicates_found).toEqual([{ id: 'existing-1' }]);
    expect(deps.createContact).not.toHaveBeenCalled();
  });

  it('propagates a failed dry-run as an error without a second create', async () => {
    deps.createContact.mockResolvedValueOnce({
      success: false,
      error: 'boom',
    });

    const outcome = await routeSingleCapture(CAPTURE, 'check', deps);

    expect(outcome.status).toBe('error');
    expect(deps.createContact).toHaveBeenCalledTimes(1);
  });
});
