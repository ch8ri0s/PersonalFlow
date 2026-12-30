// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-1305 — a run started in update mode lets a changed phone match by
 * email, and re-indexes the contacts it updates; a run started without it
 * (skip, the default) keeps the evidence gate as is.
 */
import { describe, it, expect, vi } from 'vitest';
import { BulkImportDuplication } from '../../../../../../src/services/kg/workflows/helpers/BulkImportDuplication';
import { UnifiedDedupMatcher } from '../../../../../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import { BlockingKeyService } from '../../../../../../src/services/kg/workflows/deduplication/blocking/BlockingKeyService';
import type { Entity } from '../../../../../../src/services/kg/EntityService.types';

const alan = {
  id: 'c-alan',
  type: 'Contact',
  name: 'Alan Turing',
  properties: {
    first_name: 'Alan',
    last_name: 'Turing',
    email: 'alan@bletchley.example',
    phone: '+44 20 7946 0001',
  },
  confidence: 1,
  is_current: 1,
  deleted_at: null,
} as Entity;

const changedPhone = {
  entity_type: 'Contact' as const,
  data: {
    first_name: 'Alan',
    last_name: 'Turing',
    email: 'alan@bletchley.example',
    phone: '+44 20 7946 9999',
  },
};
const phoneOnly = {
  entity_type: 'Contact' as const,
  data: { first_name: 'Alan', last_name: 'Turing', phone: '+44 20 7946 9999' },
};

function wired() {
  const helper = new BulkImportDuplication({ findDuplicates: vi.fn() });
  helper.setContactMatching({
    unifiedMatcher: new UnifiedDedupMatcher(),
    blockingKeys: new BlockingKeyService({ repo: {} as never }),
    loadContacts: async () => [alan],
  });
  return helper;
}

describe('BulkImportDuplication.startRun update mode (DW-1305)', () => {
  it('update mode matches the changed phone by email; the default does not', async () => {
    const helper = wired();
    await expect(
      helper.startRun().findDuplicate(changedPhone)
    ).resolves.toEqual({ success: true, data: null });
    await expect(
      helper.startRun({ update: false }).findDuplicate(changedPhone)
    ).resolves.toEqual({ success: true, data: null });
    await expect(
      helper.startRun({ update: true }).findDuplicate(changedPhone)
    ).resolves.toEqual({ success: true, data: alan });
  });

  it('rememberUpdated indexes the contact as the row leaves it, and undoes', async () => {
    const run = wired().startRun({ update: true });
    await expect(run.findDuplicate(phoneOnly)).resolves.toEqual({
      success: true,
      data: null,
    });
    const undo = run.rememberUpdated(alan, changedPhone);
    const found = await run.findDuplicate(phoneOnly);
    expect(found.data?.id).toBe('c-alan');
    expect(found.data?.properties?.phone).toBe('+44 20 7946 9999');
    undo();
    await expect(run.findDuplicate(phoneOnly)).resolves.toEqual({
      success: true,
      data: null,
    });
  });

  it('without the matcher wired, rememberUpdated is a no-op with a no-op undo', () => {
    const run = new BulkImportDuplication({ findDuplicates: vi.fn() }).startRun(
      { update: true }
    );
    const undo = run.rememberUpdated(alan, changedPhone);
    expect(undo).toBeTypeOf('function');
    expect(undo()).toBeUndefined();
  });
});
