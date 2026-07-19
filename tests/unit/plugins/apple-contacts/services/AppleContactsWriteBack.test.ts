// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for AppleContactsWriteBack (Story 53.7 Task 2 -- AC2: widen the
 * field map to emails/phones/postal addresses). Exercises the module's
 * exported functions directly (not through the AppleContactsSyncService
 * facade) so the new `contactHydration` port can be injected without
 * touching the facade's composition, which is out of this task's
 * file-ownership scope.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import type {
  HydratedEmail,
  HydratedPhone,
} from '../../../../../src/services/kg/contacts/ContactHydrationService';
import type { MacContactRecord } from '../../../../../src/plugins/apple-contacts/native/MacContactsBridge';

// Mock logger (write-back logs on every successful sync)
vi.mock('../../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock MacContactsBridge -- native-module-free per tests/CLAUDE.md.
const mockBridge = {
  getById: vi.fn(),
  update: vi.fn(),
};
vi.mock(
  '../../../../../src/plugins/apple-contacts/native/MacContactsBridge',
  () => ({
    MacContactsBridge: { getInstance: () => mockBridge },
  })
);

// Import AFTER the mocks above so the module under test picks them up.
import {
  computeContactMethodsDiff,
  mapKgTypeToAppleLabel,
  syncContactToApple,
  type WriteBackDeps,
} from '../../../../../src/plugins/apple-contacts/services/AppleContactsWriteBack';

function hydratedEmail(overrides: Partial<HydratedEmail> = {}): HydratedEmail {
  return {
    id: 'email-1',
    address: 'a@example.com',
    is_primary: false,
    type: 'work',
    ...overrides,
  };
}

function hydratedPhone(overrides: Partial<HydratedPhone> = {}): HydratedPhone {
  return {
    id: 'phone-1',
    number: '+15551234567',
    is_primary: false,
    type: 'mobile',
    ...overrides,
  };
}

function appleContact(
  methods: NonNullable<MacContactRecord['methods']> = []
): MacContactRecord {
  return { id: 'APPLE-1', methods };
}

describe('mapKgTypeToAppleLabel', () => {
  it.each(['work', 'home', 'mobile', 'main'])(
    'passes known label %s through unchanged',
    (type) => {
      expect(mapKgTypeToAppleLabel(type)).toBe(type);
    }
  );

  it('defaults an unrecognized KG type to "other"', () => {
    expect(mapKgTypeToAppleLabel('assistant')).toBe('other');
  });

  it('defaults undefined to "other"', () => {
    expect(mapKgTypeToAppleLabel(undefined)).toBe('other');
  });
});

describe('computeContactMethodsDiff', () => {
  it('never touches emails/phones when hydration is not wired (null)', () => {
    const apple = appleContact([
      { method_type: 'email', subtype: 'work', value: 'old@example.com' },
    ]);

    const { changedFields, syncedFieldNames } = computeContactMethodsDiff(
      apple,
      null
    );

    expect(changedFields).toEqual({});
    expect(syncedFieldNames).toEqual([]);
  });

  it('adds a brand-new KG email with a KG-derived label', () => {
    const apple = appleContact([]);

    const { changedFields, syncedFieldNames } = computeContactMethodsDiff(
      apple,
      {
        emails: [hydratedEmail({ address: 'new@example.com', type: 'home' })],
        phones: [],
      }
    );

    expect(changedFields.emails).toEqual([
      { label: 'home', value: 'new@example.com' },
    ]);
    expect(syncedFieldNames).toContain('emails');
  });

  it('preserves an existing Apple entry custom label untouched when values match (no-op)', () => {
    const apple = appleContact([
      { method_type: 'email', subtype: 'Assistant', value: 'a@example.com' },
    ]);

    const { changedFields, syncedFieldNames } = computeContactMethodsDiff(
      apple,
      {
        emails: [hydratedEmail({ address: 'a@example.com', type: 'work' })],
        phones: [],
      }
    );

    // Value set unchanged -> not included in the write payload at all.
    expect(changedFields.emails).toBeUndefined();
    expect(syncedFieldNames).not.toContain('emails');
  });

  it('preserves a custom Apple label when adding a second, brand-new KG email', () => {
    const apple = appleContact([
      { method_type: 'email', subtype: 'Assistant', value: 'a@example.com' },
    ]);

    const { changedFields } = computeContactMethodsDiff(apple, {
      emails: [
        hydratedEmail({ address: 'a@example.com', type: 'work' }),
        hydratedEmail({ address: 'b@example.com', type: 'home' }),
      ],
      phones: [],
    });

    expect(changedFields.emails).toEqual(
      expect.arrayContaining([
        { label: 'Assistant', value: 'a@example.com' }, // preserved, not coerced to 'work'
        { label: 'home', value: 'b@example.com' },
      ])
    );
    expect(changedFields.emails).toHaveLength(2);
  });

  it('matches emails case-insensitively / trims whitespace for label preservation', () => {
    const apple = appleContact([
      { method_type: 'email', subtype: 'Custom', value: 'A@Example.com' },
    ]);

    const { changedFields } = computeContactMethodsDiff(apple, {
      emails: [hydratedEmail({ address: ' a@example.com ', type: 'work' })],
      phones: [],
    });

    // Same email once normalized -> label preserved, value unchanged too
    // (set is effectively unchanged so nothing is written).
    expect(changedFields.emails).toBeUndefined();
  });

  it('preserves an Apple-only email that KG no longer has (empty KG never clears the family — F2a/F2b)', () => {
    const apple = appleContact([
      { method_type: 'email', subtype: 'work', value: 'gone@example.com' },
    ]);

    const { changedFields, syncedFieldNames } = computeContactMethodsDiff(
      apple,
      {
        emails: [],
        phones: [],
      }
    );

    // Union semantics: an empty KG list appends nothing and clears nothing, so
    // the family is not part of the write payload at all (deletion propagation
    // is out of scope).
    expect(changedFields.emails).toBeUndefined();
    expect(syncedFieldNames).not.toContain('emails');
  });

  it('appends a new KG email while keeping an Apple-only entry KG lacks (additive union — F2a)', () => {
    const apple = appleContact([
      {
        method_type: 'email',
        subtype: 'work',
        value: 'appleonly@example.com',
      },
    ]);

    const { changedFields } = computeContactMethodsDiff(apple, {
      emails: [hydratedEmail({ address: 'fromkg@example.com', type: 'home' })],
      phones: [],
    });

    expect(changedFields.emails).toEqual([
      { label: 'work', value: 'appleonly@example.com' }, // preserved, not dropped
      { label: 'home', value: 'fromkg@example.com' }, // appended
    ]);
  });

  it('preserves two Apple entries that normalize to the same value under different labels (F2c)', () => {
    const apple = appleContact([
      { method_type: 'email', subtype: 'work', value: 'a@example.com' },
      { method_type: 'email', subtype: 'home', value: 'a@example.com' },
    ]);

    const { changedFields, syncedFieldNames } = computeContactMethodsDiff(
      apple,
      {
        emails: [hydratedEmail({ address: 'a@example.com', type: 'work' })],
        phones: [],
      }
    );

    // The old Map-by-key collapsed the two same-value/different-label entries
    // to the last one, silently dropping the 'work' dupe on the next write.
    // Union semantics keep BOTH; the KG value is already present so nothing is
    // appended and no write happens.
    expect(changedFields.emails).toBeUndefined();
    expect(syncedFieldNames).not.toContain('emails');
  });

  it('adds a brand-new phone and preserves formatting-insensitive matches for existing ones', () => {
    const apple = appleContact([
      { method_type: 'phone', subtype: 'Work Direct', value: '(555) 123-4567' },
    ]);

    const { changedFields, syncedFieldNames } = computeContactMethodsDiff(
      apple,
      {
        emails: [],
        phones: [
          hydratedPhone({ number: '5551234567', type: 'mobile' }), // same digits, different formatting
          hydratedPhone({ number: '+15559876543', type: 'main' }),
        ],
      }
    );

    expect(changedFields.phones).toEqual(
      expect.arrayContaining([
        // Matched by digits-only key -- existing entry passed through
        // VERBATIM (label AND original Apple formatting), no spurious
        // rewrite for a purely cosmetic formatting difference.
        { label: 'Work Direct', value: '(555) 123-4567' },
        { label: 'main', value: '+15559876543' },
      ])
    );
    expect(syncedFieldNames).toContain('phones');
  });

  it('is a no-op for phones when the desired set exactly matches the current set', () => {
    const apple = appleContact([
      { method_type: 'phone', subtype: 'mobile', value: '+15551234567' },
    ]);

    const { changedFields, syncedFieldNames } = computeContactMethodsDiff(
      apple,
      {
        emails: [],
        phones: [hydratedPhone({ number: '+15551234567', type: 'mobile' })],
      }
    );

    expect(changedFields.phones).toBeUndefined();
    expect(syncedFieldNames).not.toContain('phones');
  });

  it('never mixes emails changes into the phones key or vice versa', () => {
    const apple = appleContact([
      { method_type: 'email', subtype: 'work', value: 'a@example.com' },
      { method_type: 'phone', subtype: 'mobile', value: '+15551234567' },
    ]);

    const { changedFields } = computeContactMethodsDiff(apple, {
      emails: [hydratedEmail({ address: 'new@example.com', type: 'work' })],
      phones: [hydratedPhone({ number: '+15551234567', type: 'mobile' })], // unchanged
    });

    expect(changedFields.emails).toBeDefined();
    expect(changedFields.phones).toBeUndefined();
  });
});

describe('syncContactToApple -- Story 53.7 AC2 integration', () => {
  function makeDeps(overrides: Partial<WriteBackDeps> = {}): WriteBackDeps {
    return {
      entityService: {
        getEntity: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'c1', properties: { first_name: 'Jonathan' } },
        }),
      } as unknown as WriteBackDeps['entityService'],
      syncStateRepo: {
        findByContactId: vi.fn().mockResolvedValue({
          id: 's1',
          contact_id: 'c1',
          apple_identifier: 'APPLE-1',
          sync_status: 'synced',
          sync_direction: 'from_apple',
          last_synced: new Date(),
          metadata: {},
        }),
        save: vi.fn(),
      } as unknown as WriteBackDeps['syncStateRepo'],
      sourceRecordRepo: {
        getByEntity: vi.fn().mockReturnValue([]),
      } as unknown as WriteBackDeps['sourceRecordRepo'],
      writeBackRepo: {} as WriteBackDeps['writeBackRepo'],
      connector: null,
      isMacOS: () => true,
      contactHydration: null,
      ...overrides,
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('writes emails/phones through the engine connector when contactHydration is wired', async () => {
    mockBridge.getById.mockResolvedValue(appleContact([]));
    const upload = vi
      .fn()
      .mockResolvedValue({ remoteRef: 'APPLE-1', remoteVersion: 'v1' });

    const deps = makeDeps({
      entityService: {
        getEntity: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'c1', properties: {} }, // no scalar changes
        }),
      } as unknown as WriteBackDeps['entityService'],
      connector: { upload, deleteRemote: vi.fn() },
      contactHydration: {
        hydrateContact: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'c1',
            properties: {
              emails: [
                hydratedEmail({ address: 'new@example.com', type: 'home' }),
              ],
              phones: [
                hydratedPhone({ number: '+15551234567', type: 'mobile' }),
              ],
            },
          },
        }),
      },
    });

    const result = await syncContactToApple(deps, 'c1');

    expect(result.success).toBe(true);
    expect(result.data?.synced_fields).toEqual(
      expect.arrayContaining(['emails', 'phones'])
    );
    expect(upload).toHaveBeenCalledWith(
      'APPLE-1',
      expect.objectContaining({
        emails: [{ label: 'home', value: 'new@example.com' }],
        phones: [{ label: 'mobile', value: '+15551234567' }],
      })
    );
  });

  it('never includes emails/phones keys in the update payload when contactHydration is absent', async () => {
    mockBridge.getById.mockResolvedValue(
      appleContact([
        { method_type: 'email', subtype: 'work', value: 'kept@example.com' },
      ])
    );
    mockBridge.update.mockResolvedValue({ id: 'APPLE-1' });

    const deps = makeDeps({ contactHydration: null }); // scalar first_name differs (Jonathan vs unset)

    await syncContactToApple(deps, 'c1');

    expect(mockBridge.update).toHaveBeenCalledTimes(1);
    const [, payload] = mockBridge.update.mock.calls[0];
    expect(payload).not.toHaveProperty('emails');
    expect(payload).not.toHaveProperty('phones');
    // The unmanaged Apple-side email must never be touched/cleared.
    expect(payload.first_name).toBe('Jonathan');
  });

  it('falls back to bridge.update with emails/phones when no engine connector is wired', async () => {
    mockBridge.getById.mockResolvedValue(appleContact([]));
    mockBridge.update.mockResolvedValue({ id: 'APPLE-1' });

    const deps = makeDeps({
      entityService: {
        getEntity: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'c1', properties: {} },
        }),
      } as unknown as WriteBackDeps['entityService'],
      connector: null,
      contactHydration: {
        hydrateContact: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'c1',
            properties: { emails: [hydratedEmail()], phones: [] },
          },
        }),
      },
    });

    await syncContactToApple(deps, 'c1');

    expect(mockBridge.update).toHaveBeenCalledWith(
      'APPLE-1',
      expect.objectContaining({
        emails: [{ label: 'work', value: 'a@example.com' }],
      })
    );
  });

  it('is a no-op (no bridge call) when neither scalar fields nor contact methods changed', async () => {
    mockBridge.getById.mockResolvedValue(
      appleContact([
        { method_type: 'email', subtype: 'work', value: 'a@example.com' },
      ])
    );

    const deps = makeDeps({
      entityService: {
        getEntity: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'c1', properties: {} },
        }),
      } as unknown as WriteBackDeps['entityService'],
      contactHydration: {
        hydrateContact: vi.fn().mockResolvedValue({
          success: true,
          data: {
            id: 'c1',
            properties: {
              emails: [
                hydratedEmail({ address: 'a@example.com', type: 'work' }),
              ],
              phones: [],
            },
          },
        }),
      },
    });

    const result = await syncContactToApple(deps, 'c1');

    expect(result.data?.synced_fields).toEqual([]);
    expect(mockBridge.update).not.toHaveBeenCalled();
  });

  it('skips emails/phones diffing gracefully when hydration reports failure', async () => {
    mockBridge.getById.mockResolvedValue(
      appleContact([
        { method_type: 'email', subtype: 'work', value: 'kept@example.com' },
      ])
    );
    mockBridge.update.mockResolvedValue({ id: 'APPLE-1' });

    const deps = makeDeps({
      contactHydration: {
        hydrateContact: vi
          .fn()
          .mockResolvedValue({ success: false, error: 'boom' }),
      },
    });

    await syncContactToApple(deps, 'c1');

    const [, payload] = mockBridge.update.mock.calls[0];
    expect(payload).not.toHaveProperty('emails');
  });
});
