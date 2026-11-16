// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * utils/contactSort: the stored sort preference round-trips through
 * localStorage, and anything malformed falls back to `null`.
 */
import { afterEach, describe, expect, it } from 'vitest';

import { getStoredSort, storeSort } from '../contactSort';

const KEY = 'personalflow-contact-sort';

describe('getStoredSort', () => {
  afterEach(() => localStorage.clear());

  it('returns null when nothing is stored', () => {
    expect(getStoredSort()).toBeNull();
  });

  it('returns a stored sort written by storeSort', () => {
    storeSort({ field: 'name', direction: 'asc' });
    expect(getStoredSort()).toEqual({ field: 'name', direction: 'asc' });
  });

  it('returns null when the stored value lacks a direction', () => {
    localStorage.setItem(KEY, JSON.stringify({ field: 'name' }));
    expect(getStoredSort()).toBeNull();
  });

  it('returns null when the stored value is JSON null', () => {
    localStorage.setItem(KEY, 'null');
    expect(getStoredSort()).toBeNull();
  });

  it('returns null when the stored value is not valid JSON', () => {
    localStorage.setItem(KEY, '{not json');
    expect(getStoredSort()).toBeNull();
  });
});
