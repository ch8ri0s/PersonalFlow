// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Chrome-extension API client: graceful degradation on a `consent_required`
 * refusal.
 *
 * The extension is plain MV3 JavaScript outside the TypeScript build, so these
 * tests are its only compiler-free safety net. The behaviors under test:
 *
 *  - a 403 + `code: 'consent_required'` becomes an actionable refusal, not a
 *    generic failure;
 *  - it is NEVER queued for retry (a deliberate refusal will never succeed
 *    until the user acts in the app), and never falls back to the deep link.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  sendContact,
  sendBatchContacts,
  lookupContact,
  checkDuplicate,
  updateContact,
  syncQueue,
  isConsentRefusal,
  CONSENT_REQUIRED_CODE,
  CONSENT_REQUIRED_MESSAGE,
} from '../../../extensions/linkedin/utils/api-client.js';
import { STORAGE_KEYS } from '../../../extensions/linkedin/utils/constants.js';

/** In-memory chrome.storage.local + tab stubs. */
function installChromeStub(initial: Record<string, unknown> = {}) {
  const store: Record<string, unknown> = { ...initial };
  const tabsCreate = vi.fn();
  (globalThis as any).chrome = {
    storage: {
      local: {
        get: vi.fn(async (key: string) => ({ [key]: store[key] })),
        set: vi.fn(async (obj: Record<string, unknown>) => {
          Object.assign(store, obj);
        }),
        remove: vi.fn(async (key: string) => {
          delete store[key];
        }),
      },
    },
    tabs: { create: tabsCreate, remove: vi.fn() },
  };
  return { store, tabsCreate };
}

const jsonResponse = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

const CONSENT_403 = () =>
  jsonResponse(403, {
    success: false,
    code: CONSENT_REQUIRED_CODE,
    error: 'LinkedIn contact capture is not allowed yet. Open PersonalFLOW …',
  });

/**
 * Route the client's fetches: `/health` and `/auth` always succeed (they stay
 * open server-side), every other path answers with `refusal`.
 */
function installFetch(refusal: () => any) {
  const fetchMock = vi.fn(async (url: string) => {
    if (url.includes('/health')) return jsonResponse(200, { status: 'ok' });
    if (url.includes('/auth')) return jsonResponse(200, { token: 'tok' });
    return refusal();
  });
  (globalThis as any).fetch = fetchMock;
  return fetchMock;
}

const CONTACT = { first_name: 'Jane', last_name: 'Doe' };

describe('isConsentRefusal', () => {
  it('matches only a 403 carrying the consent code', () => {
    expect(
      isConsentRefusal({ status: 403 }, { code: CONSENT_REQUIRED_CODE })
    ).toBe(true);
    expect(isConsentRefusal({ status: 403 }, { code: 'other' })).toBe(false);
    expect(
      isConsentRefusal({ status: 500 }, { code: CONSENT_REQUIRED_CODE })
    ).toBe(false);
    expect(isConsentRefusal(undefined, undefined)).toBe(false);
  });

  it('pins the wire code the app sends', () => {
    expect(CONSENT_REQUIRED_CODE).toBe('consent_required');
  });

  it('gives the user somewhere to go', () => {
    expect(CONSENT_REQUIRED_MESSAGE).toMatch(/PersonalFLOW/);
    expect(CONSENT_REQUIRED_MESSAGE).toMatch(/Settings/);
    expect(CONSENT_REQUIRED_MESSAGE).toMatch(/LinkedIn/);
  });
});

describe('api-client on a consent_required refusal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sendContact reports the refusal and does NOT queue or deep-link', async () => {
    const chrome = installChromeStub();
    installFetch(CONSENT_403);

    const result = await sendContact(CONTACT);

    expect(result.success).toBe(false);
    expect(result.consent_required).toBe(true);
    expect(result.code).toBe(CONSENT_REQUIRED_CODE);
    expect(result.error).toBe(CONSENT_REQUIRED_MESSAGE);
    // The offline fallbacks must stay untouched: the app is reachable and
    // said no on purpose.
    expect(result.queued).toBeUndefined();
    expect(chrome.store[STORAGE_KEYS.QUEUE]).toBeUndefined();
    expect(chrome.tabsCreate).not.toHaveBeenCalled();
  });

  it('sendBatchContacts reports the refusal and queues nothing', async () => {
    const chrome = installChromeStub();
    installFetch(CONSENT_403);

    const result = await sendBatchContacts([CONTACT]);

    expect(result.consent_required).toBe(true);
    expect(result.queued).toBeUndefined();
    expect(chrome.store[STORAGE_KEYS.QUEUE]).toBeUndefined();
    expect(chrome.tabsCreate).not.toHaveBeenCalled();
  });

  it('lookupContact degrades to a flagged "not found"', async () => {
    installChromeStub();
    installFetch(CONSENT_403);

    const result = await lookupContact('Jane', 'Doe');

    expect(result.found).toBe(false);
    expect(result.consent_required).toBe(true);
    expect(result.error).toBe(CONSENT_REQUIRED_MESSAGE);
  });

  it('checkDuplicate degrades to a flagged "does not exist"', async () => {
    installChromeStub();
    installFetch(CONSENT_403);

    const result = await checkDuplicate('https://linkedin.com/in/janedoe');

    expect(result.exists).toBe(false);
    expect(result.consent_required).toBe(true);
  });

  it('updateContact reports the refusal', async () => {
    installChromeStub();
    installFetch(CONSENT_403);

    const result = await updateContact('contact-1', CONTACT);

    expect(result.success).toBe(false);
    expect(result.consent_required).toBe(true);
  });

  it('syncQueue keeps the queue and reports the refusal instead of "Sync failed"', async () => {
    const chrome = installChromeStub({ [STORAGE_KEYS.QUEUE]: [CONTACT] });
    installFetch(CONSENT_403);

    const result = await syncQueue();

    expect(result.synced).toBe(0);
    expect(result.consent_required).toBe(true);
    expect(result.error).toBe(CONSENT_REQUIRED_MESSAGE);
    // The queue is preserved — the user may allow capture later.
    expect(chrome.store[STORAGE_KEYS.QUEUE]).toEqual([CONTACT]);
  });
});

describe('api-client when consent is granted', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('passes a normal success response through untouched', async () => {
    installChromeStub();
    installFetch(() =>
      jsonResponse(200, { success: true, data: { is_new: true } })
    );

    const result = await sendContact(CONTACT);

    expect(result).toEqual({ success: true, data: { is_new: true } });
    expect(result.consent_required).toBeUndefined();
  });

  it('leaves an unrelated 403 as a plain failure, not a consent refusal', async () => {
    installChromeStub();
    installFetch(() =>
      jsonResponse(403, {
        success: false,
        error:
          'Forbidden: this Chrome extension is not approved for this PersonalFLOW install',
      })
    );

    const result = await sendContact(CONTACT);

    expect(result.consent_required).toBeUndefined();
    expect(result.error).toMatch(/not approved/);
  });
});
