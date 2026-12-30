// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 95.7 — the toast an approved suggestion shows, and the shared wording
 * of an already-recorded person relation it (and the 95.2 dialog) reports.
 */
import { describe, it, expect, vi } from 'vitest';
import { showApprovalToast } from '../../../../src/renderer/src/hooks/ai/approvalToast';
import {
  describeDuplicateRelation,
  readDuplicateRelation,
} from '../../../../src/renderer/src/utils/duplicateRelation';

/** Echoes the key and its options, so assertions read the composition. */
const t = (key: string, options?: Record<string, unknown>) =>
  options ? `${key}${JSON.stringify(options)}` : key;
const ts = (key: string) => `suggestions.${key}`;

const STORED = {
  fromEntityId: 'ben',
  fromName: 'Ben Ortiz',
  toEntityId: 'ana',
  toName: 'Ana Ruiz',
  relationType: 'manages',
  isEnded: false,
};

function toaster() {
  return { success: vi.fn(), info: vi.fn() };
}

describe('showApprovalToast', () => {
  it('says nothing was added when the accepted fact was already recorded', () => {
    const toast = toaster();
    showApprovalToast(
      toast,
      { t, ts },
      {
        suggestion: { suggestionType: 'new_relation' },
        duplicate: STORED,
      }
    );
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith(
      'suggestions.relation.acceptedDuplicate',
      { description: describeDuplicateRelation(t, STORED as never) }
    );
  });

  it('says the relationship was added for an accepted relation proposal', () => {
    const toast = toaster();
    showApprovalToast(
      toast,
      { t, ts },
      {
        suggestion: { suggestionType: 'new_relation' },
      }
    );
    expect(toast.success).toHaveBeenCalledWith(
      'suggestions.relation.acceptSuccess',
      { description: 'suggestions.relation.acceptDescription' }
    );
  });

  it('keeps the generic toast for every other kind', () => {
    const toast = toaster();
    showApprovalToast(
      toast,
      { t, ts },
      {
        suggestion: { suggestionType: 'contact' },
        duplicate: { fromEntityId: 'ben' },
      }
    );
    expect(toast.info).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('suggestions.approveSuccess', {
      description: 'suggestions.approveDescription',
    });
  });
});

describe('readDuplicateRelation', () => {
  it('reads a complete refusal, names may be null', () => {
    expect(readDuplicateRelation(STORED)).toEqual(STORED);
    expect(
      readDuplicateRelation({ ...STORED, fromName: null, toName: null })
    ).not.toBeNull();
  });

  it.each([
    ['null', null],
    ['an array', [STORED]],
    ['a non-person type', { ...STORED, relationType: 'works_at' }],
    ['a missing end flag', { ...STORED, isEnded: undefined }],
    ['a numeric name', { ...STORED, toName: 3 }],
    ['a missing id', { ...STORED, fromEntityId: undefined }],
  ])('is null for %s', (_label, raw) => {
    expect(readDuplicateRelation(raw)).toBeNull();
  });
});

describe('describeDuplicateRelation', () => {
  it('names both people and the relation read from the first', () => {
    expect(describeDuplicateRelation(t, STORED as never)).toBe(
      `contacts.relationships.duplicate${JSON.stringify({
        from: 'Ben Ortiz',
        relation: 'relationTypes.manages.from',
        to: 'Ana Ruiz',
      })}`
    );
  });

  it('uses the unnamed fallback and adds the Past guidance for an ended one', () => {
    const sentence = describeDuplicateRelation(t, {
      ...STORED,
      fromName: null,
      isEnded: true,
    } as never);
    expect(sentence).toContain('"from":"contacts.relationships.unnamed"');
    expect(sentence.endsWith(' contacts.relationships.duplicateEnded')).toBe(
      true
    );
  });
});
