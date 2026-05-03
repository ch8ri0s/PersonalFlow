// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for AppleContactsContactMethodSync — focuses on the invalid-email
 * pre-filter that prevents macOS Address Book values like Exchange Legacy DNs
 * and bare display names from reaching EntityCreateService and producing
 * "Invalid email format" error-level log noise during welcome import.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  syncContactMethods,
  mapAppleLabelToType,
  type ContactMethodSyncDeps,
} from '../../../../../src/plugins/apple-contacts/services/AppleContactsContactMethodSync';
import type { AppleContact } from '../../../../../src/plugins/apple-contacts/types/AppleContactsSyncService.types';

function makeDeps() {
  const createEntity = vi.fn().mockResolvedValue({
    success: true,
    data: { id: 'new-email-id', type: 'Email', name: 'foo@bar.com' },
  });
  const createRelation = vi.fn().mockResolvedValue({ success: true });
  const relationExists = vi.fn().mockResolvedValue(false);
  const executeQuery = vi.fn().mockReturnValue([]);

  const deps: ContactMethodSyncDeps = {
    entityService: {
      createEntity,
    } as unknown as ContactMethodSyncDeps['entityService'],
    relationshipService: {
      createRelation,
      relationExists,
    } as unknown as ContactMethodSyncDeps['relationshipService'],
    executeQuery,
  };

  return { deps, createEntity, createRelation, relationExists, executeQuery };
}

function makeAppleContact(overrides: Partial<AppleContact> = {}): AppleContact {
  return {
    identifier: 'apple-id-1',
    givenName: 'Test',
    familyName: 'Person',
    emailAddresses: [],
    phoneNumbers: [],
    ...overrides,
  };
}

describe('mapAppleLabelToType', () => {
  it.each([
    ['_$!<Work>!$_', 'work'],
    ['_$!<Home>!$_', 'home'],
    ['_$!<Mobile>!$_', 'mobile'],
    ['_$!<Main>!$_', 'main'],
    ['_$!<Other>!$_', 'other'],
    ['Cell', 'mobile'],
    ['Random Label', 'other'],
  ])('maps %s to %s', (label, expected) => {
    expect(mapAppleLabelToType(label)).toBe(expected);
  });
});

describe('syncContactMethods — invalid email pre-filter', () => {
  let mocks: ReturnType<typeof makeDeps>;

  beforeEach(() => {
    mocks = makeDeps();
  });

  it('skips bare display names (no @) without calling createEntity', async () => {
    const contact = makeAppleContact({
      emailAddresses: [
        { label: '_$!<Other>!$_', value: 'olivier brique' },
        { label: '_$!<Other>!$_', value: 'diana furio' },
      ],
    });

    const result = await syncContactMethods(mocks.deps, 'contact-1', contact);

    expect(result.skippedInvalidEmails).toBe(2);
    expect(mocks.createEntity).not.toHaveBeenCalled();
  });

  it('skips Exchange Legacy DN values that lack proper SMTP shape', async () => {
    const contact = makeAppleContact({
      emailAddresses: [
        {
          label: '_$!<Work>!$_',
          value: '/o=NagraVision/ou=cheseaux/cn=recipients/cn=wellmann',
        },
        {
          label: '_$!<Work>!$_',
          value: 'EX:/o=NagraVision/ou=Cheseaux/cn=Recipients/cn=chaubert',
        },
        {
          label: '_$!<Work>!$_',
          value: 'zimmermann/ca/us/logitech@logitec',
        },
      ],
    });

    const result = await syncContactMethods(mocks.deps, 'contact-1', contact);

    expect(result.skippedInvalidEmails).toBe(3);
    expect(mocks.createEntity).not.toHaveBeenCalled();
  });

  it('passes valid SMTP emails through to createEntity while skipping invalid ones in the same contact', async () => {
    const contact = makeAppleContact({
      emailAddresses: [
        { label: '_$!<Work>!$_', value: 'olivier.brique@nagra.com' },
        { label: '_$!<Other>!$_', value: 'olivier brique' },
        { label: '_$!<Home>!$_', value: 'olivier@personal.example' },
      ],
    });

    const result = await syncContactMethods(mocks.deps, 'contact-1', contact);

    expect(result.skippedInvalidEmails).toBe(1);
    expect(mocks.createEntity).toHaveBeenCalledTimes(2);
    expect(mocks.createEntity).toHaveBeenCalledWith(
      'Email',
      expect.objectContaining({ address: 'olivier.brique@nagra.com' })
    );
    expect(mocks.createEntity).toHaveBeenCalledWith(
      'Email',
      expect.objectContaining({ address: 'olivier@personal.example' })
    );
  });

  it('returns zero counts for a contact with no emails or phones', async () => {
    const contact = makeAppleContact({
      emailAddresses: [],
      phoneNumbers: [],
    });

    const result = await syncContactMethods(mocks.deps, 'contact-1', contact);

    expect(result).toEqual({
      skippedInvalidEmails: 0,
      skippedInvalidPhones: 0,
    });
    expect(mocks.createEntity).not.toHaveBeenCalled();
  });

  it('does not double-count a value that is both invalid and a duplicate of another invalid value', async () => {
    const contact = makeAppleContact({
      emailAddresses: [
        { label: '_$!<Other>!$_', value: 'olivier brique' },
        { label: '_$!<Other>!$_', value: 'olivier brique' },
      ],
    });

    const result = await syncContactMethods(mocks.deps, 'contact-1', contact);

    // Both fail the SMTP check before reaching the dedup map, so each is
    // counted as an invalid skip. Dedup applies only to validated entries.
    expect(result.skippedInvalidEmails).toBe(2);
    expect(mocks.createEntity).not.toHaveBeenCalled();
  });
});
